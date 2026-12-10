/**
 * Worker roster name validation, shard naming, and @mention extraction.
 * Follows Antigravity Swarm naming conventions closely.
 */

export const COORDINATOR_NAME = 'coordinator'
export const RESERVED_NAMES = new Set(['all', 'user', 'system', 'lead', 'coordinator'])

const WORKER_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/

export function validateWorkerName(name: string): { ok: true } | { ok: false; error: string } {
  const trimmed = name.trim()
  if (trimmed !== name) {
    return { ok: false, error: `Worker name ${JSON.stringify(name)} must not have leading or trailing whitespace.` }
  }
  if (!WORKER_NAME_RE.test(name)) {
    return {
      ok: false,
      error: `Invalid worker name ${JSON.stringify(name)}: must be 1–24 chars of lowercase a-z, 0-9, '-', '_', starting with a letter or digit.`,
    }
  }
  if (RESERVED_NAMES.has(name) || name.startsWith('coordinator-')) {
    return {
      ok: false,
      error: `Reserved worker name ${JSON.stringify(name)}: cannot use "all", "user", "system", "lead", "coordinator", or "coordinator-*".`,
    }
  }
  return { ok: true }
}

/**
 * Expand a single name or base name + count into concrete roster names (`<base>-1` .. `<base>-<count>`).
 * Validates every generated name against the 24-character limit and reserved rules.
 */
export function expandRosterNames(
  baseName: string,
  count?: number,
  tasks?: readonly string[],
): { ok: true; names: string[] } | { ok: false; error: string } {
  if (count !== undefined && tasks !== undefined) {
    return { ok: false, error: 'Specify either `n` or `tasks`, not both.' }
  }
  if (tasks !== undefined) {
    if (tasks.length === 0) {
      return { ok: false, error: '`tasks` must contain at least one target.' }
    }
    const names: string[] = []
    for (let i = 1; i <= tasks.length; i += 1) {
      const candidate = `${baseName}-${i}`
      const check = validateWorkerName(candidate)
      if (!check.ok) return check
      names.push(candidate)
    }
    return { ok: true, names }
  }
  if (count !== undefined) {
    if (!Number.isInteger(count) || count < 1) {
      return { ok: false, error: '`n` must be a positive integer.' }
    }
    if (count === 1) {
      const check = validateWorkerName(baseName)
      return check.ok ? { ok: true, names: [baseName] } : check
    }
    const names: string[] = []
    for (let i = 1; i <= count; i += 1) {
      const candidate = `${baseName}-${i}`
      const check = validateWorkerName(candidate)
      if (!check.ok) return check
      names.push(candidate)
    }
    return { ok: true, names }
  }
  const check = validateWorkerName(baseName)
  return check.ok ? { ok: true, names: [baseName] } : check
}

/**
 * Strip fenced code blocks and inline code spans before scanning for `@mentions`,
 * so code examples (`@decorator`, `user@host`) do not trigger unintended agent wakeups.
 */
function stripCodeBlocks(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
}

/**
 * Check whether a mention token matches a concrete member name, either
 * directly (`@parser` -> `parser`) or via numbered shard group prefix
 * (`@parser` -> `parser-1`, `parser-2`, ...), mirroring Antigravity's `named()`.
 */
export function matchesRosterName(mention: string, memberName: string): boolean {
  const lowerMention = mention.toLowerCase()
  const lowerMember = memberName.toLowerCase()
  if (lowerMember === lowerMention) return true
  const shard = lowerMember.match(/^(.+)-\d+$/)
  return shard ? shard[1] === lowerMention : false
}

/**
 * Resolve a target name for lifecycle operations such as `kill`:
 * exact live member match first; otherwise expand `<name>-<digits>` shard group
 * in numeric order (e.g. `parser` -> `['parser-1', 'parser-2']`).
 */
export function resolveGroupTargets(
  targetName: string,
  activeMemberNames: readonly string[],
): string[] {
  const trimmed = targetName.trim().toLowerCase()
  if (!trimmed) return []
  const exact = activeMemberNames.find(name => name.toLowerCase() === trimmed)
  if (exact) return [exact]
  const prefix = `${trimmed}-`
  const matched = activeMemberNames
    .filter((name) => {
      const lower = name.toLowerCase()
      if (!lower.startsWith(prefix)) return false
      return /^\d+$/.test(lower.slice(prefix.length))
    })
    .sort((a, b) => {
      const numA = Number(a.slice(prefix.length))
      const numB = Number(b.slice(prefix.length))
      return numA - numB
    })
  return matched
}

/**
 * Extract valid `@mentions` from a message board post.
 * Recognizes `@all`, `@coordinator`, exact `@<name>` in `knownNames`,
 * and shard group prefixes (`@parser` when `parser-1` is in `knownNames`).
 * Matching is case-insensitive and ignores email addresses and code blocks.
 */
