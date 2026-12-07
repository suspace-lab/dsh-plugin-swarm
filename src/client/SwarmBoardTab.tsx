import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { SwarmBoardPost, SwarmMemberView, SwarmView } from '../shared/types.ts'
import { postSwarmAction } from './api.ts'
import { AddWorkerSheet, type AddWorkerRequest } from './AddWorkerSheet.tsx'
import { BoardFeed } from './BoardFeed.tsx'
import { Composer, type ComposerHandle } from './Composer.tsx'
import { MemberRoster } from './MemberRoster.tsx'
import { Avatar, Icon, cx } from './ui.tsx'
import { useNow, useSwarmState } from './useSwarmState.ts'

export interface SwarmBoardTabProps {
  readonly sessionId: string
  /**
   * Where the board is mounted. `view` = the `conversation.view` tab next to Chat/Trajectory:
   * the board opts into the host composer overlay so the shell stops scrolling and hands the
   * board a bounded height (the same contract the built-in Trajectory view uses).
   */
  readonly variant?: 'view' | 'pane'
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

function StatusSummary({ members }: { readonly members: readonly SwarmMemberView[] }): React.ReactElement {
  const counts = { working: 0, waiting: 0, stopped: 0, failed: 0 }
  for (const m of members) {
    if (m.phase === 'failed') counts.failed += 1
    else if (m.state === 'working') counts.working += 1
    else if (m.state === 'waiting') counts.waiting += 1
    else if (m.state === 'stopped') counts.stopped += 1
  }
  return (
    <span className="sw-summary">
      {counts.working > 0 && <span className="sw-summary-item" data-state="working"><i />{counts.working} working</span>}
      {counts.waiting > 0 && <span className="sw-summary-item" data-state="waiting"><i />{counts.waiting} idle</span>}
      {counts.stopped > 0 && <span className="sw-summary-item" data-state="stopped"><i />{counts.stopped} stopped</span>}
      {counts.failed > 0 && <span className="sw-summary-item" data-state="failed"><i />{counts.failed} failed</span>}
      {counts.working + counts.waiting + counts.stopped + counts.failed === 0 && <span className="sw-muted">No members yet</span>}
    </span>
  )
}

function CapacityMeter({ used, max }: { readonly used: number; readonly max: number }): React.ReactElement {
  const pct = max > 0 ? Math.min(1, used / max) : 0
  const r = 7
  const c = 2 * Math.PI * r
  return (
    <span className="sw-capacity" title={`${used} of ${max} worker slots in use`} data-full={pct >= 1 ? 'true' : undefined}>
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

function EditableTitle({ title, onRename }: { readonly title: string; readonly onRename: (t: string) => void }): React.ReactElement {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(title)
  useEffect(() => { if (!editing) setValue(title) }, [title, editing])

  if (!editing) {
    return (
      <h3 className="sw-title" title={`${title} — double-click to rename`} onDoubleClick={() => { setEditing(true) }}>
        {title}
      </h3>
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

export function SwarmBoardTab({ sessionId, variant = 'pane' }: SwarmBoardTabProps): React.ReactElement {
  const { view, error, refreshing, loadingEarlier, refresh, applyView, loadEarlier, loadToSeq, setError } = useSwarmState(sessionId)
  const now = useNow()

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

  // Global shortcuts inside the board: "/" focuses search, Esc clears filters.
  const rootRef = useRef<HTMLDivElement | null>(null)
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
      if (e.key === 'Escape' && !showAdd) {
        if (target === searchRef.current && search) { setSearch(''); return }
        if (filterMember) setFilterMember(null)
      }
    }
    el.addEventListener('keydown', onKey)
    return () => { el.removeEventListener('keydown', onKey) }
  }, [search, filterMember, showAdd])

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

  /* ---------------------------------- states ---------------------------------- */

  if (!view) {
    return (
      <div {...rootProps}>
        <div className="sw-skeleton">
          <div className="sw-skel sw-skel-title" />
          <div className="sw-skel sw-skel-row" />
          <div className="sw-skel sw-skel-row" />
          <div className="sw-skel sw-skel-block" />
          {error && <div className="sw-banner sw-banner-error"><Icon.Alert />{error}</div>}
        </div>
      </div>
    )
  }

  if (!view.active) {
    return (
      <div {...rootProps}>
        <div className="sw-hero">
          <span className="sw-hero-icon"><Icon.Swarm size={26} /></span>
          <h3 className="sw-hero-title">Swarm Board</h3>
          <p className="sw-hero-text">
            Run parallel agents on a shared board — <code>@mention</code> wakeups, git worktree isolation
            and hot model switching.
          </p>
          <button
            type="button"
            className="sw-btn sw-btn-primary sw-btn-lg"
            disabled={pending.has('enable')}
            onClick={() => { void runAction('enable', () => postSwarmAction({ sessionId, action: 'enable' })) }}
          >
            {pending.has('enable') ? 'Starting…' : 'Start a swarm'}
          </button>
          <span className="sw-muted sw-small">or type <code>/swarm &lt;goal&gt;</code> in chat</span>
          {error && <div className="sw-banner sw-banner-error"><Icon.Alert />{error}</div>}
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
          <EditableTitle title={view.title} onRename={handleRename} />
          <StatusSummary members={activeMembers} />
        </div>
        <CapacityMeter used={view.liveWorkers} max={view.maxLiveWorkers} />
        <button
          type="button"
          className={cx('sw-icon-btn', refreshing && 'is-spinning')}
          title="Refresh (reloads model list)"
          aria-label="Refresh"
          onClick={() => { void refresh(true) }}
        >
          <Icon.Refresh />
        </button>
        <button
          type="button"
          className="sw-icon-btn sw-add-btn"
          disabled={remainingSlots === 0 && !showAdd}
          title={showAdd ? 'Close' : remainingSlots === 0 ? 'Worker limit reached' : 'Add a worker'}
          aria-label="Add worker"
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
          <button type="button" className="sw-icon-btn" aria-label="Dismiss" onClick={() => { setError(null) }}>
            <Icon.X size={12} />
          </button>
        </div>
      )}
      {view.stallWarning && (
        <div className="sw-banner sw-banner-warn">
          <Icon.Alert />
          <span className="sw-banner-text">{view.stallWarning}</span>
          <button type="button" className="sw-btn sw-btn-xs" onClick={() => { handleMention('coordinator') }}>
            Nudge lead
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
            forkable={members.map(m => m.name)}
            remainingSlots={remainingSlots}
            busy={pending.has('add')}
            onSubmit={handleAdd}
            onClose={() => { setShowAdd(false) }}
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
        onResume={handleResume}
        onKill={handleKill}
        onPruneDone={handlePruneDone}
        onInterrupt={handleInterrupt}
      />

      {/* Board toolbar */}
      <div className="sw-toolbar">
        <label className="sw-search">
          <Icon.Search size={13} />
          <input
            ref={searchRef}
            placeholder="Search board"
            value={search}
            onChange={e => { setSearch(e.target.value) }}
            spellCheck={false}
          />
          {search ? (
            <button type="button" className="sw-search-clear" aria-label="Clear search" onClick={() => { setSearch('') }}>
              <Icon.X size={11} />
            </button>
          ) : <kbd className="sw-search-kbd">/</kbd>}
        </label>
        {filterMember && (
          <button type="button" className="sw-filter-chip" onClick={() => { setFilterMember(null) }} title="Clear filter (Esc)">
            <Avatar name={filterMember} size={14} />
            {filterMember}
            <Icon.X size={10} />
          </button>
        )}
        <button
          type="button"
          className="sw-toggle"
          data-active={prefs.showEvents ? 'true' : undefined}
          title={prefs.showEvents ? 'Hide system events' : 'Show system events'}
          onClick={() => { updatePrefs({ showEvents: !prefs.showEvents }) }}
        >
          <Icon.Filter size={12} />
          Events
        </button>
        <span className="sw-feed-count" title="Visible / loaded messages">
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
        now={now}
        onMentionClick={handleFilter}
        onSeqClick={handleSeqClick}
        highlightSeq={highlightSeq}
        unreadAfterSeq={(filterMember
          ? members.find(m => m.name === filterMember)?.lastReadSeq
          : members.find(m => m.role === 'coordinator')?.lastReadSeq)}
        emptyHint={filtering
          ? <>No messages match. <button type="button" className="sw-link-btn" onClick={() => { setFilterMember(null); setSearch('') }}>Clear filters</button></>
          : <>The board is quiet. Post below and <code>@mention</code> a member to wake them.</>}
      />

      <Composer ref={composerRef} sessionId={sessionId} members={composerMembers} onSend={handleSend} />
    </div>
  )
}
