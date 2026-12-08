import { useCallback, useEffect, useRef, useSyncExternalStore, useState } from 'react'
import type { SwarmBoardPost, SwarmView } from '../shared/types.ts'
import { fetchSwarmMessages, fetchSwarmStatePayload, type SwarmStateResponse } from './api.ts'

const POLL_ACTIVE_MS = 2500
const POLL_INACTIVE_MS = 10_000
const POLL_MAX_BACKOFF_MS = 20_000
const COLD_TAIL = 200

/** Cheap structural signature used when the host does not provide an etag. */
function signatureOf(view: SwarmView): string {
  if (view.etag) return `e:${view.etag}:${view.posts.length}:${view.availableModels?.length ?? -1}`
  const last = view.posts[view.posts.length - 1]
  const members = view.members
    .map(m => `${m.name}|${m.state}|${m.phase ?? ''}|${m.modelLabel}|${m.reasoningEffort ?? ''}|${m.isolated ? 1 : 0}|${m.readOnly ? 1 : 0}|${m.unread ?? ''}|${m.postCount ?? ''}|${m.gitBranch ?? ''}`)
    .join(',')
  return [
    view.active ? 1 : 0,
    view.durable === false ? 0 : 1,
    view.title,
    view.liveWorkers,
    view.maxLiveWorkers,
    view.stallWarning ?? '',
    view.posts.length,
    last?.seq ?? 0,
    view.postsOffset ?? 0,
    view.availableModels?.length ?? -1,
    members,
  ].join('§')
}

function appendUnique(base: readonly SwarmBoardPost[], extra: readonly SwarmBoardPost[]): readonly SwarmBoardPost[] {
  if (extra.length === 0) return base
  const lastSeq = base[base.length - 1]?.seq ?? -Infinity
  const fresh = extra.filter(p => p.seq > lastSeq)
  return fresh.length === 0 ? base : [...base, ...fresh]
}

/** Merge a host payload into the currently held view without dropping already-paged history. */
function mergeView(prev: SwarmView | null, next: SwarmView): SwarmView {
  const availableModels = next.availableModels ?? prev?.availableModels
  if (!prev || prev.sessionId !== next.sessionId) {
    return { ...next, ...(availableModels ? { availableModels } : {}) }
  }

  let posts: readonly SwarmBoardPost[]
  let postsOffset = next.postsOffset ?? 0
  if (next.delta) {
    posts = appendUnique(prev.posts, next.posts)
    postsOffset = prev.postsOffset ?? 0
  } else {
    const first = next.posts[0]
    // Keep older pages the user has explicitly loaded when the host returns a tail window.
    if (first && postsOffset > 0 && prev.posts.length > 0 && (prev.posts[0]?.seq ?? Infinity) < first.seq) {
      const prefix = prev.posts.filter(p => p.seq < first.seq)
      posts = [...prefix, ...next.posts]
      postsOffset = Math.max(0, postsOffset - prefix.length)
    } else {
      posts = next.posts
    }
  }

  return {
    ...next,
    posts,
    postsOffset,
    delta: false,
    ...(availableModels ? { availableModels } : {}),
  }
}

interface SessionSnapshot {
  readonly view: SwarmView | null
  readonly error: string | null
  readonly loadingEarlier: boolean
}

const EMPTY_SNAPSHOT: SessionSnapshot = {
  view: null,
  error: null,
  loadingEarlier: false,
}

interface Retainer {
  visible: boolean
}

/**
 * Shared module-level store keyed by `sessionId`.
 * Ensures `conversation.view` and `sidebar.right.pane.tab` share one state snapshot
 * and one polling loop with ref-counted lifecycle, visibility gating, and AbortController.
 */
class SwarmSessionEntry {
  snapshot: SessionSnapshot = EMPTY_SNAPSHOT
  private sig = ''
  private failures = 0
  private inflight: Promise<void> | null = null
  private abortController: AbortController | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly listeners = new Set<() => void>()
  private readonly retainers = new Set<Retainer>()
  private visibilityBound = false
  private modelsLoaded = false

