import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { SwarmBoardPost, SwarmMemberView, SwarmView } from '../shared/types.ts'
import { postSwarmAction } from './api.ts'
import { AddWorkerSheet, type AddWorkerRequest } from './AddWorkerSheet.tsx'
import { BoardFeed } from './BoardFeed.tsx'
import { Composer, type ComposerHandle } from './Composer.tsx'
import { fallbackTranslate, type SwarmTranslate } from './locales.ts'
import { MemberRoster } from './MemberRoster.tsx'
import { Avatar, Icon, cx } from './ui.tsx'
import { useSwarmState } from './useSwarmState.ts'

export interface RefreshShortcutHint {
  readonly aria?: string
  readonly keys?: readonly string[] | string
}

export interface SwarmBoardTabProps {
  readonly sessionId: string
  /**
   * Where the board is mounted. `view` = the `conversation.view` tab next to Chat/Trajectory:
   * the board opts into the host composer overlay so the shell stops scrolling and hands the
   * board a bounded height (the same contract the built-in Trajectory view uses).
   */
  readonly variant?: 'view' | 'pane'
  /** Whether this mounted surface is currently visible (from `useTabInfo`/`usePanelInfo`). */
  readonly visible?: boolean
  /** Optional platform refresh shortcut hint from `useTabInfo().tab.refreshShortcut`. */
  readonly refreshShortcut?: RefreshShortcutHint
  /** Optional tab command binder from `useTabInfo().tab.actions.bindCommands`. */
  readonly bindCommands?: (handlers: { readonly refresh?: () => void }) => (() => void) | void
  /** Localized translator bound to `swarm` namespace. */
  readonly t?: SwarmTranslate
}

const UI_PREFS_KEY = 'dsh-swarm-ui-prefs'

interface UiPrefs {
  readonly rosterCollapsed: boolean
  readonly showEvents: boolean
}

function readPrefs(): UiPrefs {
  try {
    const raw = globalThis.localStorage?.getItem(UI_PREFS_KEY)
    if (raw) return { rosterCollapsed: false, showEvents: true, ...(JSON.parse(raw) as Partial<UiPrefs>) }
  } catch { /* ignore */ }
  return { rosterCollapsed: false, showEvents: true }
}

function writePrefs(p: UiPrefs): void {
  try { globalThis.localStorage?.setItem(UI_PREFS_KEY, JSON.stringify(p)) } catch { /* ignore */ }
}

function formatShortcutKeys(keys: RefreshShortcutHint['keys']): string | undefined {
  if (!keys) return undefined
  if (typeof keys === 'string') return keys
  return keys.length > 0 ? keys.join('') : undefined
}

function StatusSummary({ members, t }: { readonly members: readonly SwarmMemberView[]; readonly t: SwarmTranslate }): React.ReactElement {
  const counts = { working: 0, waiting: 0, stopped: 0, failed: 0 }
  for (const m of members) {
    if (m.phase === 'failed') counts.failed += 1
    else if (m.state === 'working') counts.working += 1
    else if (m.state === 'waiting') counts.waiting += 1
    else if (m.state === 'stopped') counts.stopped += 1
  }
  return (
    <span className="sw-summary">
      {counts.working > 0 && <span className="sw-summary-item" data-state="working"><i />{t('summary.working', { count: counts.working })}</span>}
      {counts.waiting > 0 && <span className="sw-summary-item" data-state="waiting"><i />{t('summary.idle', { count: counts.waiting })}</span>}
      {counts.stopped > 0 && <span className="sw-summary-item" data-state="stopped"><i />{t('summary.stopped', { count: counts.stopped })}</span>}
      {counts.failed > 0 && <span className="sw-summary-item" data-state="failed"><i />{t('summary.failed', { count: counts.failed })}</span>}
      {counts.working + counts.waiting + counts.stopped + counts.failed === 0 && <span className="sw-muted">{t('summary.empty')}</span>}
    </span>
  )
}

