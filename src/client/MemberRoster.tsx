import React, { memo, useEffect, useState } from 'react'
import type { SwarmMemberState, SwarmMemberView, SwarmModelOption } from '../shared/types.ts'
import { fallbackTranslate, formatEffortLabel, type SwarmLocaleKey, type SwarmTranslate } from './locales.ts'
import { Avatar, Icon, cx, resolveEffortOptions } from './ui.tsx'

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
  readonly onEffort: (member: SwarmMemberView, effort: string) => void
  readonly onResume: (name: string) => void
  readonly onKill: (name: string) => void
  readonly onPruneDone: () => void
  readonly onInterrupt: (name: string) => void
  readonly t?: SwarmTranslate
}

const STATE_ORDER: Record<string, number> = { working: 0, waiting: 1, stopped: 2, killed: 3 }
const STATE_LOCALE_KEY: Record<SwarmMemberState, SwarmLocaleKey> = {
  working: 'state.working',
  waiting: 'state.waiting',
  stopped: 'state.stopped',
  killed: 'state.killed',
}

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
  readonly onEffort: (member: SwarmMemberView, effort: string) => void
  readonly onResume: (name: string) => void
  readonly onKill: (name: string) => void
  readonly onInterrupt: (name: string) => void
  readonly t: SwarmTranslate
}

