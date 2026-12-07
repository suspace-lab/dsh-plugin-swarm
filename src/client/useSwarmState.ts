import { useCallback, useEffect, useRef, useState } from 'react'
import type { SwarmBoardPost, SwarmView } from '../shared/types.ts'
import { fetchSwarmMessages, fetchSwarmStatePayload, type SwarmStateResponse } from './api.ts'

const POLL_VISIBLE_MS = 1500
const POLL_MAX_BACKOFF_MS = 15_000
const COLD_TAIL = 200

/** Cheap structural signature used when the host does not provide an etag. */
function signatureOf(view: SwarmView): string {
  if (view.etag) return `e:${view.etag}:${view.posts.length}:${view.availableModels?.length ?? -1}`
  const last = view.posts[view.posts.length - 1]
  const members = view.members
    .map(m => `${m.name}|${m.state}|${m.modelLabel}|${m.unread ?? ''}|${m.postCount ?? ''}|${m.gitBranch ?? ''}`)
    .join(',')
  return [
    view.active ? 1 : 0,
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

export interface SwarmStateHandle {
  readonly view: SwarmView | null
  readonly error: string | null
  readonly refreshing: boolean
  readonly loadingEarlier: boolean
  readonly refresh: (includeModels?: boolean) => Promise<void>
  readonly applyView: (next: SwarmView) => void
  readonly loadEarlier: () => Promise<void>
  readonly loadToSeq: (seq: number) => Promise<void>
  readonly setError: (err: string | null) => void
}

/**
 * Efficient polling for the Swarm Board:
 * - single in-flight request (setTimeout chain, never overlapping),
 * - conditional `etag` + `since/known` delta requests on hosts that support them,
 * - pauses while the document is hidden, resumes instantly on focus,
 * - exponential backoff on errors,
 * - skips React updates when nothing actually changed.
 */
export function useSwarmState(sessionId: string): SwarmStateHandle {
  const [view, setView] = useState<SwarmView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [loadingEarlier, setLoadingEarlier] = useState(false)

  const viewRef = useRef<SwarmView | null>(null)
  const sigRef = useRef<string>('')
  const inflightRef = useRef<Promise<void> | null>(null)
  const failuresRef = useRef(0)

  const commit = useCallback((next: SwarmView) => {
    const merged = mergeView(viewRef.current, next)
    const sig = signatureOf(merged)
    if (sig === sigRef.current && viewRef.current) return
    sigRef.current = sig
    viewRef.current = merged
    setView(merged)
  }, [])

  const fetchOnce = useCallback(async (includeModels: boolean): Promise<void> => {
    const cur = viewRef.current?.sessionId === sessionId ? viewRef.current : null
    const lastSeq = cur?.posts[cur.posts.length - 1]?.seq
    const known = cur ? (cur.postsOffset ?? 0) + cur.posts.length : undefined
    const payload: SwarmStateResponse = await fetchSwarmStatePayload(sessionId, {
      includeModels,
      ...(cur?.etag && !includeModels ? { etag: cur.etag } : {}),
      ...(cur && cur.active && known !== undefined ? { since: lastSeq ?? 0, known } : {}),
      ...(!cur ? { tail: COLD_TAIL } : {}),
    })
    if ('unchanged' in payload) return
    commit(payload)
  }, [sessionId, commit])

  const refresh = useCallback(async (includeModels = false): Promise<void> => {
    if (inflightRef.current) {
      await inflightRef.current
      if (!includeModels) return
    }
    const run = (async () => {
      try {
        await fetchOnce(includeModels)
        failuresRef.current = 0
        setError(null)
      } catch (err) {
        failuresRef.current += 1
        setError(err instanceof Error ? err.message : String(err))
      }
    })()
    inflightRef.current = run
    try {
      await run
    } finally {
      inflightRef.current = null
    }
  }, [fetchOnce])

  // Reset when the session changes.
  useEffect(() => {
    viewRef.current = null
    sigRef.current = ''
    failuresRef.current = 0
    setView(null)
    setError(null)
  }, [sessionId])

  // Polling loop.
  useEffect(() => {
    let disposed = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const hidden = (): boolean => typeof document !== 'undefined' && document.visibilityState === 'hidden'

    const schedule = (): void => {
      if (disposed) return
      if (timer) clearTimeout(timer)
      if (hidden()) return // resumed by visibilitychange
      const backoff = failuresRef.current === 0
        ? POLL_VISIBLE_MS
        : Math.min(POLL_MAX_BACKOFF_MS, POLL_VISIBLE_MS * 2 ** failuresRef.current)
      timer = setTimeout(() => { void tick(false) }, backoff)
    }

    const tick = async (includeModels: boolean): Promise<void> => {
      await refresh(includeModels)
      schedule()
    }

    const onVisibility = (): void => {
      if (!hidden()) void tick(false)
    }

    void tick(true)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
    return () => {
      disposed = true
      if (timer) clearTimeout(timer)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refresh])

  const loadEarlier = useCallback(async (): Promise<void> => {
    const cur = viewRef.current
    const first = cur?.posts[0]
    if (!cur || !first || (cur.postsOffset ?? 0) <= 0) return
    setLoadingEarlier(true)
    try {
      const page = await fetchSwarmMessages(sessionId, { beforeSeq: first.seq, limit: 200 })
      const latest = viewRef.current
      if (!latest || latest.sessionId !== cur.sessionId) return
      const head = latest.posts[0]?.seq ?? Infinity
      const older = page.posts.filter(p => p.seq < head)
      const merged: SwarmView = { ...latest, posts: [...older, ...latest.posts], postsOffset: page.offset }
      sigRef.current = signatureOf(merged)
      viewRef.current = merged
      setView(merged)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingEarlier(false)
    }
  }, [sessionId])

  const loadToSeq = useCallback(async (targetSeq: number): Promise<void> => {
    const cur = viewRef.current
    if (!cur) return
    if (cur.posts.some(p => p.seq === targetSeq)) return
    const first = cur.posts[0]
    if (!first || (cur.postsOffset ?? 0) <= 0 || targetSeq >= first.seq) return
    setLoadingEarlier(true)
    try {
      const page = await fetchSwarmMessages(sessionId, { beforeSeq: first.seq, fromSeq: targetSeq, limit: 200 })
      const latest = viewRef.current
      if (!latest || latest.sessionId !== cur.sessionId) return
      const head = latest.posts[0]?.seq ?? Infinity
      const older = page.posts.filter(p => p.seq < head)
      const merged: SwarmView = { ...latest, posts: [...older, ...latest.posts], postsOffset: page.offset }
      sigRef.current = signatureOf(merged)
      viewRef.current = merged
      setView(merged)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingEarlier(false)
    }
  }, [sessionId])

  const manualRefresh = useCallback(async (includeModels = false) => {
    setRefreshing(true)
    try {
      await refresh(includeModels)
    } finally {
      setRefreshing(false)
    }
  }, [refresh])

  return {
    view,
    error,
    refreshing,
    loadingEarlier,
    refresh: manualRefresh,
    applyView: commit,
    loadEarlier,
    loadToSeq,
    setError,
  }
}

/** Re-render periodically so relative timestamps stay fresh. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => { setNow(Date.now()) }, intervalMs)
    return () => { clearInterval(t) }
  }, [intervalMs])
  return now
}