function CapacityMeter({ used, max, t }: { readonly used: number; readonly max: number; readonly t: SwarmTranslate }): React.ReactElement {
  const pct = max > 0 ? Math.min(1, used / max) : 0
  const r = 7
  const c = 2 * Math.PI * r
  return (
    <span className="sw-capacity" title={t('capacity.title', { used, max })} data-full={pct >= 1 ? 'true' : undefined}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <circle cx="9" cy="9" r={r} className="sw-capacity-track" />
        <circle
          cx="9"
          cy="9"
          r={r}
          className="sw-capacity-fill"
          strokeDasharray={`${c * pct} ${c}`}
          transform="rotate(-90 9 9)"
        />
      </svg>
      {used}/{max}
    </span>
  )
}

function EditableTitle({
  title,
  onRename,
  t,
}: {
  readonly title: string
  readonly onRename: (t: string) => void
  readonly t: SwarmTranslate
}): React.ReactElement {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(title)
  useEffect(() => { if (!editing) setValue(title) }, [title, editing])

  if (!editing) {
    return (
      <div className="sw-title-wrap">
        <h3
          className="sw-title"
          tabIndex={0}
          title={t('title.renameHint', { title })}
          onDoubleClick={() => { setEditing(true) }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === 'F2') {
              e.preventDefault()
              setEditing(true)
            }
          }}
        >
          {title}
        </h3>
        <button
          type="button"
          className="sw-icon-btn sw-title-edit"
          title={t('title.renameLabel')}
          aria-label={t('title.renameLabel')}
          onClick={() => { setEditing(true) }}
        >
          <Icon.Edit size={11} />
        </button>
      </div>
    )
  }
  const commit = (): void => {
    setEditing(false)
    const next = value.trim()
    if (next && next !== title) onRename(next)
  }
  return (
    <input
      className="sw-title-input"
      aria-label={t('title.inputLabel')}
      autoFocus
      value={value}
      onChange={e => { setValue(e.target.value) }}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); commit() }
        if (e.key === 'Escape') { e.preventDefault(); setEditing(false) }
      }}
    />
  )
}