  constructor(readonly sessionId: string) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }

  private setSnapshot(patch: Partial<SessionSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch }
    this.emit()
  }

  private isDocumentHidden(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden'
  }

  private hasVisibleRetainer(): boolean {
    for (const r of this.retainers) {
      if (r.visible) return true
    }
    return false
  }

  private readonly onVisibilityChange = (): void => {
    if (!this.isDocumentHidden() && this.hasVisibleRetainer()) {
      void this.tick(false)
    } else {
      this.stopTimer()
    }
  }

  retain(visible: boolean): { setVisible(v: boolean): void; release(): void } {
    const retainer: Retainer = { visible }
    const wasActive = this.hasVisibleRetainer()
    this.retainers.add(retainer)
    if (!this.visibilityBound && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange)
      this.visibilityBound = true
    }
    if (!wasActive && visible && !this.isDocumentHidden()) {
      void this.tick(!this.modelsLoaded)
    }
    return {
      setVisible: (nextVisible: boolean) => {
        if (retainer.visible === nextVisible) return
        const prevAny = this.hasVisibleRetainer()
        retainer.visible = nextVisible
        const nowAny = this.hasVisibleRetainer()
        if (!prevAny && nowAny && !this.isDocumentHidden()) {
          void this.tick(!this.modelsLoaded)
        } else if (prevAny && !nowAny) {
          this.stopTimer()
          this.abortInflight()
        }
      },
      release: () => {
        this.retainers.delete(retainer)
        if (!this.hasVisibleRetainer()) {
          this.stopTimer()
          this.abortInflight()
        }
        if (this.retainers.size === 0) {
          if (this.visibilityBound && typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', this.onVisibilityChange)
            this.visibilityBound = false
          }
          // Evict idle entry when no subscribers remain to avoid unbounded memory growth.
          if (this.listeners.size === 0) {
            sessionEntries.delete(this.sessionId)
          }
        }
      },
    }
  }

  private stopTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
  }

  private abortInflight(): void {
    if (this.abortController) {
      this.abortController.abort()
      this.abortController = null
    }
  }

  private schedule(): void {
    this.stopTimer()
    if (!this.hasVisibleRetainer() || this.isDocumentHidden()) return
    const baseMs = this.snapshot.view?.active === false ? POLL_INACTIVE_MS : POLL_ACTIVE_MS
    const delay = this.failures === 0
      ? baseMs
      : Math.min(POLL_MAX_BACKOFF_MS, baseMs * 2 ** this.failures)
    this.timer = setTimeout(() => { void this.tick(false) }, delay)
  }

  private async tick(includeModels: boolean): Promise<void> {
    this.stopTimer()
    if (!this.hasVisibleRetainer() || this.isDocumentHidden()) return
    await this.refresh(includeModels)
    this.schedule()
  }

  commit(next: SwarmView): void {
    const merged = mergeView(this.snapshot.view, next)
    if (merged.availableModels && merged.availableModels.length > 0) {
      this.modelsLoaded = true
    }
    const sig = signatureOf(merged)
    if (sig === this.sig && this.snapshot.view) return
    this.sig = sig
    this.setSnapshot({ view: merged })
  }

  setError(err: string | null): void {
    if (this.snapshot.error === err) return
    this.setSnapshot({ error: err })
  }

  async refresh(includeModels = false): Promise<void> {
    if (this.inflight) {
      await this.inflight
      if (!includeModels) return
    }
    const controller = new AbortController()
    this.abortController = controller
    const run = (async () => {
      try {
        const cur = this.snapshot.view?.sessionId === this.sessionId ? this.snapshot.view : null
        const lastSeq = cur?.posts[cur.posts.length - 1]?.seq
        const known = cur ? (cur.postsOffset ?? 0) + cur.posts.length : undefined
        const payload: SwarmStateResponse = await fetchSwarmStatePayload(this.sessionId, {
          includeModels,
          ...(cur?.etag && !includeModels ? { etag: cur.etag } : {}),
          ...(cur && cur.active && known !== undefined ? { since: lastSeq ?? 0, known } : {}),
          ...(!cur ? { tail: COLD_TAIL } : {}),
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        this.failures = 0
        if (this.snapshot.error !== null) this.setSnapshot({ error: null })
        if ('unchanged' in payload) return
        this.commit(payload)
      } catch (err) {
        if (controller.signal.aborted) return
        this.failures += 1
        this.setSnapshot({ error: err instanceof Error ? err.message : String(err) })
      }
    })()
    this.inflight = run
    try {
      await run
    } finally {
      if (this.inflight === run) this.inflight = null
      if (this.abortController === controller) this.abortController = null
    }
  }

  async ensureModels(): Promise<void> {
    if (this.modelsLoaded && (this.snapshot.view?.availableModels?.length ?? 0) > 0) return
    await this.refresh(true)
  }

  async loadEarlier(): Promise<void> {
    const cur = this.snapshot.view
    const first = cur?.posts[0]
    if (!cur || !first || (cur.postsOffset ?? 0) <= 0 || this.snapshot.loadingEarlier) return
    this.setSnapshot({ loadingEarlier: true })
    try {
      const page = await fetchSwarmMessages(this.sessionId, { beforeSeq: first.seq, limit: 200 })
      const latest = this.snapshot.view
      if (!latest || latest.sessionId !== cur.sessionId) return
      const head = latest.posts[0]?.seq ?? Infinity
      const older = page.posts.filter(p => p.seq < head)
      const merged: SwarmView = { ...latest, posts: [...older, ...latest.posts], postsOffset: page.offset }
      this.sig = signatureOf(merged)
      this.setSnapshot({ view: merged })
    } catch (err) {
      this.setSnapshot({ error: err instanceof Error ? err.message : String(err) })
    } finally {
      this.setSnapshot({ loadingEarlier: false })
    }
  }

  async loadToSeq(targetSeq: number): Promise<void> {
    const cur = this.snapshot.view
    if (!cur) return
    if (cur.posts.some(p => p.seq === targetSeq)) return
    const first = cur.posts[0]
    if (!first || (cur.postsOffset ?? 0) <= 0 || targetSeq >= first.seq) return
    this.setSnapshot({ loadingEarlier: true })
    try {
      const page = await fetchSwarmMessages(this.sessionId, { beforeSeq: first.seq, fromSeq: targetSeq, limit: 200 })
      const latest = this.snapshot.view
      if (!latest || latest.sessionId !== cur.sessionId) return
      const head = latest.posts[0]?.seq ?? Infinity
      const older = page.posts.filter(p => p.seq < head)
      const merged: SwarmView = { ...latest, posts: [...older, ...latest.posts], postsOffset: page.offset }
      this.sig = signatureOf(merged)
      this.setSnapshot({ view: merged })
    } catch (err) {
      this.setSnapshot({ error: err instanceof Error ? err.message : String(err) })
    } finally {
      this.setSnapshot({ loadingEarlier: false })
    }
  }
}

const sessionEntries = new Map<string, SwarmSessionEntry>()

function getSessionEntry(sessionId: string): SwarmSessionEntry {
  let entry = sessionEntries.get(sessionId)
  if (!entry) {
    entry = new SwarmSessionEntry(sessionId)
    sessionEntries.set(sessionId, entry)
  }
  return entry
}

export interface SwarmStateHandle {
  readonly view: SwarmView | null
  readonly error: string | null
  readonly refreshing: boolean
  readonly loadingEarlier: boolean
  readonly refresh: (includeModels?: boolean) => Promise<void>
  readonly ensureModels: () => Promise<void>
  readonly applyView: (next: SwarmView) => void
  readonly loadEarlier: () => Promise<void>
  readonly loadToSeq: (seq: number) => Promise<void>
  readonly setError: (err: string | null) => void
}

export interface UseSwarmStateOptions {
  /** Whether this mounted surface is currently visible (pauses polling when false). Defaults to true. */
  readonly enabled?: boolean
}

/**
 * Shared polling hook for the Swarm Board:
 * - module-level ref-counted store per session (shared between `conversation.view` & right sidebar tab),
 * - single in-flight request with `AbortController` cleanup,
 * - conditional `etag` + `since/known` delta requests,
 * - pauses while document is hidden OR all mounted surfaces are invisible,
 * - adaptive interval (2.5s active / 10s inactive) + exponential backoff on errors.
 */
export function useSwarmState(sessionId: string, options: UseSwarmStateOptions = {}): SwarmStateHandle {
  const enabled = options.enabled !== false
  const entry = getSessionEntry(sessionId)
  const [refreshing, setRefreshing] = useState(false)
  const retainerRef = useRef<{ setVisible(v: boolean): void; release(): void } | null>(null)

  const snap = useSyncExternalStore(
    useCallback((cb: () => void) => entry.subscribe(cb), [entry]),
    () => entry.snapshot,
    () => EMPTY_SNAPSHOT,
  )

  useEffect(() => {
    const handle = entry.retain(enabled)
    retainerRef.current = handle
    return () => {
      handle.release()
      if (retainerRef.current === handle) retainerRef.current = null
    }
  }, [entry])

  useEffect(() => {
    retainerRef.current?.setVisible(enabled)
  }, [enabled])

  const manualRefresh = useCallback(async (includeModels = false) => {
    setRefreshing(true)
    try {
      await entry.refresh(includeModels)
    } finally {
      setRefreshing(false)
    }
  }, [entry])

  const ensureModels = useCallback(() => entry.ensureModels(), [entry])
  const applyView = useCallback((next: SwarmView) => { entry.commit(next) }, [entry])
  const loadEarlier = useCallback(() => entry.loadEarlier(), [entry])
  const loadToSeq = useCallback((seq: number) => entry.loadToSeq(seq), [entry])
  const setError = useCallback((err: string | null) => { entry.setError(err) }, [entry])

  return {
    view: snap.view,
    error: snap.error,
    refreshing,
    loadingEarlier: snap.loadingEarlier,
    refresh: manualRefresh,
    ensureModels,
    applyView,
    loadEarlier,
    loadToSeq,
    setError,
  }
}

/** Re-render periodically so relative timestamps stay fresh (pauses when document is hidden). */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined
    const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
    const start = () => {
      if (timer !== undefined || isHidden()) return
      timer = setInterval(() => { setNow(Date.now()) }, intervalMs)
    }
    const stop = () => {
      if (timer !== undefined) {
        clearInterval(timer)
        timer = undefined
      }
    }
    const onVisibility = () => {
      if (isHidden()) {
        stop()
      } else {
        setNow(Date.now())
        start()
      }
    }
    start()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [intervalMs])
  return now
}
