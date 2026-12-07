import React, { memo, useEffect, useState } from 'react'
import type { SwarmMemberView, SwarmModelOption } from '../shared/types.ts'
import { Avatar, Icon, STATE_LABEL, cx } from './ui.tsx'

export interface MemberRosterProps {
  readonly members: readonly SwarmMemberView[]
  readonly models: readonly SwarmModelOption[]
  readonly filter: string | null
  readonly pending: ReadonlySet<string>
  readonly collapsed: boolean
  readonly onToggleCollapsed: () => void
  readonly onFilter: (name: string | null) => void
  readonly onMention: (name: string) => void
  readonly onModel: (member: SwarmMemberView, model: string) => void
  readonly onResume: (name: string) => void
  readonly onKill: (name: string) => void
  readonly onPruneDone: () => void
  readonly onInterrupt: (name: string) => void
}

const STATE_ORDER: Record<string, number> = { working: 0, waiting: 1, stopped: 2, killed: 3 }

function shortModel(label: string): string {
  const tail = label.split('/').pop() ?? label
  return tail.length > 22 ? `${tail.slice(0, 21)}…` : tail
}

function workspaceLabel(m: SwarmMemberView): string {
  if (m.workspaceMode === 'share') return m.gitBranch ? (m.gitBranch.split('/').pop() ?? 'worktree') : 'worktree'
  if (m.workspaceMode === 'branch') return 'clone'
  return 'shared'
}

interface RowProps {
  readonly member: SwarmMemberView
  readonly models: readonly SwarmModelOption[]
  readonly selected: boolean
  readonly pending: boolean
  readonly onFilter: (name: string | null) => void
  readonly onMention: (name: string) => void
  readonly onModel: (member: SwarmMemberView, model: string) => void
  readonly onResume: (name: string) => void
  readonly onKill: (name: string) => void
  readonly onInterrupt: (name: string) => void
}

const MemberRow = memo(function MemberRow(props: RowProps): React.ReactElement {
  const { member: m, models, selected, pending, onFilter, onMention, onModel, onResume, onKill, onInterrupt } = props
  const [confirmKill, setConfirmKill] = useState(false)
  const killed = m.state === 'killed'
  const failed = !killed && m.phase === 'failed'
  const done = !killed && !failed && m.doneSeq !== undefined && m.state !== 'working'
  const canResume = !killed && m.role === 'worker' && (m.state === 'stopped' || failed)
  const unread = typeof m.unread === 'number' ? m.unread : 0

  useEffect(() => {
    if (!confirmKill) return
    const t = setTimeout(() => { setConfirmKill(false) }, 3000)
    return () => { clearTimeout(t) }
  }, [confirmKill])

  const stop = (e: React.SyntheticEvent): void => { e.stopPropagation() }

  return (
    <div
      className={cx('sw-member', selected && 'is-selected', pending && 'is-pending')}
      data-state={m.state}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      title={selected ? 'Show all messages' : `Show messages from/to @${m.name}`}
      onClick={() => { onFilter(selected ? null : m.name) }}
      onKeyDown={e => {
        if (e.target !== e.currentTarget) return
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFilter(selected ? null : m.name) }
      }}
    >
      <Avatar name={m.name} role={m.role} state={m.state} size={28} />
      <div className="sw-member-meta">
        <div className="sw-member-line">
          <span className="sw-member-name">{m.name}</span>
          {m.role === 'coordinator' && <span className="sw-tag sw-tag-accent">lead</span>}
          {failed && (
            <span className="sw-tag sw-tag-danger" title={m.lastError ?? m.lastStopReason ?? 'Stopped abnormally'}>
              failed
            </span>
          )}
          {done && (
            <span className="sw-tag sw-tag-ok" title={`Reported [done] at #${m.doneSeq}`}>
              done
            </span>
          )}
          <span className="sw-state-text" data-state={m.state}>{STATE_LABEL[m.state]}</span>
        </div>
        <div className="sw-member-sub">
          <span className="sw-meta-item" title={m.modelLabel}><Icon.Cpu size={11} />{shortModel(m.modelLabel)}</span>
          <span className="sw-meta-item" title={m.workspacePath ?? m.workspaceMode}><Icon.Branch size={11} />{workspaceLabel(m)}</span>
        </div>
      </div>

      {unread > 0 && !killed && (
        <span className="sw-unread" title={`${unread} unread on the board`}>{unread > 99 ? '99+' : unread}</span>
      )}

      {!killed && (
        <div className="sw-member-actions" onClick={stop} onKeyDown={stop}>
          <button type="button" className="sw-icon-btn" title={`Mention @${m.name}`} onClick={() => { onMention(m.name) }}>
            <Icon.At />
          </button>
          {models.length > 0 && (
            <label
              className={cx('sw-icon-btn sw-select-btn', m.state === 'working' && 'is-disabled')}
              title={m.state === 'working' ? 'Model can be switched once this member is idle' : 'Hot-switch model (keeps history)'}
            >
              <Icon.Cpu />
              <select
                value={m.modelLabel}
                disabled={pending || m.state === 'working'}
                onChange={e => { onModel(m, e.target.value) }}
                aria-label={`Model for @${m.name}`}
              >
                {!models.some(o => o.display === m.modelLabel) && <option value={m.modelLabel}>{m.modelLabel}</option>}
                {models.map(o => <option key={o.display} value={o.display}>{o.display}</option>)}
              </select>
            </label>
          )}
          {canResume && (
            <button
              type="button"
              className="sw-icon-btn"
              title={failed ? `Resume @${m.name} in place (${m.lastError ?? m.lastStopReason ?? 'failed'})` : `Resume stopped @${m.name} in place`}
              disabled={pending}
              onClick={() => { onResume(m.name) }}
            >
              <Icon.Play />
            </button>
          )}
          {m.state === 'working' && (
            <button type="button" className="sw-icon-btn" title="Stop current turn" disabled={pending} onClick={() => { onInterrupt(m.name) }}>
              <Icon.Stop />
            </button>
          )}
          {m.role === 'worker' && (
            confirmKill ? (
              <button
                type="button"
                className="sw-btn sw-btn-danger sw-btn-xs"
                disabled={pending}
                onClick={() => { setConfirmKill(false); onKill(m.name) }}
              >
                Kill?
              </button>
            ) : (
              <button
                type="button"
                className="sw-icon-btn sw-icon-danger"
                title="Kill worker permanently (removes its isolated workspace)"
                disabled={pending}
                onClick={() => { setConfirmKill(true) }}
              >
                <Icon.Trash />
              </button>
            )
          )}
        </div>
      )}
    </div>
  )
})