export function SwarmBoardTab({
  sessionId,
  variant = 'pane',
  visible = true,
  refreshShortcut,
  bindCommands,
  t = fallbackTranslate,
}: SwarmBoardTabProps): React.ReactElement {
  const {
    view,
    error,
    refreshing,
    loadingEarlier,
    refresh,
    ensureModels,
    applyView,
    loadEarlier,
    loadToSeq,
    setError,
  } = useSwarmState(sessionId, { enabled: visible })

  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set())
  const [showAdd, setShowAdd] = useState(false)
  const [filterMember, setFilterMember] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [highlightSeq, setHighlightSeq] = useState<number | null>(null)
  const [prefs, setPrefs] = useState<UiPrefs>(readPrefs)
  const deferredSearch = useDeferredValue(search.trim())
  const composerRef = useRef<ComposerHandle | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
  }, [])

  // Bind host right-sidebar refresh command (`page.refresh`) when available.
  useEffect(() => {
    if (!bindCommands) return undefined
    return bindCommands({ refresh: () => { void refresh(false) } })
  }, [bindCommands, refresh])

  // Load model catalog on demand when opening the Add Worker sheet.
  useEffect(() => {
    if (showAdd) void ensureModels()
  }, [showAdd, ensureModels])

  const updatePrefs = useCallback((patch: Partial<UiPrefs>) => {
    setPrefs(prev => {
      const next = { ...prev, ...patch }
      writePrefs(next)
      return next
    })
  }, [])

  /** Run a host action, tracking pending state per key; returns success. */
  const runAction = useCallback(async (key: string, fn: () => Promise<SwarmView>): Promise<boolean> => {
    setPending(prev => new Set(prev).add(key))
    setError(null)
    try {
      applyView(await fn())
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return false
    } finally {
      setPending(prev => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    }
  }, [applyView, setError])

  const members = view?.members ?? []
  const activeMembers = useMemo(() => members.filter(m => m.state !== 'killed'), [members])
  const models = view?.availableModels ?? []

  const visiblePosts = useMemo((): readonly SwarmBoardPost[] => {
    let posts = view?.posts ?? []
    if (!prefs.showEvents) posts = posts.filter(p => p.kind === 'message' || p.kind === 'brief')
    if (filterMember) posts = posts.filter(p => p.author === filterMember || p.mentions.includes(filterMember))
    if (deferredSearch) {
      const q = deferredSearch.toLowerCase()
      posts = posts.filter(p => p.content.toLowerCase().includes(q) || p.author.toLowerCase().includes(q))
    }
    return posts
  }, [view?.posts, filterMember, deferredSearch, prefs.showEvents])

  // Global shortcuts inside the board: "/" focuses search, Esc clears filters (stable listener via ref).
  const rootRef = useRef<HTMLDivElement | null>(null)
  const keyStateRef = useRef({ search, filterMember, showAdd })
  keyStateRef.current = { search, filterMember, showAdd }

  const rootProps = {
    className: 'sw-root',
    ref: rootRef,
    'data-sw-variant': variant,
    // Host contract (ui-conversation ConversationRoot.module.css): a View carrying this marker owns
    // its scrollers. The shell's scroll body stops scrolling, the view area gets a bounded height,
    // width-resize strips are removed and the host composer floats over the view's bottom band.
    ...(variant === 'view' ? { 'data-conversation-composer-overlay': '' } : {}),
  }

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current?.focus() }
      if (e.key === 'Escape' && !keyStateRef.current.showAdd) {
        if (target === searchRef.current && keyStateRef.current.search) { setSearch(''); return }
        if (keyStateRef.current.filterMember) setFilterMember(null)
      }
    }
    el.addEventListener('keydown', onKey)
    return () => { el.removeEventListener('keydown', onKey) }
  }, [])

  const handleMention = useCallback((name: string) => { composerRef.current?.insertMention(name) }, [])
  const handleFilter = useCallback((name: string | null) => { setFilterMember(name) }, [])
  const handleSeqClick = useCallback((seq: number) => {
    const inVisible = visiblePosts.some(p => p.seq === seq)
    if (!inVisible) {
      if (filterMember) setFilterMember(null)
      if (search) setSearch('')
      if (!prefs.showEvents) updatePrefs({ showEvents: true })
    }
    void loadToSeq(seq).then(() => {
      setHighlightSeq(seq)
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
      flashTimerRef.current = setTimeout(() => { setHighlightSeq(null) }, 1800)
    })
  }, [visiblePosts, filterMember, search, prefs.showEvents, updatePrefs, loadToSeq])
  const handleResume = useCallback((name: string) => {
    void runAction(name, () => postSwarmAction({ sessionId, action: 'resume', name }))
  }, [runAction, sessionId])
  const handleKill = useCallback((name: string) => {
    void runAction(name, () => postSwarmAction({ sessionId, action: 'kill', name, force: true }))
  }, [runAction, sessionId])
  const handlePruneDone = useCallback(() => {
    void runAction('prune-done', () => postSwarmAction({ sessionId, action: 'kill', filter: 'done' }))
  }, [runAction, sessionId])
  const handleInterrupt = useCallback((name: string) => {
    void runAction(name, () => postSwarmAction({ sessionId, action: 'interrupt', name }))
  }, [runAction, sessionId])
  const handleModel = useCallback((member: SwarmMemberView, model: string) => {
    if (!model || model === member.modelLabel) return
    void runAction(member.name, () => postSwarmAction({
      sessionId,
      action: 'model',
      name: member.name,
      model,
      reason: 'Switched from Swarm Board UI',
    }))
  }, [runAction, sessionId])
  const handleEffort = useCallback((member: SwarmMemberView, effort: string) => {
    const current = member.reasoningEffort ?? member.model?.reasoningEffort ?? 'default'
    if (!effort || effort === current) return
    void runAction(member.name, () => postSwarmAction({
      sessionId,
      action: 'model',
      name: member.name,
      reasoningEffort: effort,
      reason: 'Switched thinking effort from Swarm Board UI',
    }))
  }, [runAction, sessionId])
  const handleSend = useCallback(
    (content: string) => runAction('post', () => postSwarmAction({ sessionId, action: 'post', content })),
    [runAction, sessionId],
  )
  const handleAdd = useCallback(
    (req: AddWorkerRequest) => runAction('add', () => postSwarmAction({ sessionId, action: 'add', ...req })),
    [runAction, sessionId],
  )
  const handleRename = useCallback((title: string) => {
    void runAction('title', () => postSwarmAction({ sessionId, action: 'title', title }))
  }, [runAction, sessionId])

  const composerMembers = useMemo(
    () => activeMembers.map(m => ({ name: m.name, role: m.role })),
    [activeMembers],
  )

  const refreshKeysLabel = formatShortcutKeys(refreshShortcut?.keys)
  const refreshTitle = refreshKeysLabel
    ? t('board.refreshWithKey', { keys: refreshKeysLabel })
    : t('board.refresh')

  /* ---------------------------------- states ---------------------------------- */

  if (!view) {
    return (
      <div {...rootProps}>
        <div className="sw-skeleton" role="status" aria-busy="true" aria-label={t('board.loading')}>
          <div className="sw-skel sw-skel-title" />
          <div className="sw-skel sw-skel-row" />
          <div className="sw-skel sw-skel-row" />
          <div className="sw-skel sw-skel-block" />
          {error && (
            <div className="sw-banner sw-banner-error" role="alert">
              <Icon.Alert />
              <span className="sw-banner-text">{error}</span>
              <button type="button" className="sw-btn sw-btn-xs" onClick={() => { void refresh(false) }}>
                {t('board.retry')}
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (!view.active) {
    return (
      <div {...rootProps}>
        <div className="sw-hero">
          <span className="sw-hero-icon"><Icon.Swarm size={26} /></span>
          <h3 className="sw-hero-title">{t('board.heroTitle')}</h3>
          <p className="sw-hero-text">{t('board.heroDesc')}</p>
          <button
            type="button"
            className="sw-btn sw-btn-primary sw-btn-lg"
            disabled={pending.has('enable')}
            onClick={() => { void runAction('enable', () => postSwarmAction({ sessionId, action: 'enable' })) }}
          >
            {pending.has('enable') ? t('board.starting') : t('board.start')}
          </button>
          <span className="sw-muted sw-small">{t('board.heroHint')}</span>
          {error && (
            <div className="sw-banner sw-banner-error" role="alert">
              <Icon.Alert />
              <span className="sw-banner-text">{error}</span>
              <button type="button" className="sw-btn sw-btn-xs" onClick={() => { void refresh(false) }}>
                {t('board.retry')}
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  const remainingSlots = Math.max(0, view.maxLiveWorkers - view.liveWorkers)
  const filterKey = `${filterMember ?? ''}|${deferredSearch}|${prefs.showEvents ? 1 : 0}`
  const filtering = !!filterMember || !!deferredSearch

  return (
    <div {...rootProps}>
      {/* Header */}
      <header className="sw-header">
        <span className="sw-header-icon"><Icon.Swarm size={16} /></span>
        <div className="sw-header-main">
          <EditableTitle title={view.title} onRename={handleRename} t={t} />
          <StatusSummary members={activeMembers} t={t} />
        </div>
        <CapacityMeter used={view.liveWorkers} max={view.maxLiveWorkers} t={t} />
        <button
          type="button"
          className={cx('sw-icon-btn', refreshing && 'is-spinning')}
          title={refreshTitle}
          aria-label={t('board.refresh')}
          aria-keyshortcuts={refreshShortcut?.aria}
          onClick={() => { void refresh(models.length === 0) }}
        >
          <Icon.Refresh />
        </button>
        <button
          type="button"
          className="sw-icon-btn sw-add-btn"
          disabled={remainingSlots === 0 && !showAdd}
          title={showAdd ? t('board.close') : remainingSlots === 0 ? t('board.addWorkerFull') : t('board.addWorker')}
          aria-label={t('board.addWorker')}
          onClick={() => { setShowAdd(v => !v) }}
          aria-expanded={showAdd}
        >
          <Icon.Plus size={14} />
        </button>
      </header>

      {error && (
        <div className="sw-banner sw-banner-error" role="alert">
          <Icon.Alert />
          <span className="sw-banner-text">{error}</span>
          <button type="button" className="sw-btn sw-btn-xs" onClick={() => { void refresh(false) }}>
            {t('board.retry')}
          </button>
          <button type="button" className="sw-icon-btn" aria-label={t('board.dismiss')} onClick={() => { setError(null) }}>
            <Icon.X size={12} />
          </button>
        </div>
      )}
      {view.durable === false && (
        <div className="sw-banner sw-banner-warn" role="status">
          <Icon.Alert />
          <span className="sw-banner-text">{t('board.storageWarning')}</span>
        </div>
      )}
      {view.stallWarning && (
        <div className="sw-banner sw-banner-warn" role="status">
          <Icon.Alert />
          <span className="sw-banner-text">{view.stallWarning}</span>
          <button type="button" className="sw-btn sw-btn-xs" onClick={() => { handleMention('coordinator') }}>
            {t('board.nudgeLead')}
          </button>
        </div>
      )}

      {showAdd && (
        <div
          className="sw-overlay"
          onMouseDown={e => { if (e.target === e.currentTarget) setShowAdd(false) }}
        >
          <AddWorkerSheet
            models={models}
            defaultModelDisplay={members.find(m => m.role === 'coordinator')?.modelLabel}
            forkable={members.map(m => m.name)}
            remainingSlots={remainingSlots}
            busy={pending.has('add')}
            onSubmit={handleAdd}
            onClose={() => { setShowAdd(false) }}
            t={t}
          />
        </div>
      )}

      <MemberRoster
        members={members}
        models={models}
        filter={filterMember}
        pending={pending}
        collapsed={prefs.rosterCollapsed}
        onToggleCollapsed={() => { updatePrefs({ rosterCollapsed: !prefs.rosterCollapsed }) }}
        onFilter={handleFilter}
        onMention={handleMention}
        onModel={handleModel}
        onEffort={handleEffort}
        onResume={handleResume}
        onKill={handleKill}
        onPruneDone={handlePruneDone}
        onInterrupt={handleInterrupt}
        t={t}
      />

      {/* Board toolbar */}
      <div className="sw-toolbar">
        <label className="sw-search">
          <Icon.Search size={13} />
          <input
            ref={searchRef}
            placeholder={t('board.search')}
            aria-label={t('board.search')}
            value={search}
            onChange={e => { setSearch(e.target.value) }}
            spellCheck={false}
          />
          {search ? (
            <button type="button" className="sw-search-clear" aria-label={t('board.clearSearch')} onClick={() => { setSearch('') }}>
              <Icon.X size={11} />
            </button>
          ) : <kbd className="sw-search-kbd">/</kbd>}
        </label>
        {filterMember && (
          <button type="button" className="sw-filter-chip" onClick={() => { setFilterMember(null) }} title={t('board.clearFilter')}>
            <Avatar name={filterMember} size={14} />
            {filterMember}
            <Icon.X size={10} />
          </button>
        )}
        <button
          type="button"
          className="sw-toggle"
          aria-pressed={prefs.showEvents}
          data-active={prefs.showEvents ? 'true' : undefined}
          title={prefs.showEvents ? t('board.hideEvents') : t('board.showEvents')}
          onClick={() => { updatePrefs({ showEvents: !prefs.showEvents }) }}
        >
          <Icon.Filter size={12} />
          {t('board.events')}
        </button>
        <span className="sw-feed-count" title={t('board.feedCountTitle')}>
          {filtering ? `${visiblePosts.length}/` : ''}{view.totalPosts ?? view.posts.length}
        </span>
      </div>

      <BoardFeed
        posts={visiblePosts}
        hasEarlier={(view.postsOffset ?? 0) > 0 && !filtering}
        loadingEarlier={loadingEarlier}
        onLoadEarlier={() => { void loadEarlier() }}
        query={deferredSearch}
        filterKey={filterKey}
        onMentionClick={handleFilter}
        onSeqClick={handleSeqClick}
        highlightSeq={highlightSeq}
        unreadAfterSeq={(filterMember
          ? members.find(m => m.name === filterMember)?.lastReadSeq
          : members.find(m => m.role === 'coordinator')?.lastReadSeq)}
        emptyHint={filtering
          ? <>{t('board.emptyFiltered')} <button type="button" className="sw-link-btn" onClick={() => { setFilterMember(null); setSearch('') }}>{t('board.clearFilters')}</button></>
          : <>{t('board.emptyQuiet')}</>}
        t={t}
      />

      <Composer ref={composerRef} sessionId={sessionId} members={composerMembers} onSend={handleSend} t={t} />
    </div>
  )
}
