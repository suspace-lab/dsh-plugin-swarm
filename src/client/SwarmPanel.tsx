import React from 'react'
import type { SwarmProjectionWireView } from '../host/projection.ts'

export interface SwarmPanelProps {
  readonly sessionId: string
  readonly useProjection?: (key: string) => SwarmProjectionWireView | undefined
  readonly onOpenBoard?: (sessionId: string) => void
}

/**
 * Compact Session Panel section for DSH >= 0.2.3-alpha:
 * Reads the live `swarm` Session projection and offers one-click jump to the Swarm Board tab.
 */
export function SwarmPanelSection({ sessionId, useProjection, onOpenBoard }: SwarmPanelProps): React.ReactElement | null {
  const swarm = useProjection ? useProjection('swarm') : undefined
  if (!swarm?.active) return null

  const activeMembers = swarm.members.filter(m => !m.killed)
  const latest = swarm.posts[swarm.posts.length - 1]

  return (
    <div className="dsh-swarm-compact">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {swarm.title}
        </strong>
        <span className="dsh-swarm-badge">
          {activeMembers.filter(m => m.role === 'worker').length}/{swarm.maxLiveWorkers}
        </span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {activeMembers.map(m => (
          <span key={m.name} className="dsh-swarm-chip" style={{ cursor: 'default' }}>
            @{m.name}
          </span>
        ))}
      </div>
      {latest && (
        <div style={{ fontSize: 11.5, opacity: 0.78, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          @{latest.author}: {latest.content}
        </div>
      )}
      {onOpenBoard && (
        <button
          type="button"
          className="dsh-swarm-btn"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => { onOpenBoard(sessionId) }}
        >
          Open Swarm Board →
        </button>
      )}
    </div>
  )
}
