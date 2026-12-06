import { describe, expect, it } from 'vitest'
import {
  applySwarmEvent,
  createSwarmProjectionDefinition,
  emptySwarmState,
  SWARM_EVENT_ACTIVATE,
  SWARM_EVENT_MEMBER_ADDED,
  SWARM_EVENT_MEMBER_KILLED,
  SWARM_EVENT_MEMBER_MODEL,
  SWARM_EVENT_MEMBER_NUDGED,
  SWARM_EVENT_MEMBER_READ,
  SWARM_EVENT_MEMBER_WAIT,
  SWARM_EVENT_POST,
  SWARM_EVENT_TITLE,
} from '../src/host/projection.ts'

describe('swarm durable projection reducer', () => {
  it('folds lifecycle and cursor events deterministically, keeps full append-only posts, and windows only wire view', () => {
    let state = emptySwarmState(10)
    state = applySwarmEvent(state, {
      seq: 1,
      type: SWARM_EVENT_ACTIVATE,
      data: { title: 'Refactor Auth', maxLiveWorkers: 8 },
    })
    expect(state.active).toBe(true)
    expect(state.title).toBe('Refactor Auth')
    expect(state.maxLiveWorkers).toBe(8)

    state = applySwarmEvent(state, {
      seq: 2,
      type: SWARM_EVENT_TITLE,
      data: { title: 'Auth v2 Migration' },
    })
    expect(state.title).toBe('Auth v2 Migration')

    state = applySwarmEvent(state, {
      seq: 3,
      type: SWARM_EVENT_MEMBER_ADDED,
      data: {
        member: {
          name: 'backend',
          sessionId: 'sess-backend',
          role: 'worker',
          spawnedBy: 'coordinator',
          backend: 'spawn',
          workspaceMode: 'share',
          workspacePath: '/tmp/wt-backend',
          gitBranch: 'swarm/abc/backend',
          killed: false,
          createdAt: 1000,
        },
      },
    })
    expect(state.members).toHaveLength(1)
    expect(state.members[0]?.name).toBe('backend')

    state = applySwarmEvent(state, {
      seq: 4,
      type: SWARM_EVENT_MEMBER_MODEL,
      data: { name: 'backend', model: { provider: 'deepseek', model: 'deepseek-reasoner' } },
    })
    expect(state.members[0]?.model).toEqual({ provider: 'deepseek', model: 'deepseek-reasoner' })

    // Full append-only board history in projection state; wire.view windows to limit = 2
    for (let i = 1; i <= 3; i += 1) {
      state = applySwarmEvent(state, {
        seq: 4 + i,
        type: SWARM_EVENT_POST,
        data: {
          post: {
            id: `p-${i}`,
            seq: i,
            author: 'coordinator',
            authorRole: 'coordinator',
            content: `msg ${i}`,
            mentions: ['backend'],
            kind: 'message',
            timestamp: 1000 + i,
          },
        },
      })
    }
    expect(state.posts.map(p => p.id)).toEqual(['p-1', 'p-2', 'p-3'])
    expect(state.nextPostSeq).toBe(4)

    const def = createSwarmProjectionDefinition(10, 2)
    const wireView = def.wire.view(state)
    expect(wireView.head).toBe(3)
    expect(wireView.totalPosts).toBe(3)
    expect(wireView.posts.map(p => p.id)).toEqual(['p-2', 'p-3'])

    // Idempotent read/nudge/wait cursor updates
    state = applySwarmEvent(state, {
      seq: 8,
      type: SWARM_EVENT_MEMBER_READ,
      data: { name: 'backend', seq: 2 },
    })
    state = applySwarmEvent(state, {
      seq: 9,
      type: SWARM_EVENT_MEMBER_READ,
      data: { name: 'backend', seq: 1 }, // lower seq must not regress cursor
    })
    expect(state.members[0]?.lastReadSeq).toBe(2)

    state = applySwarmEvent(state, {
      seq: 10,
      type: SWARM_EVENT_MEMBER_NUDGED,
      data: { name: 'backend', seq: 3 },
    })
    expect(state.members[0]?.lastNudgedSeq).toBe(3)

    state = applySwarmEvent(state, {
      seq: 11,
      type: SWARM_EVENT_MEMBER_WAIT,
      data: { name: 'backend', wakeMode: 'mentions', waitSince: 3 },
    })
    expect(state.members[0]?.wakeMode).toBe('mentions')
    expect(state.members[0]?.waitSince).toBe(3)

    state = applySwarmEvent(state, {
      seq: 12,
      type: SWARM_EVENT_MEMBER_KILLED,
      data: { name: 'backend', killedAt: 2000 },
    })
    expect(state.members[0]?.killed).toBe(true)
    expect(state.members[0]?.killedAt).toBe(2000)
    expect(state.members[0]?.wakeMode).toBe('working')
  })
})
