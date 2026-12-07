import { describe, expect, it } from 'vitest'
import { apply } from '../src/host/index.ts'
import type {
  DshAgent,
  DshCommandRegistration,
  DshContentBlock,
  DshHostContext,
  DshSession,
  DshSubagentActivation,
  DshToolDefinition,
} from '../src/shared/types.ts'

function createMockHost(options: { supportSubagentSelectModel?: boolean } = {}) {
  const agents = new Map<string, DshAgent>()
  const tools = new Map<string, DshToolDefinition>()
  const commands = new Map<string, DshCommandRegistration>()
  const routes = new Map<string, (req: Request) => Promise<Response>>()
  const listeners = new Map<string, Array<(...args: any[]) => unknown>>()
  const sentMessages: Array<{ sender: string; targetId: string; text: string }> = []
  const interrupted: string[] = []
  const disposed: string[] = []
  const steered: Array<{ id: string; message: unknown }> = []
  let promptSectionFn: ((ctx: { agent?: DshAgent }) => string) | undefined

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

  function makeSession(id: string, cwd = '/workspace'): DshSession {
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
      rootOf: () => root,
      namesOf: agent => ({ self: agent.id === root.id ? 'lead' : agent.id }),
      async startActivation(spec): Promise<DshSubagentActivation> {
        const childId = `child-${++childCounter}-${spec.name ?? 'worker'}`
        const initialModel = spec.agentOptions?.provider && spec.agentOptions?.model
          ? { provider: spec.agentOptions.provider, model: spec.agentOptions.model }
          : { provider: 'deepseek', model: 'deepseek-chat' }
        makeAgent(childId, 'idle', initialModel)
        return {
          childId,
          name: spec.name ?? childId,
          messageId: `msg-${childCounter}`,
          result: new Promise(() => undefined),
          async dispose() {
            disposed.push(childId)
            agents.delete(childId)
          },
        }
      },
      async sendMessage(sender, targetId, content: DshContentBlock[]) {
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
      register(tool) {
        tools.set(tool.name, tool)
        return () => { tools.delete(tool.name) }
      },
    },
    systemPrompt: {
      section(spec) {
        promptSectionFn = spec.text
        return () => { promptSectionFn = undefined }
      },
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
    commands,
    routes,
    sentMessages,
    interrupted,
    disposed,
    steered,
    emit,
    getPrompt: (agent: DshAgent) => promptSectionFn?.({ agent }) ?? '',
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

  it('auto-mirrors final assistant output onto the board on subagent/end', async () => {
    const host = createMockHost()
    await apply(host.ctx)
    const swarmTool = host.tools.get('swarm')!
    const signal = new AbortController().signal

    await swarmTool.execute(
      { action: 'add', name: 'researcher', brief: 'Summarize architecture.' },
      { agent: host.root, signal },
    )
    const researcher = [...host.agents.values()].find(a => a.id.includes('researcher'))!

    host.emit('subagent/end', {
      runId: 'run-1',
      provider: 'spawn',
      parentSessionId: host.root.id,
      id: researcher.id,
      local: true,
      stopReason: 'completed',
      lastAssistantMessage: [{ type: 'text', text: 'Architecture summary complete.' }],
    })

    // Allow microtask flush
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

  it('splits coordinator vs worker prompt playbooks and enforces Antigravity swarm guardrails', async () => {
    const host = createMockHost()
    await apply(host.ctx, { enableWorkspaces: false })

    const swarmTool = host.tools.get('swarm')!
    expect(swarmTool.description).toContain('NEVER start or inspect a swarm on your own')

    const inactivePrompt = host.getPrompt(host.root)
    expect(inactivePrompt).toContain('Never start or inspect a swarm on your own')

    const signal = new AbortController().signal
    await swarmTool.execute(
      { action: 'add', name: 'parser', brief: 'Own src/parser.ts and report [done] when tests pass.' },
      { agent: host.root, signal },
    )
    const parser = [...host.agents.values()].find(a => a.id.includes('parser'))!

    const coordPrompt = host.getPrompt(host.root)
    expect(coordPrompt).toContain('### Coordinator Playbook')
    expect(coordPrompt).not.toContain('### Worker Playbook')
    expect(coordPrompt).toContain('Do not do the technical work')
    expect(coordPrompt).toContain('[done] <summary>')

    const workerPrompt = host.getPrompt(parser)
    expect(workerPrompt).toContain('### Worker Playbook')
    expect(workerPrompt).not.toContain('### Coordinator Playbook')
    expect(workerPrompt).toContain('Stay in your lane')
    expect(workerPrompt).toContain('@coordinator [done] <summary>')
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
})
