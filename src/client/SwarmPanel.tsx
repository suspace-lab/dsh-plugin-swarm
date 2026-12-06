import React from 'react'
import type { SwarmProjectionWireView } from '../host/projection.ts'
import { Avatar, Icon } from './ui.tsx'

export interface SwarmPanelProps {
  readonly sessionId: string
  readonly useProjection?: (key: string) => SwarmProjectionWireView | undefined
  readonly onOpenBoard?: (sessionId: string) => void
}

const MAX_CHIPS = 8

/**
 * Compact Session Panel section for DSH >= 0.2.3-alpha:
 * Reads the live `swarm` Session projection and offers one-click jump to the Swarm Board tab.
 */
export function SwarmPanelSection({ sessionId, useProjection, onOpenBoard }: SwarmPanelProps): React.ReactElement | null {
  const swarm = useProjection ? useProjection('swarm') : undefined
  if (!swarm?.active) return null

  const activeMembers = swarm.members.filter(m => !m.killed)
  const workers = activeMembers.filter(m => m.role === 'worker').length
  const latest = swarm.posts[swarm.posts.length - 1]
  const extra = activeMembers.length - MAX_CHIPS

  return (
    <div className="sw-compact">
      <div className="sw-compact-head">
        <span className="sw-compact-title" title={swarm.title}>{swarm.title}</span>
        <span className="sw-compact-count" title="Live workers / limit">{workers}/{swarm.maxLiveWorkers}</span>
      </div>
      {activeMembers.length > 0 && (
        <div className="sw-compact-members">
          {activeMembers.slice(0, MAX_CHIPS).map(m => (
            <span key={m.name} className="sw-compact-member">
              <Avatar name={m.name} role={m.role} size={16} />
              {m.name}
            </span>
          ))}
          {extra > 0 && <span className="sw-compact-member" style={{ paddingLeft: 7 }}>+{extra}</span>}
        </div>
      )}
      {latest && (
        <div className="sw-compact-latest" title={latest.content}>
          <b>{latest.authorRole === 'user' ? 'You' : latest.author}</b>
          <span>{latest.content}</span>
        </div>
      )}
      {onOpenBoard && (
        <button type="button" className="sw-btn sw-btn-sm" onClick={() => { onOpenBoard(sessionId) }}>
          <Icon.Swarm size={12} />
          Open board
          <kbd>⌘⇧M</kbd>
        </button>
      )}
    </div>
  )
}
