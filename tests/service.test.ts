import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { apply } from '../src/host/index.ts'
import type { SwarmService } from '../src/host/service.ts'
import type {
  DshAgent,
  DshCommandRegistration,
  DshContentBlock,
  DshHostContext,
  DshSession,
  DshSubagentActivation,
  DshToolDefinition,
} from '../src/shared/types.ts'

const execFileAsync = promisify(execFile)

async function initTempGitRepo(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-swarm-svc-repo-'))
  await execFileAsync('git', ['init'], { cwd: dir })
  await execFileAsync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir })
  await execFileAsync('git', ['config', 'user.name', 'Test User'], { cwd: dir })
  await writeFile(join(dir, 'README.md'), '# test\n', 'utf8')
  await execFileAsync('git', ['add', '.'], { cwd: dir })
  await execFileAsync('git', ['commit', '-m', 'init'], { cwd: dir })
  return dir
}

function createMockHost(options: {
  supportSubagentSelectModel?: boolean
  supportPromptContext?: boolean
  maxActiveSubagents?: number
  cwd?: string
} = {}) {
  const agents = new Map<string, DshAgent>()
  const tools = new Map<string, DshToolDefinition>()
  const toolWhens = new Map<string, ((ctx: { readonly agent?: DshAgent }) => boolean | Promise<boolean>) | undefined>()
  const commands = new Map<string, DshCommandRegistration>()
  const routes = new Map<string, (req: Request) => Promise<Response>>()
  const listeners = new Map<string, Array<(...args: any[]) => unknown>>()
  const sentMessages: Array<{ sender: string; targetId: string; text: string }> = []
  const interrupted: string[] = []
  const disposed: string[] = []
  const steered: Array<{ id: string; message: unknown }> = []
  const failSendMessageTargets = new Set<string>()
  const activationControls = new Map<string, {
    resolve: (res: { stopReason: string; diagnostic?: string }) => void
    reject: (err: Error) => void
  }>()
  const provided = new Map<string, unknown>()
  let promptSectionFn: ((ctx: { agent?: DshAgent }) => string) | undefined
  let promptSectionInterpolate: boolean | undefined
  let promptContextFn: ((ctx: { agent?: DshAgent }) => string) | undefined
  let promptContextInterpolate: boolean | undefined
  const activationSpecs: Array<{ maxDepth?: number }> = []

  // In-memory stand-in for `ctx.storageDomain` (records survive across `apply` calls).
  const domainRecords = new Map<string, unknown>()
  const domainTable = {
    get: (key: string) => domainRecords.get(key) as any,
    entries: () => domainRecords.entries() as any,
    put: async (key: string, value: unknown) => { domainRecords.set(key, value) },
  }
  const storageDomain = {
    async open() {
      return { table: () => domainTable, close: async () => undefined }
    },
  }

  // The plugin must never write session events: unknown types without the
  // `ignorable` envelope marker make the stored session unreadable on restart.
  const sessionAppends: Array<{ sessionId: string; type: string; data: unknown }> = []

  function makeSession(id: string, cwd = options.cwd ?? '/workspace'): DshSession {
    return {
      id,
      header: { id, cwd },
      append(type: string, data: unknown) {
        sessionAppends.push({ sessionId: id, type, data })
      },
    } as DshSession & { append(type: string, data: unknown): void }
  }

  function makeAgent(id: string, status: 'idle' | 'running' = 'idle', model = { provider: 'deepseek', model: 'deepseek-chat' }): DshAgent {
    let currentModel = { ...model }
    const session = makeSession(id)
    const agent: DshAgent = {
      id,
      status,
      options: { ...currentModel },
      session,
      model: {
        current: () => ({ ...currentModel }),
        select: (next) => { currentModel = { ...next } },
      },
      steer: (message) => { steered.push({ id, message }) },
    }
    agents.set(id, agent)
    return agent
  }

  const root = makeAgent('root-session', 'idle')
  let childCounter = 0

  const ctx: DshHostContext = {
    agents: {
      get: id => agents.get(id),
      list: () => [...agents.values()],
    },
    sessions: {
      flush: async () => undefined,
    },
    subagents: {
      ...(options.maxActiveSubagents !== undefined ? { maxActiveSubagents: options.maxActiveSubagents } : {}),
      rootOf: () => root,
      namesOf: agent => ({ self: agent.id === root.id ? 'lead' : agent.id }),
      async startActivation(spec): Promise<DshSubagentActivation> {
        activationSpecs.push({ maxDepth: spec.maxDepth })
        const childId = `child-${++childCounter}-${spec.name ?? 'worker'}`
        const initialModel = spec.agentOptions?.provider && spec.agentOptions?.model
          ? { provider: spec.agentOptions.provider, model: spec.agentOptions.model }
          : { provider: 'deepseek', model: 'deepseek-chat' }
        makeAgent(childId, 'idle', initialModel)
        let resolveResult!: (res: { stopReason: string; diagnostic?: string }) => void
        let rejectResult!: (err: Error) => void
        const result = new Promise<{ stopReason: string; diagnostic?: string }>((resolve, reject) => {
          resolveResult = resolve
          rejectResult = reject
        })
        activationControls.set(childId, { resolve: resolveResult, reject: rejectResult })
        return {
          childId,
          name: spec.name ?? childId,
          messageId: `msg-${childCounter}`,
          result,
          async dispose() {
            disposed.push(childId)
            agents.delete(childId)
          },
        }
      },
      async sendMessage(sender, targetId, content: DshContentBlock[]) {
        if (failSendMessageTargets.has(targetId)) {
          throw new Error(`Session ${targetId} is dead and cannot be cold-resumed`)
        }
        const text = content.map(b => b.text).join('\n')
        sentMessages.push({ sender: sender.id, targetId, text })
        return `delivered-${sentMessages.length}`
      },
      interrupt(targetId) {
        interrupted.push(targetId)
      },
      ...(options.supportSubagentSelectModel !== false ? {
        async selectModel(childId: string, selection: { provider: string; model: string }) {
          agents.get(childId)?.model?.select(selection)
          return selection
        },
      } : {}),
    },
    tools: {
      register(tool, regOptions) {
        tools.set(tool.name, tool)
        toolWhens.set(tool.name, regOptions?.when)
        return () => {
          tools.delete(tool.name)
          toolWhens.delete(tool.name)
        }
      },
    },
    systemPrompt: {
      section(spec) {
        promptSectionFn = spec.text
        promptSectionInterpolate = spec.interpolate
        return () => { promptSectionFn = undefined }
      },
      ...(options.supportPromptContext ? {
        context(spec: { name: string; order: number; interpolate?: boolean; text: (ctx: { agent?: DshAgent }) => string }) {
          promptContextFn = spec.text
          promptContextInterpolate = spec.interpolate
          return () => { promptContextFn = undefined }
        },
        getContextOrder: () => 500,
      } : {}),
      getSectionOrder: () => 500,
    },
    workingDirectory: {
      get: session => session.header.cwd ?? '/workspace',
    },
    llm: {
      listProviders: () => [
        { id: 'deepseek', name: 'DeepSeek' },
        { id: 'anthropic', name: 'Anthropic' },
      ],
      async listModels(provider) {
        if (provider === 'deepseek') {
          return [
            { id: 'deepseek-chat', name: 'DeepSeek V4 Flash' },
            { id: 'deepseek-reasoner', name: 'DeepSeek V4 Pro' },
          ]
        }
        return [{ id: 'claude-sonnet', name: 'Claude Sonnet' }]
      },
    },
    commands: {
      register(cmd) {
        commands.set(cmd.name, cmd)
        return () => { commands.delete(cmd.name) }
      },
    },
    connection: {
      fetch: {
        register(route) {
          routes.set(route.path, route.fetch)
          return () => { routes.delete(route.path) }
        },
      },
    },
    get<T = unknown>(name: string): T | undefined {
      if (name === 'storageDomain') return storageDomain as T
      return (ctx as unknown as Record<string, unknown>)[name] as T | undefined
    },
    on(event, listener) {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
      return () => {
        const cur = listeners.get(event)
        if (cur) listeners.set(event, cur.filter(fn => fn !== listener))
      }
    },
    effect(cb) {
      const cleanup = cb()
      return () => { void cleanup?.() }
    },
    inject(_services, cb) {
      cb(ctx)
      return () => undefined
    },
    provide(name, value) {
      provided.set(name, value)
    },
  }

  const emit = (event: string, ...args: any[]) => {
    for (const fn of listeners.get(event) ?? []) fn(...args)
  }

  // Enforce Cordis 4 strict inject rules: direct property access on un-injected services throws.
  const injectedSet = new Set([
    'agents', 'sessions', 'subagents', 'tools', 'systemPrompt',
    'get', 'on', 'effect', 'inject', 'provide',
  ])
  const strictCtx = new Proxy(ctx, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && !injectedSet.has(prop)) {
        throw new Error(`cannot get property ${JSON.stringify(prop)} without inject`)
      }
      return Reflect.get(target, prop, receiver)
    },
  })

  return {
    ctx: strictCtx,
    root,
    sessionAppends,
    agents,
    tools,
    toolWhens,
    commands,
    routes,
    sentMessages,
    interrupted,
    disposed,
    steered,
    failSendMessageTargets,
    activationControls,
    activationSpecs,
    getService: () => provided.get('swarm') as SwarmService | undefined,
    emit,
    getPrompt: (agent: DshAgent) => promptSectionFn?.({ agent }) ?? '',
    getPromptContext: (agent: DshAgent) => promptContextFn?.({ agent }) ?? '',
    getPromptFlags: () => ({
      sectionInterpolate: promptSectionInterpolate,
      contextInterpolate: promptContextInterpolate,
    }),
  }
}