export function extractMentions(text: string, knownNames: ReadonlySet<string>): string[] {
  const cleaned = stripCodeBlocks(text)
  const mentionRe = /(?:^|[^a-zA-Z0-9_.-])@([a-zA-Z0-9][a-zA-Z0-9_-]{0,23})(?![a-zA-Z0-9_-])/g
  const lowerKnown = new Set<string>()
  const groupPrefixes = new Set<string>()
  for (const name of knownNames) {
    const lower = name.toLowerCase()
    lowerKnown.add(lower)
    const shard = lower.match(/^(.+)-\d+$/)
    if (shard?.[1]) groupPrefixes.add(shard[1])
  }

  const found: string[] = []
  const seen = new Set<string>()
  let match: RegExpExecArray | null
  while ((match = mentionRe.exec(cleaned)) !== null) {
    const target = match[1]!.toLowerCase()
    if (seen.has(target)) continue
    if (
      target === 'all'
      || target === COORDINATOR_NAME
      || lowerKnown.has(target)
      || groupPrefixes.has(target)
    ) {
      seen.add(target)
      found.push(target)
    }
  }
  return found
}

/**
 * Resolve explicit mention targets into concrete non-killed member names,
 * supporting `@all` and numbered shard group prefixes (`@parser` -> `parser-1..k`),
 * excluding the sender so nobody wakes themselves in an infinite loop.
 */
export function resolveDispatchTargets(
  mentions: readonly string[],
  senderName: string,
  activeMemberNames: readonly string[],
  options: { readonly excludeFromAll?: ReadonlySet<string> } = {},
): string[] {
  const lowerSender = senderName.toLowerCase()
  const targets: string[] = []
  const seen = new Set<string>()
  for (const mention of mentions) {
    const lowerMention = mention.toLowerCase()
    if (lowerMention === 'all') {
      for (const name of activeMemberNames) {
        if (options.excludeFromAll?.has(name)) continue
        if (name.toLowerCase() !== lowerSender && !seen.has(name)) {
          seen.add(name)
          targets.push(name)
        }
      }
      continue
    }
    for (const name of activeMemberNames) {
      if (name.toLowerCase() === lowerSender || seen.has(name)) continue
      if (matchesRosterName(lowerMention, name)) {
        seen.add(name)
        targets.push(name)
      }
    }
  }
  return targets
}

/**
 * Check whether a board post begins with a `[done]` completion marker
 * (optionally preceded by one or more `@mention` tokens or markdown emphasis, e.g. `@coordinator [done] ...`).
 */
export function isDonePost(content: string): boolean {
  return /^(?:\s*(?:@[a-zA-Z0-9][a-zA-Z0-9_-]{0,23}|[*_~]+))*\s*\[done\](?:$|[\s*_~:.,;!?-]|[^\x00-\x7F])/i.test(content)
}

/**
 * Check whether a coordinator board post is a swarm wrap-up `[done]` summary.
 * Accepts `[done] ...`, markdown-emphasized `**[done]** ...`, and `@all [done] ...`,
 * while rejecting worker assignments that merely mention `[done]` in instructions.
 */
export function isCoordinatorDonePost(content: string): boolean {
  return /^(?:\s*(?:@all\b|[*_~]+))*\s*\[done\](?:$|[\s*_~:.,;!?-]|[^\x00-\x7F])/i.test(content)
}

/**
 * Pick an unused replacement roster name derived from `originalName`
 * (e.g. `coder` -> `coder-2`, `coder-2` -> `coder-3`), respecting the
 * 24-character limit and killed-name immutability.
 */
export function suggestReplacementName(originalName: string, usedNames: ReadonlySet<string>): string {
  const lowerUsed = new Set<string>()
  for (const name of usedNames) lowerUsed.add(name.toLowerCase())

  const match = originalName.trim().toLowerCase().match(/^(.+?)(?:-(\d+))?$/)
  const rawBase = match?.[1] || 'worker'
  const startNum = match?.[2] ? Math.max(2, Number(match[2]) + 1) : 2

  for (let num = startNum; num < startNum + 1000; num += 1) {
    const suffix = `-${num}`
    const maxBaseLen = Math.max(1, 24 - suffix.length)
    const base = rawBase.slice(0, maxBaseLen).replace(/[-_]+$/, '') || 'w'
    const candidate = `${base}${suffix}`
    if (!lowerUsed.has(candidate) && validateWorkerName(candidate).ok) {
      return candidate
    }
  }

  // Fallback guaranteed unique within 24 chars.
  for (let i = 1; i < 10_000; i += 1) {
    const candidate = `w-${i}`
    if (!lowerUsed.has(candidate)) return candidate
  }
  return `w-${Date.now().toString(36).slice(-6)}`
}
