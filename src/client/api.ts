import type {
  SwarmBoardPost,
  SwarmHttpActionRequest,
  SwarmHttpResponse,
  SwarmView,
} from '../shared/types.ts'

/** Conditional "nothing changed" reply (newer hosts only). */
export interface SwarmUnchangedPayload {
  readonly sessionId: string
  readonly unchanged: true
  readonly etag: string
}

export type SwarmStateResponse = SwarmView | SwarmUnchangedPayload

export interface FetchSwarmStateOptions {
  readonly includeModels?: boolean
  /** Last etag seen; newer hosts reply `{ unchanged: true }` when nothing changed. */
  readonly etag?: string
  /** Delta anchor: seq of the last post the client holds. */
  readonly since?: number
  /** Delta anchor: number of posts (from history start) the client holds. */
  readonly known?: number
  /** Ask for only the latest N posts on a cold load. */
  readonly tail?: number
  readonly signal?: AbortSignal
}

export interface SwarmMessagesPageResponse {
  readonly sessionId: string
  readonly totalPosts: number
  readonly offset: number
  readonly posts: readonly SwarmBoardPost[]
}

async function readJson<T>(res: Response): Promise<T> {
  let json: SwarmHttpResponse<T>
  try {
    json = (await res.json()) as SwarmHttpResponse<T>
  } catch {
    throw new Error(`Swarm host returned HTTP ${res.status}`)
  }
  if (!json.ok) throw new Error(json.error)
  return json.data
}

/**
 * Fetch the swarm state. Older hosts ignore the conditional/delta params and always
 * return a full view, so callers must handle both shapes.
 */
export async function fetchSwarmStatePayload(
  sessionId: string,
  options: FetchSwarmStateOptions = {},
): Promise<SwarmStateResponse> {
  const params = new URLSearchParams({ sessionId })
  if (options.includeModels) params.set('includeModels', '1')
  if (options.etag) params.set('etag', options.etag)
  if (options.since !== undefined && options.known !== undefined) {
    params.set('since', String(options.since))
    params.set('known', String(options.known))
  }
  if (options.tail !== undefined) params.set('tail', String(options.tail))
  const res = await fetch(`/api/swarm.state?${params.toString()}`, {
    method: 'GET',
    credentials: 'same-origin',
    ...(options.signal ? { signal: options.signal } : {}),
  })
  return readJson<SwarmStateResponse>(res)
}

/** Backwards-compatible full-state fetch. */
export async function fetchSwarmState(
  sessionId: string,
  includeModels = false,
  signal?: AbortSignal,
): Promise<SwarmView> {
  const payload = await fetchSwarmStatePayload(sessionId, { includeModels, ...(signal ? { signal } : {}) })
  if ('unchanged' in payload) throw new Error('Unexpected conditional response')
  return payload
}

/** Page older board history (newer hosts only). */
export async function fetchSwarmMessages(
  sessionId: string,
  options: { readonly beforeSeq?: number; readonly fromSeq?: number; readonly limit?: number; readonly signal?: AbortSignal } = {},
): Promise<SwarmMessagesPageResponse> {
  const params = new URLSearchParams({ sessionId })
  if (options.beforeSeq !== undefined) params.set('beforeSeq', String(options.beforeSeq))
  if (options.fromSeq !== undefined) params.set('fromSeq', String(options.fromSeq))
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  const res = await fetch(`/api/swarm.messages?${params.toString()}`, {
    method: 'GET',
    credentials: 'same-origin',
    ...(options.signal ? { signal: options.signal } : {}),
  })
  return readJson<SwarmMessagesPageResponse>(res)
}

export async function postSwarmAction(
  payload: SwarmHttpActionRequest,
  signal?: AbortSignal,
): Promise<SwarmView> {
  const res = await fetch('/api/swarm.action', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    ...(signal ? { signal } : {}),
  })
  return readJson<SwarmView>(res)
}
