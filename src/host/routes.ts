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
import { SwarmPersistenceError } from './store.ts'

export const SWARM_STATE_PATH = '/api/swarm.state'
export const SWARM_MESSAGES_PATH = '/api/swarm.messages'
export const SWARM_ACTION_PATH = '/api/swarm.action'

function parseNonNegativeIntParam(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') return undefined
  const n = Number(raw)
  return Number.isInteger(n) && n >= 0 ? n : undefined
}

function parsePositiveIntParam(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') return undefined
  const n = Number(raw)
  return Number.isInteger(n) && n >= 1 ? n : undefined
}

function jsonResponse<T>(
  body: SwarmHttpResponse<T>,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store', ...extraHeaders },
  })
}

function stripEtagQuotes(raw: string | null): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim().replace(/^W\//, '').replace(/^"|"$/g, '').trim()
  return trimmed || undefined
}

export function registerSwarmRoutes(ctx: DshHostContext, swarm: SwarmService): void {
  ctx.inject(['connection'], (connCtx) => {
    const connection = connCtx.get<DshHostContext['connection']>('connection')
    if (!connection) return

    const lifetime = new AbortController()
    connCtx.effect(() => () => { lifetime.abort() }, 'dsh-plugin-swarm: routes lifetime')

    connCtx.effect(() => connection.fetch.register({
      path: SWARM_STATE_PATH,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (request.signal?.aborted || lifetime.signal.aborted) {
          return jsonResponse({ ok: false, error: 'Request aborted.' }, 499)
        }
        try {
          const url = new URL(request.url)
          const sessionId = url.searchParams.get('sessionId')?.trim()
          const includeModels = url.searchParams.get('includeModels') === '1'
          const queryEtag = url.searchParams.get('etag')?.trim() || undefined
          const headerEtag = stripEtagQuotes(request.headers.get('if-none-match'))
          const etag = queryEtag ?? headerEtag
          const since = parseNonNegativeIntParam(url.searchParams.get('since'))
          const known = parseNonNegativeIntParam(url.searchParams.get('known'))
          const tail = parsePositiveIntParam(url.searchParams.get('tail'))
          if (!sessionId) {
            return jsonResponse({ ok: false, error: 'Missing required `sessionId` query parameter.' }, 400)
          }
          const agent = connCtx.agents.get(sessionId)
          if (!agent) {
            return jsonResponse({ ok: false, error: `Session "${sessionId}" is not currently loaded.` }, 404)
          }
          const root = swarm.rootOf(agent)
          const payload = await swarm.getStatePayload(root, {
            includeModels,
            ...(etag ? { etag } : {}),
            ...(since !== undefined ? { since } : {}),
            ...(known !== undefined ? { known } : {}),
            ...(tail !== undefined ? { tail } : {}),
          })
          // If client sent standard If-None-Match (without query etag), reply 304 Not Modified.
          if ('unchanged' in payload && !queryEtag && headerEtag) {
            return new Response(null, {
              status: 304,
              headers: { 'cache-control': 'no-store', etag: `"${payload.etag}"` },
            })
          }
          const responseEtag = 'etag' in payload && payload.etag ? { etag: `"${payload.etag}"` } : undefined
          return jsonResponse({ ok: true, data: payload }, 200, responseEtag)
        } catch (error) {
          const status = error instanceof URIError ? 400 : 500
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, status)
        }
      },
    }), 'dsh-plugin-swarm: state route')

    connCtx.effect(() => connection.fetch.register({
      path: SWARM_MESSAGES_PATH,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (request.signal?.aborted || lifetime.signal.aborted) {
          return jsonResponse({ ok: false, error: 'Request aborted.' }, 499)
        }
        try {
          const url = new URL(request.url)
          const sessionId = url.searchParams.get('sessionId')?.trim()
          const beforeSeq = parsePositiveIntParam(url.searchParams.get('beforeSeq'))
          const fromSeq = parsePositiveIntParam(url.searchParams.get('fromSeq'))
          const limit = parsePositiveIntParam(url.searchParams.get('limit'))
          if (!sessionId) {
            return jsonResponse({ ok: false, error: 'Missing required `sessionId` query parameter.' }, 400)
          }
          const agent = connCtx.agents.get(sessionId)
          if (!agent) {
            return jsonResponse({ ok: false, error: `Session "${sessionId}" is not currently loaded.` }, 404)
          }
          const root = swarm.rootOf(agent)
          const page = swarm.getMessagesPage(root, {
            ...(beforeSeq !== undefined ? { beforeSeq } : {}),
            ...(fromSeq !== undefined ? { fromSeq } : {}),
            ...(limit !== undefined ? { limit } : {}),
          })
          return jsonResponse({ ok: true, data: page })
        } catch (error) {
          const status = error instanceof URIError ? 400 : 500
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, status)
        }
      },
    }), 'dsh-plugin-swarm: messages route')

    connCtx.effect(() => connection.fetch.register({
      path: SWARM_ACTION_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          let payload: Partial<SwarmHttpActionRequest>
          try {
            payload = (await request.json()) as Partial<SwarmHttpActionRequest>
          } catch {
            return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400)
          }
          if (!payload || typeof payload !== 'object' || typeof payload.sessionId !== 'string' || !payload.sessionId.trim()) {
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
                ...(typeof payload.reasoningEffort === 'string' && payload.reasoningEffort.trim()
                  ? { reasoningEffort: payload.reasoningEffort.trim() }
                  : {}),
                ...(payload.workspace ? { workspace: payload.workspace } : {}),
                ...(payload.fork ? { fork: payload.fork } : {}),
                ...(typeof payload.isolated === 'boolean' ? { isolated: payload.isolated } : {}),
                ...(typeof payload.readOnly === 'boolean' ? { readOnly: payload.readOnly } : {}),
                ...(payload.n !== undefined ? { n: payload.n } : {}),
                ...(payload.tasks ? { tasks: payload.tasks } : {}),
                ...(payload.provider ? { provider: payload.provider } : {}),
              }, signal, true)
              return jsonResponse({ ok: true, data: view })
            }
            case 'model': {
              const hasModel = typeof payload.model === 'string' && payload.model.trim() !== ''
              const hasEffort = typeof payload.reasoningEffort === 'string' && payload.reasoningEffort.trim() !== ''
              if (!hasModel && !hasEffort) {
                return jsonResponse({ ok: false, error: 'Missing `model` or `reasoningEffort`.' }, 400)
              }
              const { view } = await swarm.switchModel(root, {
                ...(payload.name ? { name: payload.name } : {}),
                ...(hasModel ? { model: payload.model!.trim() } : {}),
                ...(hasEffort ? { reasoningEffort: payload.reasoningEffort!.trim() } : {}),
                ...(payload.reason ? { reason: payload.reason } : {}),
              }, signal, true)
              return jsonResponse({ ok: true, data: view })
            }
            case 'resume': {
              if (typeof payload.name !== 'string') {
                return jsonResponse({ ok: false, error: 'Missing `name`.' }, 400)
              }
              const { view } = await swarm.resumeWorker(root, {
                name: payload.name,
                ...(typeof payload.message === 'string' ? { message: payload.message } : {}),
                ...(typeof payload.model === 'string' ? { model: payload.model } : {}),
                ...(typeof payload.reasoningEffort === 'string' && payload.reasoningEffort.trim()
                  ? { reasoningEffort: payload.reasoningEffort.trim() }
                  : {}),
              }, signal, true)
              return jsonResponse({ ok: true, data: view })
            }
            case 'replace': {
              if (typeof payload.name !== 'string') {
                return jsonResponse({ ok: false, error: 'Missing `name`.' }, 400)
              }
              const { view } = await swarm.replaceWorker(root, {
                name: payload.name,
                ...(typeof payload.newName === 'string' ? { newName: payload.newName } : {}),
                ...(typeof payload.brief === 'string' ? { brief: payload.brief } : {}),
                ...(typeof payload.model === 'string' ? { model: payload.model } : {}),
                ...(typeof payload.reasoningEffort === 'string' && payload.reasoningEffort.trim()
                  ? { reasoningEffort: payload.reasoningEffort.trim() }
                  : {}),
                ...(typeof payload.preserveWorkspace === 'boolean' ? { preserveWorkspace: payload.preserveWorkspace } : {}),
                ...(typeof payload.isolated === 'boolean' ? { isolated: payload.isolated } : {}),
                ...(typeof payload.readOnly === 'boolean' ? { readOnly: payload.readOnly } : {}),
                ...(typeof payload.provider === 'string' ? { provider: payload.provider } : {}),
              }, signal, true)
              return jsonResponse({ ok: true, data: view })
            }
            case 'kill': {
              const hasName = typeof payload.name === 'string' && payload.name.trim() !== ''
              const hasNames = Array.isArray(payload.names) && payload.names.length > 0
              const hasFilter = payload.filter === 'done' || payload.filter === 'failed' || payload.filter === 'stopped'
              if (!hasName && !hasNames && !hasFilter) {
                return jsonResponse({ ok: false, error: 'Missing `name`, `names`, or `filter`.' }, 400)
              }
              const { view } = await swarm.killWorker(root, {
                ...(hasName ? { name: payload.name! } : {}),
                ...(hasNames ? { names: payload.names! } : {}),
                ...(hasFilter ? { filter: payload.filter! } : {}),
                ...(typeof payload.force === 'boolean' ? { force: payload.force } : {}),
                isUser: true,
              })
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
          const status = error instanceof SwarmPersistenceError ? 500 : 400
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, status)
        }
      },
    }), 'dsh-plugin-swarm: action route')
  })
}
