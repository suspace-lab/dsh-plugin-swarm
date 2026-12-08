import { describe, expect, it, vi } from 'vitest'
import { registerSwarmRoutes, SWARM_ACTION_PATH, SWARM_MESSAGES_PATH, SWARM_STATE_PATH } from '../src/host/routes.ts'
import type { SwarmService } from '../src/host/service.ts'
import { SwarmPersistenceError } from '../src/host/store.ts'
import type { DshAgent, DshHostContext, SwarmView } from '../src/shared/types.ts'

function makeAgent(id: string): DshAgent {
  return {
    id,
    status: 'idle',
    options: {},
    session: { id, header: { id, cwd: '/repo' } },
  }
}

function makeFakeView(sessionId: string): SwarmView {
  return {
    sessionId,
    active: true,
    title: 'Test Swarm',
    maxLiveWorkers: 4,
    liveWorkers: 0,
    head: 1,
    totalPosts: 1,
    etag: 'etag-abc',
    members: [],
    posts: [],
  }
}

function setupRoutes(overrides: Partial<Record<keyof SwarmService, unknown>> = {}) {
  const root = makeAgent('sess-1')
  const routes = new Map<string, { methods: readonly string[]; fetch: (req: Request) => Promise<Response> }>()
  const disposers: Array<() => void> = []

  const swarm = {
    rootOf: (agent: DshAgent) => agent,
    getStatePayload: vi.fn(async (_root: DshAgent, opts: { etag?: string }) => {
      if (opts.etag === 'etag-abc') {
        return { sessionId: 'sess-1', unchanged: true as const, etag: 'etag-abc' }
      }
      return makeFakeView('sess-1')
    }),
    getMessagesPage: vi.fn(() => ({
      sessionId: 'sess-1',
      totalPosts: 1,
      offset: 0,
      posts: [],
    })),
    activate: vi.fn(async () => makeFakeView('sess-1')),
    setTitle: vi.fn(async () => makeFakeView('sess-1')),
    postToBoard: vi.fn(async () => ({ view: makeFakeView('sess-1') })),
    addWorkers: vi.fn(async () => ({ view: makeFakeView('sess-1') })),
    switchModel: vi.fn(async () => ({ view: makeFakeView('sess-1') })),
    resumeWorker: vi.fn(async () => ({ view: makeFakeView('sess-1') })),
    replaceWorker: vi.fn(async () => ({ view: makeFakeView('sess-1') })),
    killWorker: vi.fn(async () => ({ view: makeFakeView('sess-1') })),
    interruptWorker: vi.fn(async () => makeFakeView('sess-1')),
    ...overrides,
  } as unknown as SwarmService

  const connection = {
    fetch: {
      register(route: { path: string; methods: readonly string[]; fetch: (req: Request) => Promise<Response> }) {
        routes.set(route.path, route)
        return () => { routes.delete(route.path) }
      },
    },
  }

  const ctx = {
    agents: {
      get: (id: string) => (id === 'sess-1' ? root : undefined),
      list: () => [root],
    },
    connection,
    get: (name: string) => (name === 'connection' ? connection : undefined),
    inject: (_services: readonly string[], cb: (c: DshHostContext) => void) => {
      cb(ctx as unknown as DshHostContext)
      return () => undefined
    },
    effect: (cb: () => (() => void) | void) => {
      const dispose = cb()
      if (dispose) disposers.push(dispose)
      return () => { dispose?.() }
    },
  } as unknown as DshHostContext

  registerSwarmRoutes(ctx, swarm)
  return { routes, swarm, disposers }
}

