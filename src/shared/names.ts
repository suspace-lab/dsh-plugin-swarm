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
 * Extract valid `@mentions` from a message board post.
 * Recognizes `@all`, `@coordinator`, and any `@<name>` matching `knownNames`.
 * Ignores email addresses (preceded by an alphanumeric/word char) and code blocks.
 */
export function extractMentions(text: string, knownNames: ReadonlySet<string>): string[] {
  const cleaned = stripCodeBlocks(text)
  const mentionRe = /(?:^|[^a-zA-Z0-9_.-])@([a-z0-9][a-z0-9_-]{0,23})(?![a-zA-Z0-9_-])/g
  const found: string[] = []
  const seen = new Set<string>()
  let match: RegExpExecArray | null
  while ((match = mentionRe.exec(cleaned)) !== null) {
    const target = match[1]!
    if (seen.has(target)) continue
    if (target === 'all' || target === COORDINATOR_NAME || knownNames.has(target)) {
      seen.add(target)
      found.push(target)
    }
  }
  return found
}

/**
 * Resolve explicit mention targets into concrete non-killed member names,
 * excluding the sender so nobody wakes themselves in an infinite loop.
 */
export function resolveDispatchTargets(
  mentions: readonly string[],
  senderName: string,
  activeMemberNames: readonly string[],
): string[] {
  const activeSet = new Set(activeMemberNames)
  const targets: string[] = []
  const seen = new Set<string>()
  for (const mention of mentions) {
    if (mention === 'all') {
      for (const name of activeMemberNames) {
        if (name !== senderName && !seen.has(name)) {
          seen.add(name)
          targets.push(name)
        }
      }
      continue
    }
    if (mention !== senderName && activeSet.has(mention) && !seen.has(mention)) {
      seen.add(mention)
      targets.push(mention)
    }
  }
  return targets
}
