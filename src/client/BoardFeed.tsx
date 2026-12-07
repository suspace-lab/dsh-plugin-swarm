import React, { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { SwarmBoardPost } from '../shared/types.ts'
import { Avatar, Icon, cx, formatFull, formatRelative } from './ui.tsx'

export interface BoardFeedProps {
  readonly posts: readonly SwarmBoardPost[]
  readonly hasEarlier: boolean
  readonly loadingEarlier: boolean
  readonly onLoadEarlier: () => void
  readonly query: string
  readonly filterKey: string
  readonly now: number
  readonly onMentionClick: (name: string) => void
  readonly emptyHint: React.ReactNode
}

const GROUP_WINDOW_MS = 5 * 60_000
const BOTTOM_THRESHOLD = 56
const MENTION_SPLIT = /(@[a-z0-9][a-z0-9_-]{0,23})/gi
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

function renderContent(content: string, query: string, onMention: (name: string) => void): React.ReactNode {
  const parts = content.split(MENTION_SPLIT)
  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      const name = part.slice(1).toLowerCase()
      return (
        <button
          key={idx}
          type="button"
          className="sw-mention"
          onClick={() => { if (name !== 'all') onMention(name) }}
          title={name === 'all' ? 'Everyone' : `Filter by @${name}`}
        >
          {highlight(part, query, String(idx))}
        </button>
      )
    }
    return <React.Fragment key={idx}>{highlight(part, query, String(idx))}</React.Fragment>
  })
}

interface PostItemProps {
  readonly post: SwarmBoardPost
  readonly continued: boolean
  readonly query: string
  readonly now: number
  readonly onMention: (name: string) => void
}

const EVENT_LABEL: Record<string, string> = {
  system: 'System',
  'model-switch': 'Model',
  kill: 'Killed',
}

const PostItem = memo(function PostItem({ post, continued, query, now, onMention }: PostItemProps): React.ReactElement {
  if (EVENT_KINDS.has(post.kind)) {
    return (
      <div className="sw-event" data-kind={post.kind} title={`#${post.seq} · ${formatFull(post.timestamp)}`}>
        <span className="sw-event-line" />
        <span className="sw-event-body">
          <span className="sw-event-tag">{EVENT_LABEL[post.kind] ?? post.kind}</span>
          <span className="sw-event-text">{renderContent(post.content, query, onMention)}</span>
          <span className="sw-event-time">{formatRelative(post.timestamp, now)}</span>
        </span>
        <span className="sw-event-line" />
      </div>
    )
  }

  return (
    <article
      className={cx('sw-post', continued && 'is-continued')}
      data-kind={post.kind}
      data-role={post.authorRole}
    >
      <div className="sw-post-gutter">
        {continued
          ? <span className="sw-post-hover-time">{formatRelative(post.timestamp, now)}</span>
          : <Avatar name={post.author} role={post.authorRole} size={26} />}
      </div>
      <div className="sw-post-main">
        {!continued && (
          <header className="sw-post-head">
            <span className="sw-post-author" data-role={post.authorRole}>
              {post.authorRole === 'user' ? 'You' : post.author}
            </span>
            {post.kind === 'brief' && <span className="sw-tag sw-tag-accent">brief</span>}
            <time className="sw-post-time" dateTime={new Date(post.timestamp).toISOString()} title={formatFull(post.timestamp)}>
              {formatRelative(post.timestamp, now)}
            </time>
            <span className="sw-post-seq">#{post.seq}</span>
          </header>
        )}
        <div className={cx('sw-post-body', post.kind === 'brief' && 'sw-post-brief')}>
          {renderContent(post.content, query, onMention)}
        </div>
      </div>
    </article>
  )
})

export function BoardFeed(props: BoardFeedProps): React.ReactElement {
  const { posts, hasEarlier, loadingEarlier, onLoadEarlier, query, filterKey, now, onMentionClick, emptyHint } = props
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
      // New filter / first paint → jump to latest.
      el.scrollTop = el.scrollHeight
      atBottomRef.current = true
      setUnseen(0)
      // Re-pin after sibling layout (e.g. a restored multi-line draft) settles.
      requestAnimationFrame(() => { if (atBottomRef.current) el.scrollTop = el.scrollHeight })
    } else if (first !== undefined && prev.first !== undefined && first < prev.first && last === prev.last) {
      // Older history prepended → keep the viewport anchored.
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

  // Stay pinned to the latest message when the feed's viewport shrinks or grows
  // (e.g. the composer auto-grows while typing a multi-line message).
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      if (atBottomRef.current) el.scrollTop = el.scrollHeight
    })
    ro.observe(el)
    return () => { ro.disconnect() }
  }, [])

  return (
    <div className="sw-feed-wrap">
      <div className="sw-feed" ref={scrollRef} onScroll={onScroll}>
        {hasEarlier && (
          <div className="sw-feed-earlier">
            <button type="button" className="sw-link-btn" disabled={loadingEarlier} onClick={onLoadEarlier}>
              {loadingEarlier ? 'Loading…' : 'Load earlier messages'}
            </button>
          </div>
        )}
        {posts.length === 0 ? (
          <div className="sw-feed-empty">{emptyHint}</div>
        ) : (
          posts.map((post, i) => {
            const prev = posts[i - 1]
            const continued = !!prev
              && prev.author === post.author
              && prev.kind === 'message'
              && post.kind === 'message'
              && post.timestamp - prev.timestamp < GROUP_WINDOW_MS
            return (
              <PostItem
                key={post.id}
                post={post}
                continued={continued}
                query={query}
                now={now}
                onMention={onMentionClick}
              />
            )
          })
        )}
      </div>
      {unseen > 0 && (
        <button type="button" className="sw-jump" onClick={() => { scrollToBottom(true) }}>
          <Icon.ArrowDown size={12} />
          {unseen} new
        </button>
      )}
    </div>
  )
}
