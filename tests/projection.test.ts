import { describe, expect, it } from 'vitest'
import {
  applySwarmEvent,
  emptySwarmState,
  SWARM_EVENT_ACTIVATE,
  SWARM_EVENT_MEMBER_ADDED,
  SWARM_EVENT_MEMBER_KILLED,
  SWARM_EVENT_MEMBER_MODEL,
  SWARM_EVENT_POST,
  SWARM_EVENT_TITLE,
} from '../src/host/projection.ts'

describe('swarm durable projection reducer', () => {
  it('folds lifecycle events deterministically and bounds board posts', () => {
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

    // Bounded board posts (limit = 2)
    for (let i = 1; i <= 3; i += 1) {
      state = applySwarmEvent(
        state,
        {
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
        },
        2,
      )
    }
    expect(state.posts.map(p => p.id)).toEqual(['p-2', 'p-3'])
    expect(state.nextPostSeq).toBe(4)

    state = applySwarmEvent(state, {
      seq: 8,
      type: SWARM_EVENT_MEMBER_KILLED,
      data: { name: 'backend', killedAt: 2000 },
    })
    expect(state.members[0]?.killed).toBe(true)
    expect(state.members[0]?.killedAt).toBe(2000)
  })
})
