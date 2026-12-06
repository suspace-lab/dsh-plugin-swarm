import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  SwarmBoardPost,
  SwarmMemberView,
  SwarmView,
  SwarmWorkspaceMode,
} from '../shared/types.ts'
import { fetchSwarmState, postSwarmAction } from './api.ts'

export interface SwarmBoardTabProps {
  readonly sessionId: string
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return ''
  }
}

function renderWithMentions(content: string): React.ReactNode {
  const parts = content.split(/(@[a-z0-9][a-z0-9_-]{0,23})/g)
  return parts.map((part, idx) => (
    part.startsWith('@')
      ? <span key={idx} className="dsh-swarm-mention">{part}</span>
      : <React.Fragment key={idx}>{part}</React.Fragment>
  ))
}

export function SwarmBoardTab({ sessionId }: SwarmBoardTabProps): React.ReactElement {
  const [view, setView] = useState<SwarmView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [filterMember, setFilterMember] = useState<string | null>(null)

  // Add-worker form state
  const [workerName, setWorkerName] = useState('')
  const [workerBrief, setWorkerBrief] = useState('')
  const [workerWorkspace, setWorkerWorkspace] = useState<SwarmWorkspaceMode>('inherit')
  const [workerModel, setWorkerModel] = useState('')
  const [workerFork, setWorkerFork] = useState('')

  // Board composer state
  const [draft, setDraft] = useState('')
  const boardEndRef = useRef<HTMLDivElement | null>(null)
  const lastPostCountRef = useRef(0)

  const refresh = useCallback(async (includeModels = false) => {
    try {
      const next = await fetchSwarmState(sessionId, includeModels)
      setView(prev => ({
        ...next,
        availableModels: next.availableModels ?? prev?.availableModels,
      }))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [sessionId])

  useEffect(() => {
    void refresh(true)
    const timer = setInterval(() => {
      void refresh(false)
    }, 1500)
    return () => { clearInterval(timer) }
  }, [refresh])

  useEffect(() => {
    const count = view?.posts.length ?? 0
    if (count > lastPostCountRef.current) {
      lastPostCountRef.current = count
      boardEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [view?.posts.length])

  const activeMembers = useMemo(
    () => (view?.members ?? []).filter(m => m.state !== 'killed'),
    [view?.members],
  )

  const visiblePosts = useMemo((): readonly SwarmBoardPost[] => {
    const posts = view?.posts ?? []
    if (!filterMember) return posts
    return posts.filter(p => p.author === filterMember || p.mentions.includes(filterMember))
  }, [view?.posts, filterMember])

  const runAction = useCallback(async (fn: () => Promise<SwarmView>) => {
    setBusy(true)
    setError(null)
    try {
      const next = await fn()
      setView(prev => ({
        ...next,
        availableModels: next.availableModels ?? prev?.availableModels,
      }))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }, [])

  const handleEnable = () => {
    void runAction(() => postSwarmAction({ sessionId, action: 'enable' }))
  }

  const handleAddWorker = (e: React.FormEvent) => {
    e.preventDefault()
    if (!workerName.trim() || !workerBrief.trim()) return
    void runAction(async () => {
      const next = await postSwarmAction({
        sessionId,
        action: 'add',
        name: workerName.trim(),
        brief: workerBrief.trim(),
        workspace: workerWorkspace,
        ...(workerModel ? { model: workerModel } : {}),
        ...(workerFork ? { fork: workerFork } : {}),
      })
      setWorkerName('')
      setWorkerBrief('')
      setWorkerFork('')
      setShowAddForm(false)
      return next
    })
  }

  const handleSendPost = () => {
    const content = draft.trim()
    if (!content) return
    void runAction(async () => {
      const next = await postSwarmAction({ sessionId, action: 'post', content })
      setDraft('')
      return next
    })
  }

  const handleSwitchModel = (member: SwarmMemberView, nextModel: string) => {
    if (!nextModel || nextModel === member.modelLabel) return
    void runAction(() => postSwarmAction({
      sessionId,
      action: 'model',
      name: member.name,
      model: nextModel,
      reason: 'Switched from Swarm Board UI',
    }))
  }

  const handleKill = (name: string) => {
    void runAction(() => postSwarmAction({ sessionId, action: 'kill', name }))
  }

  const handleInterrupt = (name: string) => {
    void runAction(() => postSwarmAction({ sessionId, action: 'interrupt', name }))
  }

  const insertMention = (name: string) => {
    setDraft(prev => {
      const prefix = prev.length === 0 || prev.endsWith(' ') ? prev : `${prev} `
      return `${prefix}@${name} `
    })
  }

  if (!view) {
    return (
      <div className="dsh-swarm-root">
        <div className="dsh-swarm-empty">
          <span>Loading Swarm Board…</span>
          {error && <div className="dsh-swarm-error">{error}</div>}
        </div>
      </div>
    )
  }

  if (!view.active) {
    return (
      <div className="dsh-swarm-root">
        <div className="dsh-swarm-empty">
          <h3 style={{ margin: 0, fontSize: 15 }}>Swarm Message Board</h3>
          <p style={{ margin: 0, fontSize: 12.5 }}>
            Coordinate multiple parallel agents on a shared board with <code>@mention</code> wakeups,
            git worktree isolation, and hot model switching.
          </p>
          <button
            type="button"
            className="dsh-swarm-btn dsh-swarm-btn-primary"
            disabled={busy}
            onClick={handleEnable}
          >
            Start Swarm in This Session
          </button>
          <span style={{ fontSize: 11, opacity: 0.7 }}>
            Or type <code>/swarm &lt;goal&gt;</code> in chat
          </span>
        </div>
      </div>
    )
  }

  const models = view.availableModels ?? []

  return (
    <div className="dsh-swarm-root">
      <div className="dsh-swarm-header">
        <div className="dsh-swarm-title-group">
          <h3 className="dsh-swarm-title" title={view.title}>{view.title}</h3>
          <span className="dsh-swarm-badge">
            {view.liveWorkers}/{view.maxLiveWorkers} workers
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="dsh-swarm-btn dsh-swarm-btn-primary"
            onClick={() => { setShowAddForm(v => !v) }}
          >
            {showAddForm ? 'Close' : '+ Worker'}
          </button>
          <button
            type="button"
            className="dsh-swarm-btn"
            onClick={() => { void refresh(true) }}
            title="Refresh"
          >
            ↻
          </button>
        </div>
      </div>

      {error && <div className="dsh-swarm-error">{error}</div>}

      {showAddForm && (
        <form className="dsh-swarm-form" onSubmit={handleAddWorker}>
          <div className="dsh-swarm-form-row">
            <input
              className="dsh-swarm-input"
              placeholder="Worker name (e.g. api-dev)"
              value={workerName}
              onChange={e => { setWorkerName(e.target.value.toLowerCase()) }}
              required
            />
            <select
              className="dsh-swarm-input"
              value={workerWorkspace}
              onChange={e => { setWorkerWorkspace(e.target.value as SwarmWorkspaceMode) }}
            >
              <option value="inherit">workspace: inherit (shared)</option>
              <option value="share">workspace: share (git worktree)</option>
              <option value="branch">workspace: branch (git clone)</option>
            </select>
          </div>
          <div className="dsh-swarm-form-row">
            <select
              className="dsh-swarm-input"
              value={workerModel}
              onChange={e => { setWorkerModel(e.target.value) }}
            >
              <option value="">model: inherit coordinator</option>
              {models.map(m => (
                <option key={m.display} value={m.display}>{m.display}</option>
              ))}
            </select>
            <select
              className="dsh-swarm-input"
              value={workerFork}
              onChange={e => { setWorkerFork(e.target.value) }}
            >
              <option value="">context: fresh conversation</option>
              {activeMembers.map(m => (
                <option key={m.name} value={m.name}>fork from @{m.name}</option>
              ))}
            </select>
          </div>
          <textarea
            className="dsh-swarm-textarea"
            placeholder="Public brief: what this worker owns and what done looks like…"
            value={workerBrief}
            onChange={e => { setWorkerBrief(e.target.value) }}
            required
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" className="dsh-swarm-btn" onClick={() => { setShowAddForm(false) }}>
              Cancel
            </button>
            <button type="submit" className="dsh-swarm-btn dsh-swarm-btn-primary" disabled={busy}>
              Spawn Worker
            </button>
          </div>
        </form>
      )}

      {/* Responsive body: stacked in sidebar, side-by-side in wide conversation tab */}
      <div className="dsh-swarm-layout">
        {/* Roster */}
        <div className="dsh-swarm-roster">
          {view.members.map(member => (
            <div
              key={member.name}
              className="dsh-swarm-member"
              data-killed={member.state === 'killed' ? 'true' : 'false'}
            >
              <div className="dsh-swarm-member-main">
                <span className="dsh-swarm-dot" data-state={member.state} title={member.state} />
                <div className="dsh-swarm-member-meta">
                  <div className="dsh-swarm-member-name">
                    <span>@{member.name}</span>
                    <span style={{ fontSize: 10.5, opacity: 0.65, fontWeight: 400 }}>
                      {member.state} · {member.workspaceMode}
                      {member.gitBranch ? ` (${member.gitBranch.split('/').pop()})` : ''}
                    </span>
                  </div>
                  <div className="dsh-swarm-member-sub" title={member.workspacePath}>
                    {member.modelLabel}
                  </div>
                </div>
              </div>
              <div className="dsh-swarm-member-actions">
                {member.state !== 'killed' && models.length > 0 && member.state !== 'working' && (
                  <select
                    className="dsh-swarm-select"
                    value={member.modelLabel}
                    disabled={busy}
                    title="Hot-switch model (keeps conversation history)"
                    onChange={e => { handleSwitchModel(member, e.target.value) }}
                  >
                    {!models.some(m => m.display === member.modelLabel) && (
                      <option value={member.modelLabel}>{member.modelLabel}</option>
                    )}
                    {models.map(m => (
                      <option key={m.display} value={m.display}>{m.display}</option>
                    ))}
                  </select>
                )}
                {member.state !== 'killed' && (
                  <button
                    type="button"
                    className="dsh-swarm-btn"
                    onClick={() => { insertMention(member.name) }}
                    title={`Mention @${member.name}`}
                  >
                    @
                  </button>
                )}
                {member.state === 'working' && (
                  <button
                    type="button"
                    className="dsh-swarm-btn"
                    disabled={busy}
                    onClick={() => { handleInterrupt(member.name) }}
                    title="Pause current turn"
                  >
                    Stop
                  </button>
                )}
                {member.role === 'worker' && member.state !== 'killed' && (
                  <button
                    type="button"
                    className="dsh-swarm-btn dsh-swarm-btn-danger"
                    disabled={busy}
                    onClick={() => { handleKill(member.name) }}
                    title="Permanently kill worker and remove isolated workspace"
                  >
                    Kill
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="dsh-swarm-feed-col">
          {/* Filter bar */}
          <div style={{ padding: '6px 12px 0', display: 'flex', gap: 4, flexWrap: 'wrap', flexShrink: 0 }}>
            <button
              type="button"
              className="dsh-swarm-chip"
              style={filterMember === null ? { borderColor: '#4d6bfe', color: '#4d6bfe' } : undefined}
              onClick={() => { setFilterMember(null) }}
            >
              All ({view.posts.length})
            </button>
            {view.members.map(m => (
              <button
                key={m.name}
                type="button"
                className="dsh-swarm-chip"
                style={filterMember === m.name ? { borderColor: '#4d6bfe', color: '#4d6bfe' } : undefined}
                onClick={() => { setFilterMember(cur => (cur === m.name ? null : m.name)) }}
              >
                @{m.name}
              </button>
            ))}
          </div>

          {/* Shared Message Board */}
          <div className="dsh-swarm-board">
            {visiblePosts.length === 0 ? (
              <div style={{ opacity: 0.6, fontSize: 12, textAlign: 'center', padding: 16 }}>
                No messages on the board yet. Post below with <code>@worker</code> or <code>@coordinator</code>.
              </div>
            ) : (
              visiblePosts.map(post => (
                <div key={post.id} className="dsh-swarm-post" data-kind={post.kind}>
                  <div className="dsh-swarm-post-head">
                    <span className="dsh-swarm-author" data-role={post.authorRole}>
                      #{post.seq} @{post.author}
                      {post.kind !== 'message' ? ` · ${post.kind}` : ''}
                    </span>
                    <span style={{ opacity: 0.55 }}>{formatTime(post.timestamp)}</span>
                  </div>
                  <div className="dsh-swarm-post-body">
                    {renderWithMentions(post.content)}
                  </div>
                </div>
              ))
            )}
            <div ref={boardEndRef} />
          </div>

          {/* Composer */}
          <div className="dsh-swarm-composer">
            <div className="dsh-swarm-chips">
              <button type="button" className="dsh-swarm-chip" onClick={() => { insertMention('all') }}>
                @all
              </button>
              {activeMembers.map(m => (
                <button
                  key={m.name}
                  type="button"
                  className="dsh-swarm-chip"
                  onClick={() => { insertMention(m.name) }}
                >
                  @{m.name}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <textarea
                className="dsh-swarm-textarea"
                style={{ minHeight: 42, flex: 1 }}
                placeholder="Post to the shared board (e.g. @worker-1 please rebase and re-run tests)…"
                value={draft}
                onChange={e => { setDraft(e.target.value) }}
                onKeyDown={e => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault()
                    handleSendPost()
                  }
                }}
              />
              <button
                type="button"
                className="dsh-swarm-btn dsh-swarm-btn-primary"
                disabled={busy || !draft.trim()}
                onClick={handleSendPost}
              >
                Post
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
