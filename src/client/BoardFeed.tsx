import React, { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { SwarmBoardPost } from '../shared/types.ts'
import { fallbackTranslate, type SwarmLocaleKey, type SwarmTranslate } from './locales.ts'
import { Avatar, Icon, cx, formatFull, formatRelative } from './ui.tsx'
import { useNow } from './useSwarmState.ts'

export interface BoardFeedProps {
  readonly posts: readonly SwarmBoardPost[]
  readonly hasEarlier: boolean
  readonly loadingEarlier: boolean
  readonly onLoadEarlier: () => void
  readonly query: string
  readonly filterKey: string
  readonly onMentionClick: (name: string) => void
  readonly onSeqClick?: (seq: number) => void
  readonly highlightSeq?: number | null
  readonly unreadAfterSeq?: number
  readonly emptyHint: React.ReactNode
  readonly t?: SwarmTranslate
}

const GROUP_WINDOW_MS = 5 * 60_000
const BOTTOM_THRESHOLD = 56
const INLINE_TOKEN_RE = /(^|[\s(\[{,:;>])(@[a-z0-9][a-z0-9_-]{0,23}|#[1-9]\d{0,6})(?=$|[\s)\]}.,:;!?<])/gi
const EVENT_KINDS = new Set(['system', 'model-switch', 'kill'])

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function highlight(text: string, query: string, keyBase: string): React.ReactNode {
  if (!query) return text
  const parts = text.split(new RegExp(`(${escapeRegExp(query)})`, 'gi'))
  return parts.map((p, i) => (
    i % 2 === 1 ? <mark key={`${keyBase}-${i}`} className="sw-hl">{p}</mark> : p
  ))
}

function renderContent(
  content: string,
  query: string,
  onMention: (name: string) => void,
  t: SwarmTranslate,
  onSeq?: (seq: number) => void,
): React.ReactNode {
  const nodes: React.ReactNode[] = []
  let lastIndex = 0
  let tokenIdx = 0
  INLINE_TOKEN_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = INLINE_TOKEN_RE.exec(content)) !== null) {
    const prefix = match[1] ?? ''
    const token = match[2] ?? ''
    const tokenStart = match.index + prefix.length
    if (tokenStart > lastIndex) {
      nodes.push(
        <React.Fragment key={`t-${tokenIdx}`}>
          {highlight(content.slice(lastIndex, tokenStart), query, `t-${tokenIdx}`)}
        </React.Fragment>,
      )
    }
    if (token.startsWith('@')) {
      const name = token.slice(1).toLowerCase()
      nodes.push(
        <button
          key={`m-${tokenIdx}`}
          type="button"
          className="sw-mention"
          onClick={() => { if (name !== 'all') onMention(name) }}
          title={name === 'all' ? t('post.everyone') : t('post.filterBy', { name })}
        >
          {highlight(token, query, `m-${tokenIdx}`)}
        </button>,
      )
    } else if (token.startsWith('#')) {
      const seq = Number.parseInt(token.slice(1), 10)
      nodes.push(
        <button
          key={`s-${tokenIdx}`}
          type="button"
          className="sw-seq-ref"
          onClick={() => { onSeq?.(seq) }}
          title={t('post.jumpToSeq', { seq })}
        >
          {highlight(token, query, `s-${tokenIdx}`)}
        </button>,
      )
    }
    lastIndex = tokenStart + token.length
    tokenIdx += 1
  }
  if (lastIndex < content.length) {
    nodes.push(
      <React.Fragment key={`tail-${tokenIdx}`}>
        {highlight(content.slice(lastIndex), query, `tail-${tokenIdx}`)}
      </React.Fragment>,
    )
  }
  return nodes.length > 0 ? nodes : highlight(content, query, '0')
}

/** Leaf timestamp component so periodic relative-time ticks do not bust `PostItem` memoization. */
const RelativeTime = memo(function RelativeTime({
  ts,
  t,
}: {
  readonly ts: number
  readonly t: SwarmTranslate
}): React.ReactElement {
  const now = useNow()
  return <>{formatRelative(ts, now, t('time.now'))}</>
})

interface PostItemProps {
  readonly post: SwarmBoardPost
  readonly continued: boolean
  readonly flashed: boolean
  readonly query: string
  readonly onMention: (name: string) => void
  readonly onSeq?: (seq: number) => void
  readonly t: SwarmTranslate
}

const EVENT_LABEL_KEY: Record<string, SwarmLocaleKey> = {
  system: 'event.system',
  'model-switch': 'event.modelSwitch',
  kill: 'event.kill',
}

const PostItem = memo(function PostItem({ post, continued, flashed, query, onMention, onSeq, t }: PostItemProps): React.ReactElement {
  if (EVENT_KINDS.has(post.kind)) {
    const labelKey = EVENT_LABEL_KEY[post.kind]
    return (
      <div
        className={cx('sw-event', flashed && 'is-flash')}
        data-kind={post.kind}
        data-seq={post.seq}
        title={`#${post.seq} · ${formatFull(post.timestamp)}`}
      >
        <span className="sw-event-line" />
        <span className="sw-event-body">
          <span className="sw-event-tag">{labelKey ? t(labelKey) : post.kind}</span>
          <span className="sw-event-text">{renderContent(post.content, query, onMention, t, onSeq)}</span>
          <span className="sw-event-time"><RelativeTime ts={post.timestamp} t={t} /></span>
        </span>
        <span className="sw-event-line" />
      </div>
    )
  }

  return (
    <article
      className={cx('sw-post', continued && 'is-continued', flashed && 'is-flash')}
      data-kind={post.kind}
      data-role={post.authorRole}
      data-seq={post.seq}
    >
      <div className="sw-post-gutter">
        {continued
          ? <span className="sw-post-hover-time"><RelativeTime ts={post.timestamp} t={t} /></span>
          : <Avatar name={post.author} role={post.authorRole} size={26} />}
      </div>
      <div className="sw-post-main">
        {!continued && (
          <header className="sw-post-head">
            <span className="sw-post-author" data-role={post.authorRole}>
              {post.authorRole === 'user' ? t('post.you') : post.author}
            </span>
            {post.kind === 'brief' && <span className="sw-tag sw-tag-accent">{t('post.brief')}</span>}
            <time className="sw-post-time" dateTime={new Date(post.timestamp).toISOString()} title={formatFull(post.timestamp)}>
              <RelativeTime ts={post.timestamp} t={t} />
            </time>
            <span className="sw-post-seq">#{post.seq}</span>
          </header>
        )}
        <div className={cx('sw-post-body', post.kind === 'brief' && 'sw-post-brief')}>
          {renderContent(post.content, query, onMention, t, onSeq)}
        </div>
      </div>
    </article>
  )
})

export function BoardFeed(props: BoardFeedProps): React.ReactElement {
  const {
    posts,
    hasEarlier,
    loadingEarlier,
    onLoadEarlier,
    query,
    filterKey,
    onMentionClick,
    onSeqClick,
    highlightSeq,
    unreadAfterSeq,
    emptyHint,
    t = fallbackTranslate,
  } = props
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const atBottomRef = useRef(true)
  const prevRef = useRef<{ first?: number; last?: number; len: number; height: number; key: string }>({ len: 0, height: 0, key: '' })
  const [unseen, setUnseen] = useState(0)

  const scrollToBottom = useCallback((smooth: boolean) => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    atBottomRef.current = true
    setUnseen(0)
  }, [])

  const onScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_THRESHOLD
    atBottomRef.current = atBottom
    if (atBottom) setUnseen(0)
    if (el.scrollTop < 40 && hasEarlier && !loadingEarlier) onLoadEarlier()
  }, [hasEarlier, loadingEarlier, onLoadEarlier])

  useLayoutEffect(() => {
    const el = scrollRef.current
    const prev = prevRef.current
    const first = posts[0]?.seq
    const last = posts[posts.length - 1]?.seq
    if (!el) return

    if (prev.key !== filterKey || prev.len === 0) {
      el.scrollTop = el.scrollHeight
      atBottomRef.current = true
      setUnseen(0)
      requestAnimationFrame(() => { if (atBottomRef.current) el.scrollTop = el.scrollHeight })
    } else if (first !== undefined && prev.first !== undefined && first < prev.first && last === prev.last) {
      el.scrollTop += el.scrollHeight - prev.height
    } else if (last !== undefined && last !== prev.last) {
      const added = posts.filter(p => p.seq > (prev.last ?? -1)).length
      if (atBottomRef.current) {
        el.scrollTo({ top: el.scrollHeight, behavior: added > 8 ? 'auto' : 'smooth' })
      } else {
        setUnseen(n => n + added)
      }
    }
    prevRef.current = { first, last, len: posts.length, height: el.scrollHeight, key: filterKey }
  }, [posts, filterKey])

  useLayoutEffect(() => {
    if (!highlightSeq || !scrollRef.current) return
    const target = scrollRef.current.querySelector<HTMLElement>(`[data-seq="${highlightSeq}"]`)
    if (!target) return
    atBottomRef.current = false
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [highlightSeq, posts])

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      if (atBottomRef.current) el.scrollTop = el.scrollHeight
    })
    ro.observe(el)
    return () => { ro.disconnect() }
  }, [])

  const showUnreadDividerSeq = unreadAfterSeq && unreadAfterSeq > 0
    ? posts.find((p, i) => p.seq > unreadAfterSeq && (i === 0 || posts[i - 1]!.seq <= unreadAfterSeq))?.seq
    : undefined

  return (
    <div className="sw-feed-wrap">
      <div className="sw-feed" ref={scrollRef} onScroll={onScroll} role="region" aria-label={t('board.feed')} tabIndex={0}>
        {hasEarlier && (
          <div className="sw-feed-earlier">
            <button type="button" className="sw-link-btn" disabled={loadingEarlier} onClick={onLoadEarlier}>
              {loadingEarlier ? t('board.loadingEarlier') : t('board.loadEarlier')}
            </button>
          </div>
        )}
        {posts.length === 0 ? (
          <div className="sw-feed-empty">{emptyHint}</div>
        ) : (
          posts.map((post, i) => {
            const prev = posts[i - 1]
            const showDivider = post.seq === showUnreadDividerSeq
            const continued = !showDivider
              && !!prev
              && prev.author === post.author
              && prev.kind === 'message'
              && post.kind === 'message'
              && post.timestamp - prev.timestamp < GROUP_WINDOW_MS
            return (
              <React.Fragment key={post.id}>
                {showDivider && (
                  <div className="sw-unread-divider" role="separator" aria-label={t('board.unreadSeparator')}>
                    <span className="sw-unread-divider-line" />
                    <span className="sw-unread-divider-label">{t('board.new')}</span>
                    <span className="sw-unread-divider-line" />
                  </div>
                )}
                <PostItem
                  post={post}
                  continued={continued}
                  flashed={highlightSeq === post.seq}
                  query={query}
                  onMention={onMentionClick}
                  onSeq={onSeqClick}
                  t={t}
                />
              </React.Fragment>
            )
          })
        )}
      </div>
      <span className="sw-sr-only" role="status" aria-live="polite" aria-atomic="true">
        {unseen > 0 ? t('board.jumpNew', { count: unseen }) : ''}
      </span>
      {unseen > 0 && (
        <button type="button" className="sw-jump" onClick={() => { scrollToBottom(true) }}>
          <Icon.ArrowDown size={12} />
          {t('board.jumpNew', { count: unseen })}
        </button>
      )}
    </div>
  )
}
