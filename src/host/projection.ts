/**
 * Durable Swarm state projection persisted in the root DSH Session log.
 * Replays cleanly across restarts of DeepSeek Harness Desktop / WebUI.
 */

import { z } from 'zod'
import type {
  DshSessionEvent,
  SwarmBoardPost,
  SwarmMemberRecord,
  SwarmModelRef,
  SwarmStateSnapshot,
  SwarmWakeMode,
} from '../shared/types.ts'

export const SWARM_PROJECTION_KEY = 'swarm'
export const SWARM_PROJECTION_VERSION = 1

export const SWARM_EVENT_ACTIVATE = 'swarm/activate'
export const SWARM_EVENT_TITLE = 'swarm/title'
export const SWARM_EVENT_MEMBER_ADDED = 'swarm/member-added'
export const SWARM_EVENT_MEMBER_MODEL = 'swarm/member-model'
export const SWARM_EVENT_MEMBER_KILLED = 'swarm/member-killed'
export const SWARM_EVENT_MEMBER_READ = 'swarm/member-read'
export const SWARM_EVENT_MEMBER_NUDGED = 'swarm/member-nudged'
export const SWARM_EVENT_MEMBER_WAIT = 'swarm/member-wait'
export const SWARM_EVENT_POST = 'swarm/post'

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

export const swarmStateSchema = z.object({
  active: z.boolean(),
  title: z.string(),
  maxLiveWorkers: z.number().int().min(1),
  members: z.array(memberRecordSchema),
  posts: z.array(boardPostSchema),
  nextPostSeq: z.number().int().min(1),
})

export const swarmWireViewSchema = z.object({
  active: z.boolean(),
  title: z.string(),
  maxLiveWorkers: z.number().int().min(1),
  head: z.number().int().nonnegative(),
  totalPosts: z.number().int().nonnegative(),
  members: z.array(memberRecordSchema),
  posts: z.array(boardPostSchema),
})

export type SwarmProjectionWireView = z.infer<typeof swarmWireViewSchema>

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

