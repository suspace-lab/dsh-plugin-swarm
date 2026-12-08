import React from 'react'
import type { SwarmMemberState } from '../shared/types.ts'

/* ----------------------------------------------------------------------------
 * Inline icon set (no runtime deps; stroke inherits currentColor).
 * ------------------------------------------------------------------------- */

type IconProps = { readonly size?: number; readonly className?: string }

function Svg({ size = 14, className, children }: IconProps & { readonly children: React.ReactNode }): React.ReactElement {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export const Icon = {
  Plus: (p: IconProps) => <Svg {...p}><path d="M8 3.5v9M3.5 8h9" /></Svg>,
  Refresh: (p: IconProps) => <Svg {...p}><path d="M13 8a5 5 0 1 1-1.46-3.54" /><path d="M13 3v2.5h-2.5" /></Svg>,
  Send: (p: IconProps) => <Svg {...p}><path d="M14 2 7.2 8.8" /><path d="M14 2 9.6 14l-2.4-5.2L2 6.4z" /></Svg>,
  Search: (p: IconProps) => <Svg {...p}><circle cx="7" cy="7" r="4.25" /><path d="m10.2 10.2 3.3 3.3" /></Svg>,
  X: (p: IconProps) => <Svg {...p}><path d="m4 4 8 8M12 4l-8 8" /></Svg>,
  At: (p: IconProps) => <Svg {...p}><circle cx="8" cy="8" r="2.5" /><path d="M10.5 8v1a1.75 1.75 0 0 0 3.5 0V8a6 6 0 1 0-2.4 4.8" /></Svg>,
  Play: (p: IconProps) => <Svg {...p}><path d="M5 3.5 12.5 8 5 12.5z" /></Svg>,
  Stop: (p: IconProps) => <Svg {...p}><rect x="4.5" y="4.5" width="7" height="7" rx="1.2" /></Svg>,
  Trash: (p: IconProps) => <Svg {...p}><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" /></Svg>,
  Chevron: (p: IconProps) => <Svg {...p}><path d="m4.5 6 3.5 3.5L11.5 6" /></Svg>,
  ArrowDown: (p: IconProps) => <Svg {...p}><path d="M8 3v10M4 9l4 4 4-4" /></Svg>,
  Cpu: (p: IconProps) => <Svg {...p}><rect x="4" y="4" width="8" height="8" rx="1.5" /><path d="M6.5 1.8v2.2M9.5 1.8v2.2M6.5 12v2.2M9.5 12v2.2M1.8 6.5H4M1.8 9.5H4M12 6.5h2.2M12 9.5h2.2" /></Svg>,
  Branch: (p: IconProps) => <Svg {...p}><circle cx="4.5" cy="3.5" r="1.5" /><circle cx="4.5" cy="12.5" r="1.5" /><circle cx="11.5" cy="5.5" r="1.5" /><path d="M4.5 5v6M11.5 7c0 2.5-3 2.5-7 4" /></Svg>,
  Alert: (p: IconProps) => <Svg {...p}><path d="M8 2 14.5 13.5h-13z" /><path d="M8 6.5v3M8 11.6v.1" /></Svg>,
  Filter: (p: IconProps) => <Svg {...p}><path d="M2.5 3.5h11L9.2 8.6v3.9l-2.4 1V8.6z" /></Svg>,
  Edit: (p: IconProps) => <Svg {...p}><path d="M11.2 2.8a1.5 1.5 0 0 1 2.1 2.1L5.8 12.4 3 13l.6-2.8z" /></Svg>,
  Bolt: (p: IconProps) => <Svg {...p}><path d="M9 1.8 3.5 9h4.2L7 14.2 12.5 7H8.3z" /></Svg>,
  Swarm: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="8" cy="4" r="1.8" />
      <circle cx="3.8" cy="11.2" r="1.8" />
      <circle cx="12.2" cy="11.2" r="1.8" />
      <path d="M7 5.6 4.8 9.6M9 5.6l2.2 4M5.6 11.2h4.8" />
    </Svg>
  ),
}

export const DEFAULT_REASONING_EFFORTS: readonly string[] = [
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]

export function resolveEffortOptions(
  modelDisplay: string | undefined,
  models: readonly { readonly display: string; readonly reasoningEfforts?: readonly string[] }[],
): readonly string[] {
  if (modelDisplay) {
    const matched = models.find(m => m.display === modelDisplay)
    if (matched?.reasoningEfforts !== undefined) {
      return matched.reasoningEfforts
    }
  }
  return DEFAULT_REASONING_EFFORTS
}

/* ----------------------------------------------------------------------------
 * Identity helpers
 * ------------------------------------------------------------------------- */

function hashHue(name: string): number {
  let h = 0
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return h % 360
}

/** Stable per-member hue; coordinator & user use semantic colours. */
export function memberHue(name: string, role?: string): number {
  if (role === 'coordinator' || name === 'coordinator') return 230
  if (role === 'user' || name === 'user') return 152
  if (role === 'system' || name === 'system') return -1
  return hashHue(name)
}

function initials(name: string): string {
  const parts = name.split(/[-_]+/).filter(Boolean)
  if (parts.length >= 2) {
    const a = parts[0]![0] ?? ''
    const last = parts[parts.length - 1]!
    const b = /^\d+$/.test(last) ? last.slice(0, 2) : last[0] ?? ''
    return (a + b).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

export function Avatar(props: {
  readonly name: string
  readonly role?: string
  readonly state?: SwarmMemberState
  readonly size?: number
}): React.ReactElement {
  const { name, role, state, size = 26 } = props
  const hue = memberHue(name, role)
  const style = {
    width: size,
    height: size,
    fontSize: Math.round(size * 0.38),
    '--sw-hue': hue < 0 ? 0 : hue,
  } as React.CSSProperties
  return (
    <span className="sw-avatar" data-neutral={hue < 0 ? 'true' : undefined} style={style}>
      {role === 'user' || name === 'user' ? 'You' : initials(name)}
      {state && <span className="sw-status" data-state={state} />}
    </span>
  )
}

/* ----------------------------------------------------------------------------
 * Formatting
 * ------------------------------------------------------------------------- */

export function formatClock(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

export function formatFull(ts: number): string {
  try {
    return new Date(ts).toLocaleString()
  } catch {
    return ''
  }
}

export function formatRelative(ts: number, now: number, nowLabel = 'now'): string {
  const diff = Math.max(0, now - ts)
  if (diff < 45_000) return nowLabel
  const min = Math.round(diff / 60_000)
  if (min < 60) return `${min}m`
  const hr = Math.round(min / 60)
  if (hr < 24) return `${hr}h`
  return formatClock(ts)
}

export const STATE_LABEL: Record<SwarmMemberState, string> = {
  working: 'Working',
  waiting: 'Idle',
  stopped: 'Stopped',
  killed: 'Killed',
}

export const WORKER_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/
const RESERVED = new Set(['all', 'user', 'system', 'lead', 'coordinator'])

export function workerNameError(name: string): string | null {
  if (!name) return null
  if (!WORKER_NAME_RE.test(name)) return '1–24 chars: a-z, 0-9, - or _, starting with a letter/digit'
  if (RESERVED.has(name) || name.startsWith('coordinator-')) return `"${name}" is reserved`
  return null
}

export function cx(...classes: ReadonlyArray<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ')
}