export function MemberRoster(props: MemberRosterProps): React.ReactElement {
  const { members, collapsed, onToggleCollapsed, filter, pending } = props
  const [showKilled, setShowKilled] = useState(false)

  const live = members.filter(m => m.state !== 'killed')
  const killed = members.filter(m => m.state === 'killed')
  const doneCount = live.filter(m => m.role === 'worker' && m.doneSeq !== undefined && m.state !== 'working').length
  const sorted = [...live].sort((a, b) => {
    if (a.role !== b.role) return a.role === 'coordinator' ? -1 : 1
    return (STATE_ORDER[a.state] ?? 9) - (STATE_ORDER[b.state] ?? 9) || a.name.localeCompare(b.name)
  })
  const shown = showKilled ? [...sorted, ...killed] : sorted

  return (
    <section className="sw-section" data-collapsed={collapsed ? 'true' : undefined}>
      <button type="button" className="sw-section-head" onClick={onToggleCollapsed} aria-expanded={!collapsed}>
        <Icon.Chevron className="sw-chevron" size={12} />
        <span>Members</span>
        <span className="sw-count">{live.length}</span>
        {collapsed && (
          <span className="sw-avatar-stack">
            {sorted.slice(0, 6).map(m => <Avatar key={m.name} name={m.name} role={m.role} state={m.state} size={18} />)}
          </span>
        )}
      </button>
      {!collapsed && (
        <div className="sw-roster">
          {shown.map(m => (
            <MemberRow
              key={m.name}
              member={m}
              models={props.models}
              selected={filter === m.name}
              pending={pending.has(m.name)}
              onFilter={props.onFilter}
              onMention={props.onMention}
              onModel={props.onModel}
              onResume={props.onResume}
              onKill={props.onKill}
              onInterrupt={props.onInterrupt}
            />
          ))}
          {(killed.length > 0 || doneCount > 0) && (
            <div className="sw-roster-foot">
              {doneCount > 0 && (
                <button
                  type="button"
                  className="sw-link-btn"
                  disabled={pending.has('prune-done')}
                  title="Retire finished [done] workers with clean workspaces to free slots"
                  onClick={props.onPruneDone}
                >
                  Prune {doneCount} done
                </button>
              )}
              {killed.length > 0 && (
                <button type="button" className="sw-link-btn" onClick={() => { setShowKilled(v => !v) }}>
                  {showKilled ? 'Hide' : 'Show'} {killed.length} killed
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
