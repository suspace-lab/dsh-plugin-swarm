import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Avatar, Icon, cx } from './ui.tsx'

export interface ComposerHandle {
  insertMention(name: string): void
  focus(): void
}

export interface ComposerMember {
  readonly name: string
  readonly role: string
}

export interface ComposerProps {
  readonly sessionId: string
  readonly members: readonly ComposerMember[]
  readonly onSend: (content: string) => Promise<boolean>
}

const MAX_HEIGHT = 168
const MENTION_RE = /(^|\s)@([a-z0-9_-]{0,24})$/i

function draftKey(sessionId: string): string {
  return `dsh-swarm-draft:${sessionId}`
}

function readDraft(sessionId: string): string {
  try {
    return globalThis.sessionStorage?.getItem(draftKey(sessionId)) ?? ''
  } catch {
    return ''
  }
}

function writeDraft(sessionId: string, value: string): void {
  try {
    if (value.trim()) globalThis.sessionStorage?.setItem(draftKey(sessionId), value)
    else globalThis.sessionStorage?.removeItem(draftKey(sessionId))
  } catch {
    /* storage unavailable */
  }
}

export const Composer = forwardRef<ComposerHandle, ComposerProps>(function Composer(
  { sessionId, members, onSend },
  ref,
) {
  const [draft, setDraft] = useState(() => readDraft(sessionId))
  const [sending, setSending] = useState(false)
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [activeIdx, setActiveIdx] = useState(0)
  const taRef = useRef<HTMLTextAreaElement | null>(null)
  /** Set when Enter was consumed (send / pick mention) so a late line-break input can be ignored. */
  const enterConsumedRef = useRef(false)

  useEffect(() => { setDraft(readDraft(sessionId)) }, [sessionId])
  useEffect(() => { writeDraft(sessionId, draft) }, [sessionId, draft])

  // Auto-grow
  useLayoutEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${Math.min(MAX_HEIGHT, ta.scrollHeight)}px`
  }, [draft])

  const candidates = useMemo(() => {
    if (mentionQuery === null) return []
    const q = mentionQuery.toLowerCase()
    const all: ComposerMember[] = [{ name: 'all', role: 'all' }, ...members]
    return all.filter(m => m.name.startsWith(q)).slice(0, 8)
  }, [mentionQuery, members])

  const syncMention = useCallback((value: string, caret: number) => {
    const m = MENTION_RE.exec(value.slice(0, caret))
    setMentionQuery(m ? (m[2] ?? '') : null)
    setActiveIdx(0)
  }, [])

  const applyMention = useCallback((name: string) => {
    const ta = taRef.current
    const caret = ta?.selectionStart ?? draft.length
    const before = draft.slice(0, caret)
    const after = draft.slice(caret)
    const m = MENTION_RE.exec(before)
    const start = m ? before.length - (m[2]?.length ?? 0) - 1 : caret
    const insert = `@${name} `
    const next = draft.slice(0, start) + insert + after.replace(/^\s+/, '')
    setDraft(next)
    setMentionQuery(null)
    requestAnimationFrame(() => {
      const pos = start + insert.length
      taRef.current?.focus()
      taRef.current?.setSelectionRange(pos, pos)
    })
  }, [draft])

  useImperativeHandle(ref, () => ({
    insertMention(name: string) {
      setDraft(prev => {
        if (prev.includes(`@${name} `) || prev.endsWith(`@${name}`)) return prev
        const prefix = prev.length === 0 || /\s$/.test(prev) ? prev : `${prev} `
        return `${prefix}@${name} `
      })
      requestAnimationFrame(() => {
        const ta = taRef.current
        if (!ta) return
        ta.focus()
        ta.setSelectionRange(ta.value.length, ta.value.length)
      })
    },
    focus() { taRef.current?.focus() },
  }), [])

  const send = useCallback(async () => {
    const content = draft.trim()
    if (!content || sending) return
    setSending(true)
    setDraft('') // optimistic clear
    setMentionQuery(null)
    const ok = await onSend(content)
    // Restore on failure; otherwise drop any stray whitespace (e.g. a leaked Enter).
    setDraft(prev => (ok ? (prev.trim() ? prev : '') : (prev.trim() ? prev : content)))
    setSending(false)
    taRef.current?.focus()
  }, [draft, sending, onSend])

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    enterConsumedRef.current = false
    if (candidates.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => (i + 1) % candidates.length); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx(i => (i - 1 + candidates.length) % candidates.length); return }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        enterConsumedRef.current = e.key === 'Enter'
        const pick = candidates[activeIdx] ?? candidates[0]
        if (pick) applyMention(pick.name)
        return
      }
      if (e.key === 'Escape') { e.preventDefault(); setMentionQuery(null); return }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      enterConsumedRef.current = true
      void send()
    }
  }

  const canSend = draft.trim().length > 0 && !sending

  /** Toolbar "@" button: insert an @ at the caret and open the member picker. */
  const startMention = (): void => {
    const ta = taRef.current
    const caret = ta?.selectionStart ?? draft.length
    const before = draft.slice(0, caret)
    const lead = before.length === 0 || /\s$/.test(before) ? '@' : ' @'
    const next = before + lead + draft.slice(caret)
    const pos = caret + lead.length
    setDraft(next)
    setMentionQuery('')
    setActiveIdx(0)
    requestAnimationFrame(() => {
      taRef.current?.focus()
      taRef.current?.setSelectionRange(pos, pos)
    })
  }

  return (
    <div className="sw-composer">
      {candidates.length > 0 && (
        <div className="sw-mention-menu" role="listbox">
          {candidates.map((c, i) => (
            <button
              key={c.name}
              type="button"
              role="option"
              aria-selected={i === activeIdx}
              className={cx('sw-mention-item', i === activeIdx && 'is-active')}
              onMouseDown={e => { e.preventDefault(); applyMention(c.name) }}
              onMouseEnter={() => { setActiveIdx(i) }}
            >
              {c.name === 'all'
                ? <span className="sw-avatar sw-avatar-all" style={{ width: 18, height: 18 }}><Icon.At size={11} /></span>
                : <Avatar name={c.name} role={c.role} size={18} />}
              <span className="sw-mention-name">@{c.name}</span>
              <span className="sw-mention-role">{c.name === 'all' ? 'everyone' : c.role}</span>
            </button>
          ))}
        </div>
      )}
      <div
        className={cx('sw-composer-box', sending && 'is-sending')}
        onMouseDown={e => {
          // Clicking the card's padding focuses the editor instead of blurring it.
          if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('sw-composer-bar')) {
            e.preventDefault()
            taRef.current?.focus()
          }
        }}
      >
        <textarea
          ref={taRef}
          className="sw-composer-input"
          rows={1}
          placeholder="Message the board…"
          value={draft}
          onChange={e => {
            const inputType = (e.nativeEvent as InputEvent).inputType
            if (enterConsumedRef.current && (inputType === 'insertLineBreak' || inputType === 'insertParagraph')) {
              enterConsumedRef.current = false
              return // Enter was already handled as send / mention pick
            }
            if (sending && !e.target.value.trim()) return
            setDraft(e.target.value)
            syncMention(e.target.value, e.target.selectionStart ?? e.target.value.length)
          }}
          onClick={e => { syncMention(e.currentTarget.value, e.currentTarget.selectionStart ?? 0) }}
          onBlur={() => { setTimeout(() => { setMentionQuery(null) }, 120) }}
          onKeyDown={onKeyDown}
        />
        <div className="sw-composer-bar">
          <button
            type="button"
            className="sw-composer-tool"
            title="Mention a member"
            aria-label="Mention a member"
            onMouseDown={e => { e.preventDefault() }}
            onClick={startMention}
          >
            <Icon.At size={14} />
          </button>
          <span className="sw-composer-hint">
            <kbd>↵</kbd> send <span className="sw-dot">·</span> <kbd>⇧↵</kbd> newline
          </span>
          <button
            type="button"
            className="sw-send"
            disabled={!canSend}
            onClick={() => { void send() }}
            title="Send (Enter)"
            aria-label="Send"
          >
            {sending ? <span className="sw-send-spinner" /> : <Icon.Send size={13} />}
          </button>
        </div>
      </div>
    </div>
  )
})