describe('SwarmService end-to-end integration', () => {
  it('supports full lifecycle: /swarm, add, @mention routing, helper permissions, hot model switch, kill & routes', async () => {
    const host = createMockHost()
    await apply(host.ctx, { maxLiveWorkers: 3 })

    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const swarmCmd = host.commands.get('swarm')!
    expect(swarmTool).toBeDefined()
    expect(postTool).toBeDefined()
    expect(swarmCmd).toBeDefined()

    const signal = new AbortController().signal

    // 1. Activate via /swarm command
    const cmdRes = await swarmCmd.handler({
      agent: host.root,
      rawInput: 'Build feature X in parallel',
      attachments: [],
    })
    expect(cmdRes.kind).toBe('success')
    expect(host.steered).toHaveLength(1)

    // 2. Set title
    const titleRes = await swarmTool.execute(
      { action: 'title', title: 'Feature X Swarm' },
      { agent: host.root, signal },
    )
    expect(titleRes).toContain('Feature X Swarm')

    // 3. List models
    const modelsRes = await swarmTool.execute({ action: 'models', all: true }, { agent: host.root, signal }) as string
    expect(modelsRes).toContain('deepseek/deepseek-reasoner')
    expect(modelsRes).toContain('anthropic/claude-sonnet')

    // 4. Spawn sharded workers (`tasks[]`)
    const addRes = await swarmTool.execute(
      {
        action: 'add',
        name: 'coder',
        brief: 'Implement module and add unit tests.',
        tasks: ['auth module', 'billing module'],
        model: 'deepseek/deepseek-reasoner',
      },
      { agent: host.root, signal },
    ) as string
    expect(addRes).toContain('@coder-1')
    expect(addRes).toContain('@coder-2')
    expect(addRes).toContain('2/3 live')

    const coder1 = [...host.agents.values()].find(a => a.id.includes('coder-1'))!
    const coder2 = [...host.agents.values()].find(a => a.id.includes('coder-2'))!
    expect(coder1).toBeDefined()
    expect(coder2).toBeDefined()

    // System prompt reflects active swarm roster
    const workerPrompt = host.getPrompt(coder1)
    expect(workerPrompt).toContain('Feature X Swarm')
    expect(workerPrompt).toContain('@coder-1')
    expect(workerPrompt).toContain('@coder-2')

    // 5. Worker posts on shared board mentioning @coder-2 and @coordinator
    const postRes = await postTool.execute(
      { message: '@coder-2 I exported the token helper; @coordinator ready for review.' },
      { agent: coder1, signal },
    ) as string
    expect(postRes).toContain('@coder-2')
    expect(postRes).toContain('@coordinator')
    expect(host.sentMessages.some(m => m.targetId === coder2.id)).toBe(true)
    expect(host.sentMessages.some(m => m.targetId === host.root.id)).toBe(true)

    // 6. Worker spawns its own helper (3/3 live — hits capacity)
    await swarmTool.execute(
      { action: 'add', name: 'tester', brief: 'Run edge-case tests.', fork: 'coder-1' },
      { agent: coder1, signal },
    )

    // Capacity cap (3/3) rejects 4th worker
    await expect(
      swarmTool.execute(
        { action: 'add', name: 'extra', brief: 'Should fail cap.' },
        { agent: host.root, signal },
      ),
    ).rejects.toThrow(/limit reached/)

    // 7. Hierarchical permissions: coder-2 CANNOT kill or switch model of coder-1's helper `tester`
    await expect(
      swarmTool.execute({ action: 'kill', name: 'tester' }, { agent: coder2, signal }),
    ).rejects.toThrow(/Permission denied/)
    await expect(
      swarmTool.execute({ action: 'title', title: 'Hijack' }, { agent: coder2, signal }),
    ).rejects.toThrow(/Only the coordinator/)

    // 8. Hot model switch by coder-1 on its own helper `tester`
    const switchRes = await swarmTool.execute(
      { action: 'model', name: 'tester', model: 'anthropic/claude-sonnet', reason: 'Stronger test reasoning' },
      { agent: coder1, signal },
    ) as string
    expect(switchRes).toContain('anthropic/claude-sonnet')

    // 9. Killing coder-1 does NOT kill its helper `tester`
    await swarmTool.execute({ action: 'kill', name: 'coder-1' }, { agent: host.root, signal })
    expect(host.disposed).toContain(coder1.id)

    const statusJson = JSON.parse(
      await swarmTool.execute({ action: 'status' }, { agent: host.root, signal }) as string,
    )
    expect(statusJson.capacity).toBe('2/3 live workers')
    const testerRow = statusJson.members.find((m: any) => m.name === 'tester')
    expect(testerRow.state).toBe('waiting')
    expect(testerRow.model).toBe('anthropic/claude-sonnet')

    // 10. Desktop/WebUI Fetch routes work end-to-end
    const getState = host.routes.get('/api/swarm.state')!
    const stateResp = await getState(new Request('http://localhost/api/swarm.state?sessionId=root-session&includeModels=1'))
    expect(stateResp.status).toBe(200)
    const stateBody = await stateResp.json() as any
    expect(stateBody.ok).toBe(true)
    expect(stateBody.data.title).toBe('Feature X Swarm')
    expect(stateBody.data.availableModels.length).toBeGreaterThanOrEqual(3)

    const postAction = host.routes.get('/api/swarm.action')!
    const userPostResp = await postAction(new Request('http://localhost/api/swarm.action', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: 'root-session', action: 'post', content: '@coder-2 please wrap up!' }),
    }))
    const userPostBody = await userPostResp.json() as any
    expect(userPostBody.ok).toBe(true)
    expect(userPostBody.data.posts.at(-1).author).toBe('user')

    // Regression: durable state lives in the storage domain; the plugin must never
    // append to the Session log (unknown non-ignorable events brick the session).
    expect(host.sessionAppends).toEqual([])
  })

  it('never appends Swarm events to the Session log', async () => {
    const host = createMockHost()
    await apply(host.ctx)
    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const signal = new AbortController().signal

    await swarmTool.execute({ action: 'title', title: 'No session writes' }, { agent: host.root, signal })
    await swarmTool.execute({ action: 'add', name: 'scribe', brief: 'Write things.' }, { agent: host.root, signal })
    await postTool.execute({ message: '@coordinator started' }, { agent: host.root, signal })

    expect(host.sessionAppends).toEqual([])
  })

  it('supports DSH 0.2.2-rc.x fallback model switching without subagents.selectModel', async () => {
    const host = createMockHost({ supportSubagentSelectModel: false })
    await apply(host.ctx)
    const swarmTool = host.tools.get('swarm')!
    const signal = new AbortController().signal

    await swarmTool.execute(
      { action: 'add', name: 'helper', brief: 'Inspect logs.' },
      { agent: host.root, signal },
    )
    const switched = await swarmTool.execute(
      { action: 'model', name: 'helper', model: 'deepseek/deepseek-reasoner' },
      { agent: host.root, signal },
    ) as string
    expect(switched).toContain('deepseek/deepseek-reasoner')
  })

  it('nudges premature plain-text worker stops and auto-mirrors actionable or fallback output on subagent/end', async () => {
    const host = createMockHost()
    await apply(host.ctx)
    const service = host.getService()!
    service.maxWorkerNudges = 1
    const swarmTool = host.tools.get('swarm')!
    const signal = new AbortController().signal

    await swarmTool.execute(
      { action: 'add', name: 'researcher', brief: 'Summarize architecture.' },
      { agent: host.root, signal },
    )
    const researcher = [...host.agents.values()].find(a => a.id.includes('researcher'))!

    // 1. Premature plain-text stop without `[done]` or `@mention` nudges worker instead of polluting board
    host.emit('subagent/end', {
      runId: 'run-1',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: researcher.id,
      local: true,
      stopReason: 'completed',
      lastAssistantMessage: [{ type: 'text', text: 'I will read the files now.' }],
    })
    await new Promise(resolve => setTimeout(resolve, 10))
    const guardNudges = host.sentMessages.filter(m => m.targetId === researcher.id && m.text.includes('[Swarm Worker Guard]'))
    expect(guardNudges).toHaveLength(1)

    // 2. Once nudge budget is exhausted, plain-text output falls back to auto-mirroring onto the board
    host.emit('subagent/end', {
      runId: 'run-2',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: researcher.id,
      local: true,
      stopReason: 'completed',
      lastAssistantMessage: [{ type: 'text', text: 'Architecture summary complete.' }],
    })
    await new Promise(resolve => setTimeout(resolve, 10))

    const status = JSON.parse(
      await swarmTool.execute({ action: 'status' }, { agent: host.root, signal }) as string,
    )
    const mirrored = status.recentPosts.find((p: any) => p.author === 'researcher')
    expect(mirrored).toBeDefined()
    expect(mirrored.content).toContain('@coordinator Architecture summary complete.')
  })

  it('supports swarm_read, swarm_wait (blocking + wait_check), group addressing & group kill, and killed-name immutability', async () => {
    const host = createMockHost()
    await apply(host.ctx, { maxLiveWorkers: 5 })

    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const readTool = host.tools.get('swarm_read')!
    const waitTool = host.tools.get('swarm_wait')!
    expect(readTool).toBeDefined()
    expect(waitTool).toBeDefined()

    const signal = new AbortController().signal

    // Spawn a 2-worker shard group `parser-1`, `parser-2`
    await swarmTool.execute(
      { action: 'add', name: 'parser', brief: 'Parse files.', n: 2 },
      { agent: host.root, signal },
    )
    const parser1 = [...host.agents.values()].find(a => a.id.includes('parser-1'))!
    const parser2 = [...host.agents.values()].find(a => a.id.includes('parser-2'))!

    // Coordinator starts blocking wait after current head (#2)
    const waitPromise = waitTool.execute({ since: 2, mentions_only: true }, { agent: host.root, signal })

    // parser-1 posts mentioning @coordinator -> wakes waitPromise directly without redundant sendMessage
    const sentBefore = host.sentMessages.length
    await postTool.execute({ message: '@coordinator finished slice 1' }, { agent: parser1, signal })

    const waitRes = JSON.parse(await waitPromise as string)
    expect(waitRes.woken).toBe(true)
    expect(waitRes.immediate).toBe(false)
    expect(waitRes.messages.some((m: any) => m.author === 'parser-1')).toBe(true)
    // Coordinator was already woken via swarm_wait, so no duplicate sendMessage to root
    expect(host.sentMessages.slice(sentBefore).some(m => m.targetId === host.root.id)).toBe(false)

    // wait_check: calling swarm_wait with stale `since: 0` returns immediately without parking
    const immediateRes = JSON.parse(
      await waitTool.execute({ since: 0, mentions_only: true }, { agent: host.root, signal }) as string,
    )
    expect(immediateRes.woken).toBe(true)
    expect(immediateRes.immediate).toBe(true)

    // Group prefix mention `@parser` wakes both parser-1 and parser-2
    const beforeGroup = host.sentMessages.length
    const groupPost = await postTool.execute({ message: '@parser please rebase now' }, { agent: host.root, signal }) as string
    expect(groupPost).toContain('@parser-1')
    expect(groupPost).toContain('@parser-2')
    const groupDelivered = host.sentMessages.slice(beforeGroup).map(m => m.targetId)
    expect(groupDelivered).toContain(parser1.id)
    expect(groupDelivered).toContain(parser2.id)

    // swarm_read by exact `seqs` and by `since`, advancing lastReadSeq
    const bySeqs = JSON.parse(await readTool.execute({ seqs: [1, 3] }, { agent: parser1, signal }) as string)
    expect(bySeqs.messages.map((m: any) => m.seq)).toEqual([1, 3])
    expect(bySeqs.lastReadSeq).toBeGreaterThanOrEqual(3)

    // Group kill: `kill{name:"parser"}` kills both parser-1 and parser-2
    const killGroupRes = await swarmTool.execute({ action: 'kill', name: 'parser' }, { agent: host.root, signal }) as string
    expect(killGroupRes).toContain('@parser-1')
    expect(killGroupRes).toContain('@parser-2')

    // Killed names cannot be reused
    await expect(
      swarmTool.execute({ action: 'add', name: 'parser-1', brief: 'Reuse name' }, { agent: host.root, signal }),
    ).rejects.toThrow(/cannot be reused/)
  })

  it('triggers lightweight park guard once when a worker ends turn with unread @mentions', async () => {
    const host = createMockHost()
    await apply(host.ctx)
    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const signal = new AbortController().signal

    await swarmTool.execute({ action: 'add', name: 'auditor', brief: 'Audit auth.' }, { agent: host.root, signal })
    const auditor = [...host.agents.values()].find(a => a.id.includes('auditor'))!

    // Simulate auditor currently working when a new @auditor post arrives
    ;(auditor as { status: 'idle' | 'running' }).status = 'running'
    await postTool.execute({ message: '@auditor also check token expiry!' }, { agent: host.root, signal })

    const beforeEnd = host.sentMessages.length
    ;(auditor as { status: 'idle' | 'running' }).status = 'idle'
    host.emit('subagent/end', {
      runId: 'run-audit-1',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: auditor.id,
      local: true,
      stopReason: 'completed',
      lastAssistantMessage: [],
    })
    await new Promise(resolve => setTimeout(resolve, 15))

    const nudges = host.sentMessages.slice(beforeEnd).filter(m => m.targetId === auditor.id && m.text.includes('Park Guard'))
    expect(nudges).toHaveLength(1)

    // Ending turn again without any new unread mention must NOT nudge a second time (lastNudgedSeq dedupe)
    host.emit('subagent/end', {
      runId: 'run-audit-2',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: auditor.id,
      local: true,
      stopReason: 'completed',
      lastAssistantMessage: [],
    })
    await new Promise(resolve => setTimeout(resolve, 15))
    const nudgesAfter = host.sentMessages.slice(beforeEnd).filter(m => m.targetId === auditor.id && m.text.includes('Park Guard'))
    expect(nudgesAfter).toHaveLength(1)
  })

  it('supports conditional etag, incremental delta, tail windowing, pagination route, stallWarning, and per-member rate limiting', async () => {
    const host = createMockHost()
    await apply(host.ctx, { rateLimitPerMinute: 3 })
    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const signal = new AbortController().signal

    await swarmTool.execute({ action: 'add', name: 'dev', brief: 'Build feature.' }, { agent: host.root, signal })
    const dev = [...host.agents.values()].find(a => a.id.includes('dev'))!

    // Dev posts 3 times (hits rate limit of 3/min)
    await postTool.execute({ message: 'update 1' }, { agent: dev, signal })
    await postTool.execute({ message: 'update 2' }, { agent: dev, signal })
    await postTool.execute({ message: '@coordinator update 3 done' }, { agent: dev, signal })

    await expect(
      postTool.execute({ message: 'update 4 should be rate limited' }, { agent: dev, signal }),
    ).rejects.toThrow(/rate limit exceeded/i)

    // HTTP state route: full tail=2 -> etag unchanged -> delta after new post -> messages page
    const getState = host.routes.get('/api/swarm.state')!
    const getMessages = host.routes.get('/api/swarm.messages')!
    expect(getMessages).toBeDefined()

    const tailResp = await getState(new Request('http://localhost/api/swarm.state?sessionId=root-session&tail=2'))
    const tailBody = await tailResp.json() as any
    expect(tailBody.ok).toBe(true)
    expect(tailBody.data.totalPosts).toBe(4)
    expect(tailBody.data.posts).toHaveLength(2)
    expect(tailBody.data.postsOffset).toBe(2)
    expect(tailBody.data.etag).toBeTruthy()
    expect(tailBody.data.stallWarning).toContain('Possible stall')

    // Same etag -> unchanged
    const etag = tailBody.data.etag as string
    const unchangedResp = await getState(new Request(`http://localhost/api/swarm.state?sessionId=root-session&etag=${etag}`))
    const unchangedBody = await unchangedResp.json() as any
    expect(unchangedBody.ok).toBe(true)
    expect(unchangedBody.data.unchanged).toBe(true)

    // New post -> delta response with only the 1 new post
    await postTool.execute({ message: '@dev looks good!' }, { agent: host.root, signal })
    const deltaResp = await getState(
      new Request(`http://localhost/api/swarm.state?sessionId=root-session&etag=${etag}&since=4&known=4`),
    )
    const deltaBody = await deltaResp.json() as any
    expect(deltaBody.ok).toBe(true)
    expect(deltaBody.data.delta).toBe(true)
    expect(deltaBody.data.posts).toHaveLength(1)
    expect(deltaBody.data.posts[0].seq).toBe(5)

    // Paginate earlier messages before seq 3
    const pageResp = await getMessages(
      new Request('http://localhost/api/swarm.messages?sessionId=root-session&beforeSeq=3&limit=10'),
    )
    const pageBody = await pageResp.json() as any
    expect(pageBody.ok).toBe(true)
    expect(pageBody.data.posts.map((p: any) => p.seq)).toEqual([1, 2])
    expect(pageBody.data.offset).toBe(0)
  })

  it('splits coordinator vs worker prompt playbooks and enforces Antigravity + DeepSeek/DSH guardrails', async () => {
    const host = createMockHost()
    await apply(host.ctx, { enableWorkspaces: false })

    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const readTool = host.tools.get('swarm_read')!
    const waitTool = host.tools.get('swarm_wait')!

    expect(swarmTool.description).toContain('NEVER start or inspect a swarm on your own')
    expect(postTool.description).toContain('ONLY use when a Swarm is already active')
    expect(readTool.description).toContain('ONLY use when a Swarm is already active')
    expect(waitTool.description).toContain('ONLY use when a Swarm is already active')
    expect(waitTool.description).toContain('Workers should NOT call `swarm_wait` after finishing')

    const inactivePrompt = host.getPrompt(host.root)
    expect(inactivePrompt).toContain('Never start or inspect a swarm on your own')
    expect(inactivePrompt).toContain('subagent')

    const signal = new AbortController().signal
    const addOut = await swarmTool.execute(
      { action: 'add', name: 'parser', brief: 'Own src/parser.ts and report [done] when tests pass.' },
      { agent: host.root, signal },
    ) as string
    expect(addOut).toContain('Board head is now #1 (pass since: 1 to swarm_wait)')

    const parser = [...host.agents.values()].find(a => a.id.includes('parser'))!

    // Post a long message mentioning @coordinator to verify truncation hint + role-aware mention footer + Stall Warning
    const longBody = `@coordinator ${'x'.repeat(320)}`
    await postTool.execute({ message: longBody }, { agent: parser, signal })
    const coordMention = host.sentMessages.find(m => m.targetId === host.root.id && m.text.includes('Swarm Board #2'))
    expect(coordMention?.text).toContain('Judge this update')
    expect(coordMention?.text).not.toContain('do NOT call `swarm_wait`')

    // Coordinator mentions @parser -> worker receives worker-specific end-turn footer
    await postTool.execute({ message: '@parser Please run parser tests.' }, { agent: host.root, signal })
    const workerMention = host.sentMessages.find(m => m.targetId === parser.id && m.text.includes('Swarm Board #3'))
    expect(workerMention?.text).toContain('do NOT call `swarm_wait` after finishing')

    const coordPrompt = host.getPrompt(host.root)
    expect(coordPrompt).toContain('### Coordinator Playbook')
    expect(coordPrompt).not.toContain('### Worker Playbook')
    expect(coordPrompt).toContain('Do not do the technical work')
    expect(coordPrompt).toContain('[done] <summary>')
    expect(coordPrompt).toContain('[truncated; call swarm_read({ seqs: [2] })]')
    // Static playbook MUST precede dynamic Live Swarm State & Swarm Roster for prefix KV-cache reuse
    expect(coordPrompt.indexOf('### Coordinator Playbook')).toBeLessThan(coordPrompt.indexOf('### Live Swarm State'))
    expect(coordPrompt.indexOf('### Shared Message Board Rules')).toBeLessThan(coordPrompt.indexOf('### Swarm Roster'))
    // Coordinator system prompt surfaces Stall Warning when all members are idle with unread mention
    expect(coordPrompt).toContain('**Stall Warning**:')

    const workerPrompt = host.getPrompt(parser)
    expect(workerPrompt).toContain('### Worker Playbook')
    expect(workerPrompt).not.toContain('### Coordinator Playbook')
    expect(workerPrompt).toContain('Stay in your lane')
    expect(workerPrompt).toContain('@coordinator [done] <summary>')
    expect(workerPrompt).toContain('do NOT call `swarm_wait`')
    expect(workerPrompt.indexOf('### Worker Playbook')).toBeLessThan(workerPrompt.indexOf('### Live Swarm State'))
    expect(workerPrompt).not.toContain('**Stall Warning**:')

    // Repeated crashes after resume escalate alert guidance from `resume` to `replace`
    host.emit('subagent/end', {
      runId: 'run-fail-1',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: parser.id,
      local: true,
      stopReason: 'error',
      lastAssistantMessage: [],
    })
    await new Promise(resolve => setTimeout(resolve, 10))
    await swarmTool.execute({ action: 'resume', name: 'parser' }, { agent: host.root, signal })
    host.emit('subagent/start', { id: parser.id })
    host.emit('subagent/end', {
      runId: 'run-fail-2',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: parser.id,
      local: true,
      stopReason: 'error',
      lastAssistantMessage: [],
    })
    await new Promise(resolve => setTimeout(resolve, 10))
    const statusAfterSecondFail = JSON.parse(await swarmTool.execute({ action: 'status' }, { agent: host.root, signal }) as string)
    const repeatedAlert = statusAfterSecondFail.recentPosts.find((p: any) =>
      p.author === 'system' && p.content.includes('Repeated failures (2x)'),
    )
    expect(repeatedAlert).toBeDefined()
    expect(repeatedAlert.content).toContain('prefer `swarm({ action: "replace"')
  })

  it('supports forking a killed/stopped worker via board-history handover when unloaded from memory', async () => {
    const host = createMockHost()
    await apply(host.ctx, { enableWorkspaces: false })

    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const signal = new AbortController().signal

    await swarmTool.execute(
      { action: 'add', name: 'scout', brief: 'Investigate auth token expiry.' },
      { agent: host.root, signal },
    )
    const scout = [...host.agents.values()].find(a => a.id.includes('scout'))!
    await postTool.execute({ message: '@coordinator Found root cause in token.ts:42.' }, { agent: scout, signal })

    // Kill scout and remove it from live memory (simulating unloaded/disposed subagent)
    await swarmTool.execute({ action: 'kill', name: 'scout' }, { agent: host.root, signal })
    host.agents.delete(scout.id)

    // Forking the killed/unloaded scout should succeed via handover context
    const res = await swarmTool.execute(
      { action: 'add', name: 'scout-2', brief: 'Continue fixing token.ts:42.', fork: 'scout' },
      { agent: host.root, signal },
    ) as string
    expect(res).toContain('@scout-2')

    const statusJson = JSON.parse(await swarmTool.execute({ action: 'status' }, { agent: host.root, signal }) as string)
    const scout2 = statusJson.members.find((m: any) => m.name === 'scout-2')
    expect(scout2).toBeDefined()
    expect(scout2.state).toBe('waiting')
  })

  it('surfaces worker crashes on the board, wakes swarm_wait, deduplicates alerts, and supports in-place resume', async () => {
    const host = createMockHost()
    await apply(host.ctx, { maxLiveWorkers: 3 })
    const swarmTool = host.tools.get('swarm')!
    const waitTool = host.tools.get('swarm_wait')!
    const signal = new AbortController().signal

    await swarmTool.execute({ action: 'add', name: 'builder', brief: 'Build package.' }, { agent: host.root, signal })
    const builder = [...host.agents.values()].find(a => a.id.includes('builder'))!

    // Coordinator blocks in swarm_wait after #1
    const waitPromise = waitTool.execute({ since: 1, mentions_only: true }, { agent: host.root, signal })

    // Simulate worker crashing (both activation rejection and abnormal subagent/end fire).
    // Even when `subagent/end` fires synchronously before the Promise rejection microtask,
    // alerts are deduplicated and `lastError` is enriched with the specific error message.
    host.agents.delete(builder.id)
    host.activationControls.get(builder.id)!.reject(new Error('Provider 429 rate limit exceeded'))
    host.emit('subagent/end', {
      runId: 'run-crash-1',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: builder.id,
      local: true,
      stopReason: 'error',
      lastAssistantMessage: [],
    })

    // Coordinator's swarm_wait MUST wake up instead of deadlocking
    const waitRes = JSON.parse(await waitPromise as string)
    expect(waitRes.woken).toBe(true)
    const crashAlerts = waitRes.messages.filter((m: any) => m.author === 'system' && m.content.includes('@builder'))
    expect(crashAlerts).toHaveLength(1)

    // Allow activation rejection microtask to enrich lastError without duplicating alerts
    await new Promise(resolve => setTimeout(resolve, 10))

    // Status exposes phase="failed", enriched lastError, reclaimable.failed, and stallWarning
    const statusFailed = JSON.parse(await swarmTool.execute({ action: 'status' }, { agent: host.root, signal }) as string)
    const allAlerts = statusFailed.recentPosts.filter((p: any) => p.author === 'system' && p.content.includes('@builder'))
    expect(allAlerts).toHaveLength(1)
    const builderRow = statusFailed.members.find((m: any) => m.name === 'builder')
    expect(builderRow.state).toBe('stopped')
    expect(builderRow.phase).toBe('failed')
    expect(builderRow.lastError).toContain('Provider 429 rate limit exceeded')
    expect(builderRow.failureCount).toBe(1)
    expect(statusFailed.reclaimable.failed).toEqual(['builder'])
    expect(statusFailed.stallWarning).toContain('@builder')

    // In-place resume succeeds with 0 extra slots and clears lastError
    const beforeResume = host.sentMessages.length
    const resumeRes = await swarmTool.execute(
      { action: 'resume', name: 'builder', message: 'Retry build now that quota reset.' },
      { agent: host.root, signal },
    ) as string
    expect(resumeRes).toContain('Resumed @builder')
    expect(resumeRes).toContain('1/3 live')
    expect(host.sentMessages.slice(beforeResume).some(m => m.targetId === builder.id && m.text.includes('Retry build'))).toBe(true)

    const statusResumed = JSON.parse(await swarmTool.execute({ action: 'status' }, { agent: host.root, signal }) as string)
    const resumedRow = statusResumed.members.find((m: any) => m.name === 'builder')
    expect(resumedRow.phase).toBe('running')
    expect(resumedRow.lastError).toBeUndefined()

    // If cold resume fails, resume surfaces actionable replace/kill guidance
    host.failSendMessageTargets.add(builder.id)
    await expect(
      swarmTool.execute({ action: 'resume', name: 'builder' }, { agent: host.root, signal }),
    ).rejects.toThrow(/action: "replace"/)
  })

  it('replaces a failed share-workspace worker at full capacity (0 net slots) while preserving uncommitted work', async () => {
    const repo = await initTempGitRepo()
    const wsRoot = await mkdtemp(join(tmpdir(), 'dsh-swarm-svc-ws-'))
    try {
      const host = createMockHost({ cwd: repo })
      await apply(host.ctx, { maxLiveWorkers: 2, enableWorkspaces: true })
      const service = host.getService()!
      service.workspaceRootDir = wsRoot

      const swarmTool = host.tools.get('swarm')!
      const signal = new AbortController().signal

      // Fill both slots (2/2)
      await swarmTool.execute(
        { action: 'add', name: 'coder', brief: 'Implement auth.', workspace: 'share' },
        { agent: host.root, signal },
      )
      await swarmTool.execute(
        { action: 'add', name: 'verifier', brief: 'Review auth.', workspace: 'inherit' },
        { agent: host.root, signal },
      )

      // Write uncommitted WIP code in coder's isolated worktree
      const statusBefore = JSON.parse(await swarmTool.execute({ action: 'status' }, { agent: host.root, signal }) as string)
      const coderRow = statusBefore.members.find((m: any) => m.name === 'coder')
      const wipPath = join(coderRow.workspacePath, 'wip-auth.ts')
      await writeFile(wipPath, 'export const auth = true\n', 'utf8')

      // Simulate coder crashing and unloading from memory
      const coderAgent = [...host.agents.values()].find(a => a.id.includes('coder'))!
      host.agents.delete(coderAgent.id)
      host.emit('subagent/end', {
        runId: 'run-coder-crash',
        provider: 'spawn',
        parentSessionId: host.root.id,
        id: coderAgent.id,
        local: true,
        stopReason: 'error',
        lastAssistantMessage: [],
      })
      await new Promise(resolve => setTimeout(resolve, 15))

      // Regular `add` is blocked at 2/2 and reports actionable hints
      await expect(
        swarmTool.execute({ action: 'add', name: 'coder-extra', brief: 'Extra.' }, { agent: host.root, signal }),
      ).rejects.toThrow(/Failed: @coder/)

      // Atomic `replace` succeeds AT FULL CAPACITY (2/2 -> 2/2, 0 net slots), switches model, and preserves the worktree!
      const replaceRes = await swarmTool.execute(
        { action: 'replace', name: 'coder', model: 'anthropic/claude-sonnet' },
        { agent: host.root, signal },
      ) as string
      expect(replaceRes).toContain('Replaced @coder with @coder-2')
      expect(replaceRes).toContain('inherited isolated workspace')
      expect(replaceRes).toContain('2/2 live, 0 net slots')

      // Uncommitted WIP file is still intact on disk at the inherited workspacePath
      expect(existsSync(wipPath)).toBe(true)
      expect(await readFile(wipPath, 'utf8')).toBe('export const auth = true\n')

      const statusAfter = JSON.parse(await swarmTool.execute({ action: 'status' }, { agent: host.root, signal }) as string)
      const oldCoder = statusAfter.members.find((m: any) => m.name === 'coder')
      const newCoder = statusAfter.members.find((m: any) => m.name === 'coder-2')
      expect(oldCoder.state).toBe('killed')
      expect(oldCoder.replacedBy).toBe('coder-2')
      expect(newCoder.state).toBe('waiting')
      expect(newCoder.model).toBe('anthropic/claude-sonnet')
      expect(newCoder.workspacePath).toBe(coderRow.workspacePath)
      expect(newCoder.branch).toBe(coderRow.branch)

      // Orphan workspace cleanup must preserve the inherited worktree
      const orphanRes = await service.cleanupOrphanWorkspaces(host.root)
      expect(orphanRes.removed).toEqual([])
      expect(existsSync(wipPath)).toBe(true)

      // Safe-kill guard refuses deleting coder-2 while wip-auth.ts is uncommitted unless force: true
      await expect(
        swarmTool.execute({ action: 'kill', name: 'coder-2' }, { agent: host.root, signal }),
      ).rejects.toThrow(/unlanded work.*1 uncommitted file/)
      expect(existsSync(wipPath)).toBe(true)

      // Force kill removes it cleanly
      const forceKillRes = await swarmTool.execute(
        { action: 'kill', name: 'coder-2', force: true },
        { agent: host.root, signal },
      ) as string
      expect(forceKillRes).toContain('Permanently killed @coder-2')
      expect(existsSync(coderRow.workspacePath)).toBe(false)
    } finally {
      await rm(repo, { recursive: true, force: true }).catch(() => undefined)
      await rm(wsRoot, { recursive: true, force: true }).catch(() => undefined)
    }
  })

  it('tracks [done] workers, supports batch/filter safe kill, clamps to host maxActiveSubagents, and wires HTTP resume/replace/kill', async () => {
    const repo = await initTempGitRepo()
    const wsRoot = await mkdtemp(join(tmpdir(), 'dsh-swarm-batch-ws-'))
    try {
      // Host cap (4) clamps plugin config (10)
      const host = createMockHost({ cwd: repo, maxActiveSubagents: 4 })
      await apply(host.ctx, { maxLiveWorkers: 10, enableWorkspaces: true })
      const service = host.getService()!
      service.workspaceRootDir = wsRoot

      const swarmTool = host.tools.get('swarm')!
      const postTool = host.tools.get('swarm_post')!
      const signal = new AbortController().signal

      await swarmTool.execute({ action: 'add', name: 'docs', brief: 'Write docs.' }, { agent: host.root, signal })
      await swarmTool.execute({ action: 'add', name: 'lint', brief: 'Run lint.' }, { agent: host.root, signal })
      await swarmTool.execute({ action: 'add', name: 'dirty-dev', brief: 'Edit code.', workspace: 'share' }, { agent: host.root, signal })
      await swarmTool.execute({ action: 'add', name: 'idle-dev', brief: 'Stand by.' }, { agent: host.root, signal })

      // 4/4 capacity hit because host maxActiveSubagents = 4
      const docs = [...host.agents.values()].find(a => a.id.includes('docs'))!
      const lint = [...host.agents.values()].find(a => a.id.includes('lint'))!
      const dirtyDev = [...host.agents.values()].find(a => a.id.includes('dirty-dev'))!

      await postTool.execute({ message: '@coordinator [done] Docs updated.' }, { agent: docs, signal })
      await postTool.execute({ message: '@coordinator [done] Lint clean.' }, { agent: lint, signal })
      await postTool.execute({ message: '@coordinator [done] Code edited.' }, { agent: dirtyDev, signal })

      // Make dirty-dev's worktree dirty
      const status1 = JSON.parse(await swarmTool.execute({ action: 'status' }, { agent: host.root, signal }) as string)
      expect(status1.capacity).toBe('4/4 live workers')
      expect(status1.reclaimable.done).toEqual(['docs', 'lint', 'dirty-dev'])
      const dirtyRow = status1.members.find((m: any) => m.name === 'dirty-dev')
      await writeFile(join(dirtyRow.workspacePath, 'uncommitted.ts'), 'export {}\n', 'utf8')

      // Capacity error cites finished [done] workers
      await expect(
        swarmTool.execute({ action: 'add', name: 'extra', brief: 'Blocked.' }, { agent: host.root, signal }),
      ).rejects.toThrow(/Finished \(\[done\]\): @docs, @lint, @dirty-dev/)

      // Safe batch filter kill retires clean done workers (docs, lint) and skips dirty-dev
      const pruneRes = await swarmTool.execute({ action: 'kill', filter: 'done' }, { agent: host.root, signal }) as string
      expect(pruneRes).toContain('@docs')
      expect(pruneRes).toContain('@lint')
      expect(pruneRes).toContain('Skipped: @dirty-dev')
      expect(pruneRes).toContain('Live workers: 2/4')

      // Batch `names[]` kill skips coordinator gracefully and kills idle-dev
      const batchRes = await swarmTool.execute(
        { action: 'kill', names: ['coordinator', 'idle-dev'] },
        { agent: host.root, signal },
      ) as string
      expect(batchRes).toContain('Permanently killed @idle-dev')
      expect(batchRes).toContain('Skipped: @coordinator')
      expect(batchRes).toContain('Live workers: 1/4')

      // HTTP route supports `resume` and `kill` (force: true)
      const postAction = host.routes.get('/api/swarm.action')!
      const resumeResp = await postAction(new Request('http://localhost/api/swarm.action', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: 'root-session', action: 'resume', name: 'dirty-dev' }),
      }))
      expect((await resumeResp.json() as any).ok).toBe(true)

      const killResp = await postAction(new Request('http://localhost/api/swarm.action', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: 'root-session', action: 'kill', name: 'dirty-dev', force: true }),
      }))
      const killBody = await killResp.json() as any
      expect(killBody.ok).toBe(true)
      expect(killBody.data.liveWorkers).toBe(0)
    } finally {
      await rm(repo, { recursive: true, force: true }).catch(() => undefined)
      await rm(wsRoot, { recursive: true, force: true }).catch(() => undefined)
    }
  })

  it('enforces strict tool argument validation (INVALID_ARGS), when-gating, isConcurrencySafe, and static/dynamic prompt split', async () => {
    const host = createMockHost({ supportPromptContext: true })
    await apply(host.ctx, { enableWorkspaces: false })

    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const readTool = host.tools.get('swarm_read')!
    const waitTool = host.tools.get('swarm_wait')!
    const signal = new AbortController().signal

    // `when` gating hides board tools until swarm is active
    expect(host.toolWhens.get('swarm')).toBeUndefined()
    expect(host.toolWhens.get('swarm_post')?.({ agent: host.root })).toBe(false)
    expect(host.toolWhens.get('swarm_read')?.({ agent: host.root })).toBe(false)
    expect(host.toolWhens.get('swarm_wait')?.({ agent: host.root })).toBe(false)

    // `isConcurrencySafe` marks read-only operations safe
    expect(readTool.isConcurrencySafe?.({})).toBe(true)
    expect(swarmTool.isConcurrencySafe?.({ action: 'status' })).toBe(true)
    expect(swarmTool.isConcurrencySafe?.({ action: 'models' })).toBe(true)
    expect(swarmTool.isConcurrencySafe?.({ action: 'add' })).toBe(false)

    // Strict validation rejects wrong types (e.g. string "3" for integer n) and unknown keys with INVALID_ARGS
    await expect(
      swarmTool.execute({ action: 'add', name: 'coder', brief: 'Work', n: '3' }, { agent: host.root, signal }),
    ).rejects.toMatchObject({ name: 'ToolArgsError', code: 'INVALID_ARGS' })

    await expect(
      swarmTool.execute({ action: 'kill', name: 'coder', force: 'true' }, { agent: host.root, signal }),
    ).rejects.toMatchObject({ name: 'ToolArgsError', code: 'INVALID_ARGS' })

    await expect(
      swarmTool.execute({ action: 'status', bogusKey: 123 }, { agent: host.root, signal }),
    ).rejects.toMatchObject({ name: 'ToolArgsError', code: 'INVALID_ARGS' })

    // Workspace enum reflects enableWorkspaces: false
    const wsProp = (swarmTool.parameters.properties as Record<string, { enum?: string[] }>).workspace!
    expect(wsProp.enum).toEqual(['inherit'])

    // Spawn worker (and verify maxDepth is NOT hardcoded to 4)
    await swarmTool.execute({ action: 'add', name: 'coder', brief: 'Build feature.' }, { agent: host.root, signal })
    expect(host.activationSpecs[0]!.maxDepth).toBeUndefined()

    // Now `when` gating enables board tools
    expect(host.toolWhens.get('swarm_post')?.({ agent: host.root })).toBe(true)
    expect(host.toolWhens.get('swarm_read')?.({ agent: host.root })).toBe(true)
    expect(host.toolWhens.get('swarm_wait')?.({ agent: host.root })).toBe(true)

    // Prompt split: static section stays identical across posts; dynamic context updates; both disable {{}} interpolation
    expect(host.getPromptFlags()).toEqual({ sectionInterpolate: false, contextInterpolate: false })
    const sectionBefore = host.getPrompt(host.root)
    const contextBefore = host.getPromptContext(host.root)
    expect(sectionBefore).toContain('Coordinator Playbook')
    expect(sectionBefore).not.toContain('Recent Board Activity')
    expect(contextBefore).toContain('Board head: #1')

    await postTool.execute({ message: '@coder check ${{ github.ref }} template' }, { agent: host.root, signal })
    const sectionAfter = host.getPrompt(host.root)
    const contextAfter = host.getPromptContext(host.root)
    expect(sectionAfter).toBe(sectionBefore)
    expect(contextAfter).toContain('Board head: #2')
    expect(contextAfter).toContain('${{ github.ref }}')
  })

  it('handles swarm_wait soft timeout, stopReason aborted/max-tokens/refusal + diagnostic, and maxBoardPosts trimming', async () => {
    const host = createMockHost()
    await apply(host.ctx, { enableWorkspaces: false, maxBoardPosts: 20, rateLimitPerMinute: 0 })
    const service = host.getService()!
    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const signal = new AbortController().signal

    await swarmTool.execute({ action: 'add', name: 'alpha', brief: 'Task A.' }, { agent: host.root, signal })
    await swarmTool.execute({ action: 'add', name: 'beta', brief: 'Task B.' }, { agent: host.root, signal })
    const alpha = [...host.agents.values()].find(a => a.id.includes('alpha'))!
    const beta = [...host.agents.values()].find(a => a.id.includes('beta'))!

    // 1. Soft timeout resolves cleanly instead of hanging forever
    const waitRes = await service.waitForBoard(host.root, { since: 2, mentionsOnly: true, timeoutMs: 25, signal })
    expect(waitRes.woken).toBe(false)
    expect(waitRes.timedOut).toBe(true)
    expect(waitRes.posts).toEqual([])

    // 2. Killing alpha while its activation settles with `aborted` must NOT produce a bogus "stopped abnormally" post
    const killPromise = swarmTool.execute({ action: 'kill', name: 'alpha' }, { agent: host.root, signal })
    host.activationControls.get(alpha.id)!.resolve({ stopReason: 'aborted' })
    host.emit('subagent/end', {
      runId: 'run-abort',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: alpha.id,
      local: true,
      stopReason: 'aborted',
    })
    await killPromise
    const viewAfterKill = await service.getView(host.root)
    expect(viewAfterKill.posts.some(p => p.content.includes('stopped abnormally'))).toBe(false)
    const alphaRow = viewAfterKill.members.find(m => m.name === 'alpha')!
    expect(alphaRow.failureCount ?? 0).toBe(0)

    // 3. `max-tokens` with provider `diagnostic` produces tailored replace hint
    host.emit('subagent/end', {
      runId: 'run-max',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: beta.id,
      local: true,
      stopReason: 'max-tokens',
      diagnostic: 'context window 128k exceeded',
    })
    await new Promise(r => setTimeout(r, 15))
    const viewAfterMax = await service.getView(host.root)
    const betaRow = viewAfterMax.members.find(m => m.name === 'beta')!
    expect(betaRow.lastError).toContain('context window 128k exceeded')
    const alertPost = viewAfterMax.posts.find(p => p.content.includes('hit its token limit'))
    expect(alertPost).toBeDefined()
    expect(alertPost!.content).toContain('replace')

    // 4. `maxBoardPosts` trims oldest posts while preserving monotonically increasing `head`
    for (let i = 0; i < 25; i += 1) {
      await postTool.execute({ message: `Update ${i}` }, { agent: host.root, signal })
    }
    const trimmedView = await service.getView(host.root)
    expect(trimmedView.posts.length).toBeLessThanOrEqual(20)
    expect(trimmedView.head).toBeGreaterThan(25)
    expect(trimmedView.posts[trimmedView.posts.length - 1]!.seq).toBe(trimmedView.head)
  })

  it('catches workers stopping after status-only swarm_post and alerts coordinator if nudges are exhausted', async () => {
    const host = createMockHost()
    await apply(host.ctx)
    const service = host.getService()!
    service.maxWorkerNudges = 1
    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const signal = new AbortController().signal

    await swarmTool.execute(
      { action: 'add', name: 'coder', brief: 'Implement feature X.' },
      { agent: host.root, signal },
    )
    const coder = [...host.agents.values()].find(a => a.id.includes('coder'))!

    // Worker posts a status-only chat message ("reading files now") with no `[done]` and no `@mention`
    const postRes = await postTool.execute(
      { message: '我现在去读文件…' },
      { agent: coder, signal },
    ) as string
    expect(postRes).toContain('NOT a `[done]` report or `@mention` handoff')

    // Worker ends turn immediately -> Worker Continuation Guard wakes it up
    host.emit('subagent/end', {
      runId: 'run-chat-1',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: coder.id,
      local: true,
      stopReason: 'completed',
      lastAssistantMessage: [],
    })
    await new Promise(r => setTimeout(r, 15))
    const nudges = host.sentMessages.filter(m => m.targetId === coder.id && m.text.includes('[Swarm Worker Guard]'))
    expect(nudges).toHaveLength(1)

    // Worker ignores the nudge, posts another status-only message, and ends turn again -> alerts @coordinator
    host.emit('subagent/start', { id: coder.id })
    await postTool.execute({ message: '还在看代码中…' }, { agent: coder, signal })
    host.emit('subagent/end', {
      runId: 'run-chat-2',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: coder.id,
      local: true,
      stopReason: 'completed',
      lastAssistantMessage: [],
    })
    await new Promise(r => setTimeout(r, 15))

    const view = await service.getView(host.root)
    const stallAlert = view.posts.find(p => p.kind === 'system' && p.content.includes('stopped repeatedly without posting'))
    expect(stallAlert).toBeDefined()
    expect(host.sentMessages.some(m => m.targetId === host.root.id && m.text.includes('stopped repeatedly'))).toBe(true)
  })

  it('nudges coordinator when it goes idle with 0 workers after /swarm kickoff and stops nudging after [done]', async () => {
    const host = createMockHost()
    await apply(host.ctx)
    const service = host.getService()!
    service.coordinatorGuardDelayMs = 10
    service.maxCoordinatorNudges = 2
    const swarmTool = host.tools.get('swarm')!
    const postTool = host.tools.get('swarm_post')!
    const swarmCmd = host.commands.get('swarm')!
    const signal = new AbortController().signal

    // 1. User runs `/swarm <goal>`
    await swarmCmd.handler({ agent: host.root, rawInput: 'Fix auth bug with workers', attachments: [] })
    expect(host.steered).toHaveLength(1)

    // Coordinator sets title without spawning workers -> tool returns 0-worker reminder
    const titleRes = await swarmTool.execute(
      { action: 'title', title: 'Auth Fix' },
      { agent: host.root, signal },
    ) as string
    expect(titleRes).toContain('No workers are live yet')

    // Live view surfaces stallWarning even when 0 workers have been spawned
    const viewBefore = await service.getView(host.root)
    expect(viewBefore.stallWarning).toContain('0 live workers')

    // 2. Coordinator goes idle without spawning any worker -> Continuation Guard steers it
    ;(host.root as { status: 'idle' | 'running' }).status = 'idle'
    host.emit('agent/status', host.root, 'idle')
    await new Promise(r => setTimeout(r, 30))

    expect(host.steered).toHaveLength(2)
    const guardSteer = host.steered[1]!.message as { content: Array<{ text: string }> }
    expect(guardSteer.content[0]!.text).toContain('[Swarm Continuation Guard]')
    expect(guardSteer.content[0]!.text).toContain('0 live workers')

    // 3. Once coordinator posts `[done]`, going idle does NOT trigger any further guard steer
    await postTool.execute({ message: '[done] All auth fixes verified.' }, { agent: host.root, signal })
    host.emit('agent/status', { id: host.root.id, status: 'idle' })
    await new Promise(r => setTimeout(r, 30))
    expect(host.steered).toHaveLength(2)
  })
})
