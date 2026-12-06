import type {
  SwarmHttpActionRequest,
  SwarmHttpResponse,
  SwarmView,
} from '../shared/types.ts'

export async function fetchSwarmState(
  sessionId: string,
  includeModels = false,
  signal?: AbortSignal,
): Promise<SwarmView> {
  const params = new URLSearchParams({ sessionId })
  if (includeModels) params.set('includeModels', '1')
  const res = await fetch(`/api/swarm.state?${params.toString()}`, {
    method: 'GET',
    credentials: 'same-origin',
    ...(signal ? { signal } : {}),
  })
  const json = (await res.json()) as SwarmHttpResponse<SwarmView>
  if (!json.ok) throw new Error(json.error)
  return json.data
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
  const json = (await res.json()) as SwarmHttpResponse<SwarmView>
  if (!json.ok) throw new Error(json.error)
  return json.data
}
