/**
 * Authenticated Fetch routes registered on `ctx.connection.fetch`.
 * Works identically in DeepSeek Harness Desktop (`dsh-app://app/` IPC) and `dsh web` (HTTP).
 */

import type {
  DshHostContext,
  SwarmHttpActionRequest,
  SwarmHttpResponse,
} from '../shared/types.ts'
import type { SwarmService } from './service.ts'

export const SWARM_STATE_PATH = '/api/swarm.state'
export const SWARM_ACTION_PATH = '/api/swarm.action'

function jsonResponse<T>(body: SwarmHttpResponse<T>, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store' },
  })
}

export function registerSwarmRoutes(ctx: DshHostContext, swarm: SwarmService): void {
  ctx.inject(['connection'], (connCtx) => {
    const connection = connCtx.connection ?? connCtx.get<DshHostContext['connection']>('connection')
    if (!connection) return

    const lifetime = new AbortController()
    connCtx.effect(() => () => { lifetime.abort() }, 'dsh-plugin-swarm: routes lifetime')

    connection.fetch.register({
      path: SWARM_STATE_PATH,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const url = new URL(request.url)
          const sessionId = url.searchParams.get('sessionId')?.trim()
          const includeModels = url.searchParams.get('includeModels') === '1'
          if (!sessionId) {
            return jsonResponse({ ok: false, error: 'Missing required `sessionId` query parameter.' }, 400)
          }
          const agent = connCtx.agents.get(sessionId)
          if (!agent) {
            return jsonResponse({ ok: false, error: `Session "${sessionId}" is not currently loaded.` }, 404)
          }
          const root = swarm.rootOf(agent)
          const view = await swarm.getView(root, includeModels)
          return jsonResponse({ ok: true, data: view })
        } catch (error) {
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, 500)
        }
      },
    })

    connection.fetch.register({
      path: SWARM_ACTION_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const payload = (await request.json()) as Partial<SwarmHttpActionRequest>
          if (!payload || typeof payload.sessionId !== 'string' || !payload.sessionId.trim()) {
            return jsonResponse({ ok: false, error: 'Missing `sessionId`.' }, 400)
          }
          const agent = connCtx.agents.get(payload.sessionId.trim())
          if (!agent) {
            return jsonResponse({ ok: false, error: `Session "${payload.sessionId}" is not currently loaded.` }, 404)
          }
          const root = swarm.rootOf(agent)
          const signal = AbortSignal.any([request.signal, lifetime.signal])

          switch (payload.action) {
            case 'enable': {
              const view = await swarm.activate(root, payload.title)
              return jsonResponse({ ok: true, data: view })
            }
            case 'title': {
              if (typeof payload.title !== 'string') {
                return jsonResponse({ ok: false, error: 'Missing `title`.' }, 400)
              }
              const view = await swarm.setTitle(root, payload.title, true)
              return jsonResponse({ ok: true, data: view })
            }
            case 'post': {
              if (typeof payload.content !== 'string') {
                return jsonResponse({ ok: false, error: 'Missing `content`.' }, 400)
              }
              const { view } = await swarm.postToBoard(root, payload.content, signal, { isUser: true })
              return jsonResponse({ ok: true, data: view })
            }
            case 'add': {
              if (typeof payload.name !== 'string' || typeof payload.brief !== 'string') {
                return jsonResponse({ ok: false, error: 'Missing `name` or `brief`.' }, 400)
              }
              const { view } = await swarm.addWorkers(root, {
                name: payload.name,
                brief: payload.brief,
                ...(payload.model ? { model: payload.model } : {}),
                ...(payload.workspace ? { workspace: payload.workspace } : {}),
                ...(payload.fork ? { fork: payload.fork } : {}),
                ...(payload.n !== undefined ? { n: payload.n } : {}),
                ...(payload.tasks ? { tasks: payload.tasks } : {}),
                ...(payload.provider ? { provider: payload.provider } : {}),
              }, signal, true)
              return jsonResponse({ ok: true, data: view })
            }
            case 'model': {
              if (typeof payload.model !== 'string') {
                return jsonResponse({ ok: false, error: 'Missing `model`.' }, 400)
              }
              const { view } = await swarm.switchModel(root, {
                ...(payload.name ? { name: payload.name } : {}),
                model: payload.model,
                ...(payload.reason ? { reason: payload.reason } : {}),
              }, signal, true)
              return jsonResponse({ ok: true, data: view })
            }
            case 'kill': {
              if (typeof payload.name !== 'string') {
                return jsonResponse({ ok: false, error: 'Missing `name`.' }, 400)
              }
              const { view } = await swarm.killWorker(root, payload.name, true)
              return jsonResponse({ ok: true, data: view })
            }
            case 'interrupt': {
              if (typeof payload.name !== 'string') {
                return jsonResponse({ ok: false, error: 'Missing `name`.' }, 400)
              }
              const view = await swarm.interruptWorker(root, payload.name)
              return jsonResponse({ ok: true, data: view })
            }
            default:
              return jsonResponse({ ok: false, error: `Unknown action "${String((payload as { action?: unknown }).action)}".` }, 400)
          }
        } catch (error) {
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, 400)
        }
      },
    })
  })
}
