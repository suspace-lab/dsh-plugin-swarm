/**
 * Durable Swarm board/roster state: schema, defaults, and pure record helpers.
 *
 * The state is **not** kept in the Session event log. Harness 0.2.2 persistence
 * refuses a log containing an event type outside `KNOWN_SESSION_EVENT_TYPES`
 * unless the envelope carries `ignorable: true`, and `Session.append()` cannot
 * set that marker — writing `swarm/*` events made the session unreadable after
 * a restart. The plugin now keeps this data in a `ctx.storageDomain` domain
 * (plugin-owned records invisible to the model and the session log), with an
 * in-memory fallback when the storage domain service is unavailable.
 */

import { z } from 'zod'
import type { SwarmBoardPost, SwarmMemberRecord, SwarmStateSnapshot } from '../shared/types.ts'

const modelRefSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
  reasoningEffort: z.string().min(1).optional(),
})

const memberRecordSchema = z.object({
  name: z.string().min(1),
  sessionId: z.string().min(1),
  role: z.enum(['coordinator', 'worker']),
  spawnedBy: z.string().min(1).optional(),
  backend: z.string().min(1),
  model: modelRefSchema.optional(),
  workspaceMode: z.enum(['inherit', 'share', 'branch']),
  workspacePath: z.string(),
  gitBranch: z.string().optional(),
  brief: z.string().optional(),
  forkedFrom: z.string().optional(),
  killed: z.boolean(),
  createdAt: z.number(),
  killedAt: z.number().optional(),
  lastReadSeq: z.number().int().nonnegative().optional(),
  lastNudgedSeq: z.number().int().nonnegative().optional(),
  waitSince: z.number().int().nonnegative().optional(),
  wakeMode: z.enum(['mentions', 'anything', 'working']).optional(),
  phase: z.enum(['starting', 'running', 'idle', 'failed', 'killed']).optional(),
  lastStopReason: z.string().optional(),
  lastError: z.string().optional(),
  failureCount: z.number().int().nonnegative().optional(),
  doneSeq: z.number().int().positive().optional(),
  replacedBy: z.string().min(1).optional(),
  workspaceTransferred: z.boolean().optional(),
})

const boardPostSchema = z.object({
  id: z.string().min(1),
  seq: z.number().int().nonnegative(),
  author: z.string().min(1),
  authorRole: z.enum(['user', 'coordinator', 'worker', 'system']),
  content: z.string(),
  mentions: z.array(z.string()),
  kind: z.enum(['message', 'brief', 'system', 'model-switch', 'kill']),
  timestamp: z.number(),
})

/** One root session's swarm snapshot, validated at the storage-domain boundary. */
export const swarmStateSchema = z.object({
  active: z.boolean(),
  title: z.string(),
  maxLiveWorkers: z.number().int().min(1),
  members: z.array(memberRecordSchema),
  posts: z.array(boardPostSchema),
  nextPostSeq: z.number().int().min(1),
})

export function emptySwarmState(defaultMaxLiveWorkers = 10): SwarmStateSnapshot {
  return {
    active: false,
    title: 'Swarm',
    maxLiveWorkers: defaultMaxLiveWorkers,
    members: [],
    posts: [],
    nextPostSeq: 1,
  }
}

/** Insert or replace one member record, preserving roster order. */
export function upsertMember(
  members: readonly SwarmMemberRecord[],
  member: SwarmMemberRecord,
): readonly SwarmMemberRecord[] {
  const index = members.findIndex(item => item.name === member.name)
  if (index < 0) return [...members, member]
  return members.map((item, at) => (at === index ? member : item))
}

/** Patch one member record; returns the same array reference when the member is absent. */
export function patchMember(
  members: readonly SwarmMemberRecord[],
  name: string,
  patch: (member: SwarmMemberRecord) => SwarmMemberRecord,
): readonly SwarmMemberRecord[] {
  let changed = false
  const next = members.map((member) => {
    if (member.name !== name) return member
    const updated = patch(member)
    if (updated !== member) changed = true
    return updated
  })
  return changed ? next : members
}

/** Append one post and advance `nextPostSeq`. */
export function withPost(state: SwarmStateSnapshot, post: SwarmBoardPost): SwarmStateSnapshot {
  return {
    ...state,
    active: true,
    posts: [...state.posts, post],
    nextPostSeq: Math.max(state.nextPostSeq, post.seq + 1),
  }
}