const MemberRow = memo(function MemberRow(props: RowProps): React.ReactElement {
  const { member: m, models, selected, pending, onFilter, onMention, onModel, onEffort, onResume, onKill, onInterrupt, t } = props
  const [confirmKill, setConfirmKill] = useState(false)
  const killed = m.state === 'killed'
  const failed = !killed && m.phase === 'failed'
  const done = !killed && !failed && m.doneSeq !== undefined && m.state !== 'working'
  const canResume = !killed && m.role === 'worker' && (m.state === 'stopped' || failed)
  const unread = typeof m.unread === 'number' ? m.unread : 0
  const effort = m.reasoningEffort ?? m.model?.reasoningEffort
  const effortOptions = resolveEffortOptions(m.modelLabel, models)

  useEffect(() => {
    if (!confirmKill) return
    const tmr = setTimeout(() => { setConfirmKill(false) }, 3000)
    return () => { clearTimeout(tmr) }
  }, [confirmKill])

  return (
    <div
      role="listitem"
      className={cx('sw-member', selected && 'is-selected', pending && 'is-pending')}
      data-state={m.state}
    >
      <button
        type="button"
        className="sw-member-select"
        aria-pressed={selected}
        title={selected ? t('roster.filterAll') : t('roster.filterMember', { name: m.name })}
        onClick={() => { onFilter(selected ? null : m.name) }}
      >
        <Avatar name={m.name} role={m.role} state={m.state} size={28} />
        <div className="sw-member-meta">
          <div className="sw-member-line">
            <span className="sw-member-name">{m.name}</span>
            {m.role === 'coordinator' && <span className="sw-tag sw-tag-accent">{t('roster.lead')}</span>}
            {m.isolated && (
              <span className="sw-tag" title={t('roster.isolatedTitle')}>
                {t('roster.isolated')}
              </span>
            )}
            {m.readOnly && (
              <span className="sw-tag" title={t('roster.readOnlyTitle')}>
                {t('roster.readOnly')}
              </span>
            )}
            {failed && (
              <span className="sw-tag sw-tag-danger" title={m.lastError ?? m.lastStopReason ?? t('roster.failed')}>
                {t('roster.failed')}
              </span>
            )}
            {done && (
              <span className="sw-tag sw-tag-ok" title={t('roster.doneTitle', { seq: m.doneSeq! })}>
                {t('roster.done')}
              </span>
            )}
            <span className="sw-state-text" data-state={m.state}>{t(STATE_LOCALE_KEY[m.state])}</span>
          </div>
          <div className="sw-member-sub">
            <span className="sw-meta-item" title={m.modelLabel}><Icon.Cpu size={11} />{shortModel(m.modelLabel)}</span>
            {effort && (
              <span className="sw-meta-item" title={t('roster.effortTitle', { effort: formatEffortLabel(effort, t) })}>
                <Icon.Bolt size={11} />{formatEffortLabel(effort, t)}
              </span>
            )}
            <span className="sw-meta-item" title={m.workspacePath ?? m.workspaceMode}><Icon.Branch size={11} />{workspaceLabel(m)}</span>
          </div>
        </div>
      </button>

      {unread > 0 && !killed && (
        <span className="sw-unread" title={t('roster.unreadTitle', { count: unread })}>{unread > 99 ? '99+' : unread}</span>
      )}

      {!killed && (
        <div className="sw-member-actions">
          <button
            type="button"
            className="sw-icon-btn"
            title={t('roster.mention', { name: m.name })}
            aria-label={t('roster.mention', { name: m.name })}
            onClick={() => { onMention(m.name) }}
          >
            <Icon.At />
          </button>
          {models.length > 0 && (
            <label
              className={cx('sw-icon-btn sw-select-btn', m.state === 'working' && 'is-disabled')}
              title={m.state === 'working' ? t('roster.modelWorking') : t('roster.modelSwitch')}
            >
              <Icon.Cpu />
              <select
                value={m.modelLabel}
                disabled={pending || m.state === 'working'}
                onChange={e => { onModel(m, e.target.value) }}
                aria-label={t('roster.modelFor', { name: m.name })}
              >
                {!models.some(o => o.display === m.modelLabel) && <option value={m.modelLabel}>{m.modelLabel}</option>}
                {models.map(o => <option key={o.display} value={o.display}>{o.display}</option>)}
              </select>
            </label>
          )}
          {effortOptions.length > 0 && (
            <label
              className={cx('sw-icon-btn sw-select-btn', m.state === 'working' && 'is-disabled')}
              title={m.state === 'working' ? t('roster.effortWorking') : t('roster.effortSwitch')}
            >
              <Icon.Bolt />
              <select
                value={effort ?? 'default'}
                disabled={pending || m.state === 'working'}
                onChange={e => { onEffort(m, e.target.value) }}
                aria-label={t('roster.effortFor', { name: m.name })}
              >
                <option value="default">{t('effort.default')}</option>
                {effort && !effortOptions.includes(effort) && <option value={effort}>{formatEffortLabel(effort, t)}</option>}
                {effortOptions.map(level => (
                  <option key={level} value={level}>{formatEffortLabel(level, t)}</option>
                ))}
              </select>
            </label>
          )}
          {canResume && (
            <button
              type="button"
              className="sw-icon-btn"
              title={failed
                ? t('roster.resumeFailed', { name: m.name, detail: m.lastError ?? m.lastStopReason ?? t('roster.failed') })
                : t('roster.resumeStopped', { name: m.name })}
              aria-label={t('roster.resumeStopped', { name: m.name })}
              disabled={pending}
              onClick={() => { onResume(m.name) }}
            >
              <Icon.Play />
            </button>
          )}
          {m.state === 'working' && (
            <button
              type="button"
              className="sw-icon-btn"
              title={t('roster.stopTurn')}
              aria-label={t('roster.stopTurn')}
              disabled={pending}
              onClick={() => { onInterrupt(m.name) }}
            >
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
                {t('roster.killConfirm')}
              </button>
            ) : (
              <button
                type="button"
                className="sw-icon-btn sw-icon-danger"
                title={t('roster.killTitle')}
                aria-label={t('roster.killTitle')}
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
  const { members, collapsed, onToggleCollapsed, filter, pending, t = fallbackTranslate } = props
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
        <span>{t('roster.members')}</span>
        <span className="sw-count">{live.length}</span>
        {collapsed && (
          <span className="sw-avatar-stack">
            {sorted.slice(0, 6).map(m => <Avatar key={m.name} name={m.name} role={m.role} state={m.state} size={18} />)}
          </span>
        )}
      </button>
      {!collapsed && (
        <div className="sw-roster" role="list" aria-label={t('roster.members')}>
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
              onEffort={props.onEffort}
              onResume={props.onResume}
              onKill={props.onKill}
              onInterrupt={props.onInterrupt}
              t={t}
            />
          ))}
          {(killed.length > 0 || doneCount > 0) && (
            <div className="sw-roster-foot">
              {doneCount > 0 && (
                <button
                  type="button"
                  className="sw-link-btn"
                  disabled={pending.has('prune-done')}
                  title={t('roster.pruneDoneTitle')}
                  onClick={props.onPruneDone}
                >
                  {t('roster.pruneDone', { count: doneCount })}
                </button>
              )}
              {killed.length > 0 && (
                <button type="button" className="sw-link-btn" onClick={() => { setShowKilled(v => !v) }}>
                  {showKilled ? t('roster.hideKilled', { count: killed.length }) : t('roster.showKilled', { count: killed.length })}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