export function applySwarmEvent(
  state: SwarmStateSnapshot,
  event: DshSessionEvent,
): SwarmStateSnapshot {
  if (!event.type.startsWith('swarm/')) return state
  const data = event.data as Record<string, unknown> | null | undefined
  if (typeof data !== 'object' || data === null) return state

  switch (event.type) {
    case SWARM_EVENT_ACTIVATE: {
      const title = typeof data.title === 'string' && data.title.trim() !== ''
        ? data.title.trim()
        : state.title
      const maxLiveWorkers = typeof data.maxLiveWorkers === 'number' && Number.isInteger(data.maxLiveWorkers) && data.maxLiveWorkers >= 1
        ? data.maxLiveWorkers
        : state.maxLiveWorkers
      return { ...state, active: true, title, maxLiveWorkers }
    }

    case SWARM_EVENT_TITLE: {
      if (typeof data.title !== 'string') return state
      const trimmed = data.title.trim()
      if (trimmed === '') return state
      return { ...state, active: true, title: trimmed }
    }

    case SWARM_EVENT_MEMBER_ADDED: {
      const parsed = memberRecordSchema.safeParse(data.member)
      if (!parsed.success) return state
      const member = parsed.data as SwarmMemberRecord
      const existingIndex = state.members.findIndex(m => m.name === member.name)
      const members = existingIndex >= 0
        ? state.members.map((m, i) => (i === existingIndex ? member : m))
        : [...state.members, member]
      return { ...state, active: true, members }
    }

    case SWARM_EVENT_MEMBER_MODEL: {
      const name = typeof data.name === 'string' ? data.name : undefined
      const parsedModel = modelRefSchema.safeParse(data.model)
      if (!name || !parsedModel.success) return state
      const model = parsedModel.data as SwarmModelRef
      const members = state.members.map(m => (m.name === name ? { ...m, model } : m))
      return { ...state, members }
    }

    case SWARM_EVENT_MEMBER_KILLED: {
      const name = typeof data.name === 'string' ? data.name : undefined
      if (!name) return state
      const killedAt = typeof data.killedAt === 'number' ? data.killedAt : Date.now()
      const members = state.members.map(m => (
        m.name === name ? { ...m, killed: true, killedAt, wakeMode: 'working' as const } : m
      ))
      return { ...state, members }
    }

    case SWARM_EVENT_MEMBER_READ: {
      const name = typeof data.name === 'string' ? data.name : undefined
      const seq = typeof data.seq === 'number' && Number.isInteger(data.seq) && data.seq >= 0 ? data.seq : undefined
      if (!name || seq === undefined) return state
      const members = state.members.map(m => (
        m.name === name
          ? { ...m, lastReadSeq: Math.max(m.lastReadSeq ?? 0, seq) }
          : m
      ))
      return { ...state, members }
    }

    case SWARM_EVENT_MEMBER_NUDGED: {
      const name = typeof data.name === 'string' ? data.name : undefined
      const seq = typeof data.seq === 'number' && Number.isInteger(data.seq) && data.seq >= 0 ? data.seq : undefined
      if (!name || seq === undefined) return state
      const members = state.members.map(m => (
        m.name === name
          ? { ...m, lastNudgedSeq: Math.max(m.lastNudgedSeq ?? 0, seq) }
          : m
      ))
      return { ...state, members }
    }

    case SWARM_EVENT_MEMBER_WAIT: {
      const name = typeof data.name === 'string' ? data.name : undefined
      const wakeMode: SwarmWakeMode | undefined =
        data.wakeMode === 'mentions' || data.wakeMode === 'anything' || data.wakeMode === 'working'
          ? data.wakeMode
          : undefined
      const waitSince = typeof data.waitSince === 'number' && Number.isInteger(data.waitSince) && data.waitSince >= 0
        ? data.waitSince
        : undefined
      if (!name || (!wakeMode && waitSince === undefined)) return state
      const members = state.members.map(m => (
        m.name === name
          ? {
              ...m,
              ...(wakeMode ? { wakeMode } : {}),
              ...(waitSince !== undefined ? { waitSince } : {}),
            }
          : m
      ))
      return { ...state, members }
    }

    case SWARM_EVENT_POST: {
      const parsed = boardPostSchema.safeParse(data.post)
      if (!parsed.success) return state
      const post = parsed.data as SwarmBoardPost
      if (state.posts.some(p => p.id === post.id)) return state
      // Append-only: retain full board history in state so `#seq` references and `swarm_read{since}` never lose old posts.
      // Windowing (`maxBoardPosts`) is applied only at the wire/output layer.
      const nextPosts = [...state.posts, post]
      return {
        ...state,
        active: true,
        posts: nextPosts,
        nextPostSeq: Math.max(state.nextPostSeq, post.seq + 1),
      }
    }

    default:
      return state
  }
}

export function createSwarmProjectionDefinition(defaultMaxLiveWorkers = 10, maxBoardPosts = 300) {
  return {
    key: SWARM_PROJECTION_KEY,
    stateVersion: SWARM_PROJECTION_VERSION,
    stateSchema: swarmStateSchema,
    init: () => emptySwarmState(defaultMaxLiveWorkers),
    apply: (state: SwarmStateSnapshot, event: DshSessionEvent) =>
      applySwarmEvent(state, event),
    wire: {
      viewSchema: swarmWireViewSchema,
      view: (state: SwarmStateSnapshot): SwarmProjectionWireView => {
        const windowedPosts = state.posts.length > maxBoardPosts
          ? state.posts.slice(state.posts.length - maxBoardPosts)
          : state.posts
        const head = state.posts.length > 0 ? state.posts[state.posts.length - 1]!.seq : 0
        return {
          active: state.active,
          title: state.title,
          maxLiveWorkers: state.maxLiveWorkers,
          head,
          totalPosts: state.posts.length,
          members: [...state.members],
          posts: windowedPosts.map(p => ({ ...p, mentions: [...p.mentions] })),
        }
      },
    },
  }
}
