import { describe, expect, it } from 'vitest'
import { apply } from '../src/host/index.ts'
import type {
  DshAgent,
  DshCommandRegistration,
  DshContentBlock,
  DshHostContext,
  DshSession,
  DshSessionEvent,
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

  const projections = new Map<string, {
    init: (header: { id: string }, inherited: number) => any
    apply: (state: any, event: DshSessionEvent) => any
  }>()
  const sessionStates = new WeakMap<DshSession, Map<string, any>>()

  function makeSession(id: string, cwd = '/workspace'): DshSession {
    let seq = 0
    const session: DshSession = {
      id,
      header: { id, cwd },
      append(type: string, data: unknown) {
        const event: DshSessionEvent = { seq: seq++, type, data, time: Date.now() }
        let stateMap = sessionStates.get(session)
        if (!stateMap) {
          stateMap = new Map()
          sessionStates.set(session, stateMap)
        }
        for (const [key, def] of projections) {
          const cur = stateMap.has(key) ? stateMap.get(key) : def.init(session.header, 0)
          stateMap.set(key, def.apply(cur, event))
        }
      },
    }
    return session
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
    sessionProjections: {
      async register(def) {
        projections.set(def.key, def)
        return {
          stateOf(session: DshSession) {
            let stateMap = sessionStates.get(session)
            if (!stateMap) {
              stateMap = new Map()
              sessionStates.set(session, stateMap)
            }
            if (!stateMap.has(def.key)) {
              stateMap.set(def.key, def.init(session.header, 0))
            }
            return stateMap.get(def.key)
          },
        }
      },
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
    'agents', 'sessions', 'sessionProjections', 'subagents', 'tools', 'systemPrompt',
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
})