describe('registerSwarmRoutes', () => {
  it('registers all three routes and cleans them up when effects dispose', () => {
    const { routes, disposers } = setupRoutes()
    expect([...routes.keys()].sort()).toEqual([SWARM_ACTION_PATH, SWARM_MESSAGES_PATH, SWARM_STATE_PATH])
    expect(routes.get(SWARM_STATE_PATH)!.methods).toEqual(['GET'])
    expect(routes.get(SWARM_MESSAGES_PATH)!.methods).toEqual(['GET'])
    expect(routes.get(SWARM_ACTION_PATH)!.methods).toEqual(['POST'])

    for (const dispose of disposers) dispose()
    expect(routes.size).toBe(0)
  })

  it('validates sessionId, returns 404 for unloaded sessions, and supports If-None-Match 304', async () => {
    const { routes } = setupRoutes()
    const stateRoute = routes.get(SWARM_STATE_PATH)!.fetch

    const missing = await stateRoute(new Request('http://local/api/swarm.state'))
    expect(missing.status).toBe(400)

    const notFound = await stateRoute(new Request('http://local/api/swarm.state?sessionId=unknown'))
    expect(notFound.status).toBe(404)

    const ok = await stateRoute(new Request('http://local/api/swarm.state?sessionId=sess-1'))
    expect(ok.status).toBe(200)
    expect(ok.headers.get('etag')).toBe('"etag-abc"')

    // Standard HTTP If-None-Match yields 304 Not Modified
    const notModified = await stateRoute(new Request('http://local/api/swarm.state?sessionId=sess-1', {
      headers: { 'if-none-match': '"etag-abc"' },
    }))
    expect(notModified.status).toBe(304)

    // Query ?etag= preserves JSON { unchanged: true } envelope for backwards compatibility
    const queryUnchanged = await stateRoute(new Request('http://local/api/swarm.state?sessionId=sess-1&etag=etag-abc'))
    expect(queryUnchanged.status).toBe(200)
    const body = await queryUnchanged.json() as { ok: boolean; data: { unchanged: boolean } }
    expect(body.ok).toBe(true)
    expect(body.data.unchanged).toBe(true)
  })

  it('validates action payloads, rejects bad JSON / unknown actions, and returns 500 on persistence failures', async () => {
    const { routes } = setupRoutes()
    const actionRoute = routes.get(SWARM_ACTION_PATH)!.fetch

    const badJson = await actionRoute(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: '{not-json',
    }))
    expect(badJson.status).toBe(400)

    const unknownAction = await actionRoute(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'sess-1', action: 'nope' }),
    }))
    expect(unknownAction.status).toBe(400)

    const missingKillTarget = await actionRoute(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'sess-1', action: 'kill' }),
    }))
    expect(missingKillTarget.status).toBe(400)

    // Persistence failure maps to 500
    const failing = setupRoutes({
      postToBoard: vi.fn(async () => { throw new SwarmPersistenceError('disk full') }),
    })
    const persistErr = await failing.routes.get(SWARM_ACTION_PATH)!.fetch(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'sess-1', action: 'post', content: 'hi' }),
    }))
    expect(persistErr.status).toBe(500)
  })

  it('forwards reasoningEffort on add/model/resume/replace and allows effort-only model switches', async () => {
    const { routes, swarm } = setupRoutes()
    const actionRoute = routes.get(SWARM_ACTION_PATH)!.fetch

    const addRes = await actionRoute(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'sess-1', action: 'add', name: 'rev', brief: 'Review', reasoningEffort: 'high' }),
    }))
    expect(addRes.status).toBe(200)
    expect(swarm.addWorkers).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'rev', brief: 'Review', reasoningEffort: 'high' }),
      expect.anything(),
      true,
    )

    // Effort-only model switch (no `model` required)
    const effortRes = await actionRoute(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'sess-1', action: 'model', name: 'rev', reasoningEffort: 'max' }),
    }))
    expect(effortRes.status).toBe(200)
    expect(swarm.switchModel).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'rev', reasoningEffort: 'max' }),
      expect.anything(),
      true,
    )

    // Model switch with neither model nor reasoningEffort -> 400
    const badModelRes = await actionRoute(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'sess-1', action: 'model', name: 'rev' }),
    }))
    expect(badModelRes.status).toBe(400)

    const resumeRes = await actionRoute(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'sess-1', action: 'resume', name: 'rev', reasoningEffort: 'low' }),
    }))
    expect(resumeRes.status).toBe(200)
    expect(swarm.resumeWorker).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'rev', reasoningEffort: 'low' }),
      expect.anything(),
      true,
    )

    const replaceRes = await actionRoute(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: JSON.stringify({ sessionId: 'sess-1', action: 'replace', name: 'rev', reasoningEffort: 'high' }),
    }))
    expect(replaceRes.status).toBe(200)
    expect(swarm.replaceWorker).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'rev', reasoningEffort: 'high' }),
      expect.anything(),
      true,
    )
  })

  it('forwards isolated and readOnly flags on add and replace', async () => {
    const { routes, swarm } = setupRoutes()
    const actionRoute = routes.get(SWARM_ACTION_PATH)!.fetch

    const addRes = await actionRoute(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: 'sess-1',
        action: 'add',
        name: 'blind-audit',
        brief: 'Audit diff blindly',
        isolated: true,
        readOnly: true,
      }),
    }))
    expect(addRes.status).toBe(200)
    expect(swarm.addWorkers).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'blind-audit', isolated: true, readOnly: true }),
      expect.anything(),
      true,
    )

    const replaceRes = await actionRoute(new Request('http://local/api/swarm.action', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: 'sess-1',
        action: 'replace',
        name: 'blind-audit',
        isolated: true,
        readOnly: true,
      }),
    }))
    expect(replaceRes.status).toBe(200)
    expect(swarm.replaceWorker).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'blind-audit', isolated: true, readOnly: true }),
      expect.anything(),
      true,
    )
  })
})
