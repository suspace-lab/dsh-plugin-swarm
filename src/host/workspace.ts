/**
 * Workspace isolation manager for Swarm workers.
 *
 * - `inherit`: shares the parent working directory (read-only researchers / reviewers).
 * - `share`:   creates a `git worktree` sharing the parent repository's `.git` object store
 *              (fast, low disk usage, isolated working tree & branch for concurrent edits/builds).
 * - `branch`:  creates a full independent `git clone --local` with its own `.git` directory.
 */

import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { appendFile, lstat, mkdir, readdir, readFile, rm, rmdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import type { SwarmWorkspaceMode } from '../shared/types.ts'

const execFileAsync = promisify(execFile)

const GIT_TIMEOUT_MS = 60_000
const GIT_SAFE_CONFIG_ARGS = [
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'core.fsmonitor=false',
] as const

/** Repo-relative directory for isolated Swarm worktrees/clones (keeps workers inside DSH's `workspace-write` sandbox). */
export const REPO_WORKTREE_REL_DIR = '.agents/swarm-worktrees'

export interface ProvisionedWorkspace {
  readonly mode: SwarmWorkspaceMode
  /** Working directory for the worker (preserving any repo subdirectory offset). */
  readonly workspacePath: string
  /** Root directory of the provisioned worktree or clone (used for cleanup on kill). */
  readonly provisionedRoot?: string
  /** Parent Git repository root (used for sandbox registration and safety checks). */
  readonly repoRoot?: string
  /** Git branch created for this worker, when `share` or `branch`. */
  readonly gitBranch?: string
}

export interface WorkspaceSafetyReport {
  readonly safe: boolean
  readonly exists: boolean
  readonly dirtyFiles: number
  readonly unmergedCommits: number
  readonly reason?: string
}

export interface SkippedOrphanWorkspace {
  readonly path: string
  readonly reason: string
  readonly branch?: string
}

export interface OrphanWorkspaceCleanupResult {
  readonly removed: readonly string[]
  readonly skipped: readonly SkippedOrphanWorkspace[]
  readonly failed: readonly string[]
}

async function runGit(args: readonly string[], cwd: string, timeoutMs = GIT_TIMEOUT_MS): Promise<string> {
  const { stdout } = await execFileAsync('git', [...GIT_SAFE_CONFIG_ARGS, ...args], {
    cwd,
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
  })
  return stdout.trim()
}

export async function findGitRepoRoot(cwd: string): Promise<string | undefined> {
  try {
    const top = await runGit(['rev-parse', '--show-toplevel'], cwd)
    return top === '' ? undefined : top
  } catch {
    return undefined
  }
}

export function isSameOrWithinPath(baseDir: string, targetPath: string): boolean {
  const resolvedBase = resolve(baseDir)
  const resolvedTarget = resolve(targetPath)
  const rel = relative(resolvedBase, resolvedTarget)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function isStrictlyWithinPath(baseDir: string, targetPath: string): boolean {
  const resolvedBase = resolve(baseDir)
  const resolvedTarget = resolve(targetPath)
  const rel = relative(resolvedBase, resolvedTarget)
  return rel !== '' && rel !== '.' && !rel.startsWith('..') && !isAbsolute(rel)
}

function sanitizeSegment(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 32) || 'swarm'
}

/** Reject path traversal or git flag injection independently of upstream callers. */
function assertSafeWorkerSegment(workerName: string): string {
  const trimmed = workerName.trim()
  if (
    !trimmed
    || trimmed.startsWith('-')
    || trimmed === '.'
    || trimmed === '..'
    || /[\\/:]/.test(trimmed)
    || trimmed.includes('..')
  ) {
    throw new Error(`Invalid worker name ${JSON.stringify(workerName)} for workspace provisioning.`)
  }
  return trimmed
}

function assertPathWithinBase(baseDir: string, targetPath: string): void {
  const resolvedBase = resolve(baseDir)
  const resolvedTarget = resolve(targetPath)
  if (!isStrictlyWithinPath(resolvedBase, resolvedTarget)) {
    throw new Error(`Resolved workspace path "${resolvedTarget}" escapes base directory "${resolvedBase}".`)
  }
}

/** Repo-local isolated workspace root (`<repoRoot>/.agents/swarm-worktrees`). */
export function repoWorkspaceBaseDir(repoRoot: string): string {
  return join(repoRoot, '.agents', 'swarm-worktrees')
}

/** Legacy external workspace root (`$DSH_HOME/swarm-workspaces` or `~/.dsh/swarm-workspaces`) from <= v0.3.7. */
export function legacyWorkspaceBaseDir(): string {
  const dshHome = process.env.DSH_HOME?.trim()
  if (dshHome) return join(dshHome, 'swarm-workspaces')
  return join(homedir(), '.dsh', 'swarm-workspaces')
}

/**
 * Default isolated workspace base directory.
 * When `repoRoot` is provided, returns the sandbox-native repo-local pool
 * (`<repoRoot>/.agents/swarm-worktrees`); otherwise returns the legacy global path.
 */
export function defaultWorkspaceBaseDir(repoRoot?: string): string {
  if (repoRoot) return repoWorkspaceBaseDir(repoRoot)
  return legacyWorkspaceBaseDir()
}

function resolveConfiguredBaseDir(repoRoot: string, workspaceRootDir?: string): string {
  const trimmed = workspaceRootDir?.trim()
  if (!trimmed) return repoWorkspaceBaseDir(repoRoot)
  return isAbsolute(trimmed) ? resolve(trimmed) : resolve(repoRoot, trimmed)
}

/**
 * Ensure a repo-internal workspace pool directory is excluded via `<git-common-dir>/info/exclude`
 * so isolated worktrees/clones never dirty `git status` or touch tracked `.gitignore` files.
 */
export async function ensureGitInfoExclude(repoRoot: string, baseDir: string): Promise<void> {
  if (!isStrictlyWithinPath(repoRoot, baseDir)) return
  const relPosix = relative(resolve(repoRoot), resolve(baseDir))
    .split(sep)
    .join('/')
    .replace(/\/+$/, '')
  if (!relPosix) return
  const anchoredPattern = `/${relPosix}/`
  const unanchoredPattern = `${relPosix}/`

  try {
    const rawCommonDir = await runGit(['rev-parse', '--git-common-dir'], repoRoot)
    if (!rawCommonDir) return
    const commonDir = resolve(repoRoot, rawCommonDir)
    const infoDir = join(commonDir, 'info')
    const excludeFile = join(infoDir, 'exclude')
    const existing = await readFile(excludeFile, 'utf8').catch(() => '')
    const lines = existing.split(/\r?\n/).map(line => line.trim())
    if (lines.includes(anchoredPattern) || lines.includes(unanchoredPattern) || lines.includes(relPosix)) {
      return
    }
    await mkdir(infoDir, { recursive: true })
    const prefix = existing.length === 0 || existing.endsWith('\n') ? '' : '\n'
    const entry = `${prefix}# Managed by dsh-plugin-swarm (isolated worker workspaces)\n${anchoredPattern}\n`
    await appendFile(excludeFile, entry, 'utf8')
  } catch {
    // Best-effort: do not block workspace provisioning if git info/exclude is read-only.
  }
}

async function detectIsolatedWorkspaceMode(candidateRoot: string): Promise<'share' | 'branch' | undefined> {
  try {
    const stat = await lstat(join(candidateRoot, '.git'))
    if (stat.isFile()) return 'share'
    if (stat.isDirectory()) return 'branch'
    return undefined
  } catch {
    return undefined
  }
}

async function removeEmptyDir(dir: string): Promise<void> {
  const remaining = await readdir(dir).catch(() => null)
  if (remaining && remaining.length === 0) {
    await rmdir(dir).catch(() => undefined)
  }
}

async function pruneEmptyWorkspaceAncestors(targetRoot: string, repoRoot: string | undefined): Promise<void> {
  const sessionDir = dirname(targetRoot)
  await removeEmptyDir(sessionDir)
  if (!repoRoot) return
  const poolRoot = resolve(repoWorkspaceBaseDir(repoRoot))
  const agentsDir = resolve(repoRoot, '.agents')
  const baseDir = resolve(dirname(sessionDir))
  if (baseDir === poolRoot) {
    await removeEmptyDir(poolRoot)
    await removeEmptyDir(agentsDir)
  }
}

/**
 * Resolve the isolated worktree/clone root without ever falling back to or walking up into
 * the parent repository when a repo-local workspace is missing its own `.git` entry.
 */
async function resolveIsolatedWorkerRoot(workspacePath: string, repoRoot: string | undefined): Promise<string> {
  const resolvedWorkspace = resolve(workspacePath)
  const found = await findGitRepoRoot(resolvedWorkspace)
  if (!found) return resolvedWorkspace
  const resolvedFound = resolve(found)
  if (repoRoot && isSameOrWithinPath(resolvedFound, resolve(repoRoot))) {
    return resolvedWorkspace
  }
  return resolvedFound
}

function assertSafeRemovalTarget(candidatePath: string, repoRoot: string | undefined): void {
  if (!repoRoot) return
  const resolvedCandidate = resolve(candidatePath)
  const resolvedRepo = resolve(repoRoot)
  if (isSameOrWithinPath(resolvedCandidate, resolvedRepo)) {
    throw new Error(`Refusing to remove parent repository or ancestor path "${resolvedCandidate}".`)
  }
  const poolRoot = resolve(repoWorkspaceBaseDir(resolvedRepo))
  const agentsDir = resolve(resolvedRepo, '.agents')
  if (resolvedCandidate === poolRoot || resolvedCandidate === agentsDir) {
    throw new Error(`Refusing to remove workspace pool directory "${resolvedCandidate}".`)
  }
}

export async function provisionWorkerWorkspace(options: {
  readonly mode: SwarmWorkspaceMode
  readonly baseCwd: string
  readonly sessionId: string
  readonly workerName: string
  readonly workspaceRootDir?: string
}): Promise<ProvisionedWorkspace> {
  const { mode, baseCwd, sessionId } = options
  if (mode === 'inherit') {
    return { mode: 'inherit', workspacePath: baseCwd }
  }

  const workerName = assertSafeWorkerSegment(options.workerName)

  const repoRoot = await findGitRepoRoot(baseCwd)
  if (repoRoot === undefined) {
    throw new Error(
      `Workspace mode "${mode}" requires a Git repository, but "${baseCwd}" is not inside a Git repo. Use workspace="inherit" instead.`,
    )
  }

  const subPath = relative(repoRoot, resolve(baseCwd))
  const sessionSeg = sanitizeSegment(sessionId.slice(0, 12))
  const suffix = randomBytes(3).toString('hex')
  const baseDir = resolveConfiguredBaseDir(repoRoot, options.workspaceRootDir)
  const sessionDir = join(baseDir, sessionSeg)
  const targetRoot = join(sessionDir, `${workerName}-${suffix}`)
  assertPathWithinBase(baseDir, targetRoot)

  const branchName = `swarm/${sessionSeg}/${workerName}-${suffix}`
  await runGit(['check-ref-format', '--branch', branchName], repoRoot)

  if (mode === 'share') {
    const existingRef = await runGit(['show-ref', '--verify', '--quiet', `refs/heads/${branchName}`], repoRoot)
      .then(() => true, () => false)
    if (existingRef) {
      throw new Error(`Branch "${branchName}" already exists; retry provisioning.`)
    }
  }

  await ensureGitInfoExclude(repoRoot, baseDir)
  await mkdir(sessionDir, { recursive: true })

  try {
    if (mode === 'share') {
      await runGit(['worktree', 'add', '-b', branchName, targetRoot, 'HEAD'], repoRoot)
    } else {
      // Isolated clone (`branch`)
      await runGit(['clone', '--local', '--no-hardlinks', '--no-recurse-submodules', repoRoot, targetRoot], repoRoot)
      await runGit(['checkout', '-b', branchName], targetRoot)
    }
  } catch (error) {
    // Roll back any partial checkout and empty wrapper directories.
    if (mode === 'share') {
      await runGit(['worktree', 'remove', '--force', targetRoot], repoRoot).catch(() => undefined)
      await runGit(['worktree', 'prune'], repoRoot).catch(() => undefined)
    }
    await rm(targetRoot, { recursive: true, force: true }).catch(() => undefined)
    await pruneEmptyWorkspaceAncestors(targetRoot, repoRoot)
    throw error
  }

  const workspacePath = subPath && !subPath.startsWith('..') ? join(targetRoot, subPath) : targetRoot
  return {
    mode,
    workspacePath,
    provisionedRoot: targetRoot,
    repoRoot,
    gitBranch: branchName,
  }
}

/**
 * Inspect an isolated worker workspace (`share` worktree or `branch` clone) for
 * unlanded work (uncommitted changes or commits not yet merged into the parent repo's `HEAD`).
 * Used by safe `kill` and `/swarm cleanup` to avoid silently destroying unfinished edits.
 */
export async function inspectWorkspaceSafety(options: {
  readonly mode: SwarmWorkspaceMode
  readonly workspacePath: string
  readonly gitBranch?: string
  readonly baseCwd: string
}): Promise<WorkspaceSafetyReport> {
  const { mode, workspacePath, gitBranch, baseCwd } = options
  if (mode === 'inherit') {
    return { safe: true, exists: true, dirtyFiles: 0, unmergedCommits: 0 }
  }
  if (!existsSync(workspacePath)) {
    return { safe: true, exists: false, dirtyFiles: 0, unmergedCommits: 0 }
  }

  const repoRoot = await findGitRepoRoot(baseCwd)
  const workerRoot = await resolveIsolatedWorkerRoot(workspacePath, repoRoot)
  const detectedMode = await detectIsolatedWorkspaceMode(workerRoot)
  if (!detectedMode) {
    // Never let git walk up into a parent repository when a repo-local workspace lost `.git`.
    const entries = await readdir(workerRoot).catch(() => [])
    if (entries.length > 0) {
      return {
        safe: false,
        exists: true,
        dirtyFiles: 0,
        unmergedCommits: 0,
        reason: 'isolated workspace is missing .git metadata',
      }
    }
    return { safe: true, exists: true, dirtyFiles: 0, unmergedCommits: 0 }
  }

  let dirtyFiles = 0
  let statusError: string | undefined
  try {
    const statusOut = await runGit(['status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none'], workerRoot)
    if (statusOut !== '') {
      dirtyFiles = statusOut.split('\n').filter(line => line.trim() !== '').length
    }
  } catch (err) {
    statusError = `unable to inspect git status (${err instanceof Error ? err.message : String(err)})`
  }

  if (statusError) {
    return {
      safe: false,
      exists: true,
      dirtyFiles: 0,
      unmergedCommits: 0,
      reason: statusError,
    }
  }

  let unmergedCommits = 0
  let resolvedBranch = gitBranch
  try {
    if (!resolvedBranch) {
      const headBranch = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], workerRoot).catch(() => '')
      if (headBranch && headBranch !== 'HEAD') resolvedBranch = headBranch
    }
    if (mode === 'share') {
      if (repoRoot) {
        const ref = resolvedBranch || await runGit(['rev-parse', 'HEAD'], workerRoot)
        if (ref) {
          const countRaw = await runGit(['rev-list', '--count', `HEAD..${ref}`], repoRoot)
          const parsed = Number.parseInt(countRaw, 10)
          if (Number.isFinite(parsed) && parsed > 0) unmergedCommits = parsed
        }
      }
    } else {
      // `branch` (independent local clone): compare against parent repo's HEAD commit if reachable.
      const parentHead = await runGit(['rev-parse', 'HEAD'], baseCwd).catch(() => '')
      const baseRef = parentHead || 'origin/HEAD'
      const countRaw = await runGit(['rev-list', '--count', `${baseRef}..HEAD`], workerRoot)
      const parsed = Number.parseInt(countRaw, 10)
      if (Number.isFinite(parsed) && parsed > 0) unmergedCommits = parsed
    }
  } catch {
    // Best-effort unmerged check when parent HEAD is unreachable.
  }

  if (dirtyFiles > 0 || unmergedCommits > 0) {
    const parts: string[] = []
    if (dirtyFiles > 0) parts.push(`${dirtyFiles} uncommitted file(s)`)
    if (unmergedCommits > 0) {
      parts.push(`${unmergedCommits} unmerged commit(s)${resolvedBranch ? ` on ${resolvedBranch}` : ''}`)
    }
    return {
      safe: false,
      exists: true,
      dirtyFiles,
      unmergedCommits,
      reason: parts.join(', '),
    }
  }

  return { safe: true, exists: true, dirtyFiles: 0, unmergedCommits: 0 }
}

export async function cleanupWorkerWorkspace(options: {
  readonly mode: SwarmWorkspaceMode
  readonly workspacePath: string
  readonly baseCwd: string
  /** When false, refuses to remove workspaces with uncommitted or unmerged changes. Defaults to true for callers that already ran `inspectWorkspaceSafety`. */
  readonly force?: boolean
}): Promise<boolean> {
  const { mode, workspacePath, baseCwd, force = true } = options
  if (mode === 'inherit') return false

  if (!force) {
    const safety = await inspectWorkspaceSafety({ mode, workspacePath, baseCwd })
    if (!safety.safe) return false
  }

  const repoRoot = await findGitRepoRoot(baseCwd)
  const workerRepoRoot = await resolveIsolatedWorkerRoot(workspacePath, repoRoot)
  assertSafeRemovalTarget(workerRepoRoot, repoRoot)

  if (mode === 'share') {
    if (repoRoot !== undefined) {
      try {
        const removeArgs = force
          ? ['worktree', 'remove', '--force', workerRepoRoot]
          : ['worktree', 'remove', workerRepoRoot]
        await runGit(removeArgs, repoRoot)
        await runGit(['worktree', 'prune'], repoRoot).catch(() => undefined)
        const removed = !existsSync(workerRepoRoot)
        if (removed) await pruneEmptyWorkspaceAncestors(workerRepoRoot, repoRoot)
        return removed
      } catch {
        if (!force) return false
        // Fall back to direct filesystem removal + prune when forced
      }
    }
    await rm(workerRepoRoot, { recursive: true, force: true }).catch(() => undefined)
    if (repoRoot !== undefined) {
      await runGit(['worktree', 'prune'], repoRoot).catch(() => undefined)
    }
    const removed = !existsSync(workerRepoRoot)
    if (removed) await pruneEmptyWorkspaceAncestors(workerRepoRoot, repoRoot)
    return removed
  }

  // `branch`: remove independent clone directory
  await rm(workerRepoRoot, { recursive: true, force: true }).catch(() => undefined)
  const removed = !existsSync(workerRepoRoot)
  if (removed) await pruneEmptyWorkspaceAncestors(workerRepoRoot, repoRoot)
  return removed
}

/**
 * Sweep orphaned swarm worktrees / clones for a session that are no longer referenced
 * by any active (non-killed) member, then run `git worktree prune`.
 *
 * When `workspaceRootDir` is omitted, sweeps both the default repo-local pool
 * (`<repoRoot>/.agents/swarm-worktrees`) and the legacy external pool (`~/.dsh/swarm-workspaces`).
 *
 * Safe by default: inspects each orphan with `inspectWorkspaceSafety` and skips
 * workspaces containing uncommitted edits or unmerged commits unless `force: true`.
 */
export async function cleanupOrphanWorkspaces(options: {
  readonly sessionId: string
  readonly baseCwd: string
  readonly activeWorkspacePaths: ReadonlySet<string>
  readonly workspaceRootDir?: string
  readonly force?: boolean
}): Promise<OrphanWorkspaceCleanupResult> {
  const repoRoot = await findGitRepoRoot(options.baseCwd)
  const sessionSeg = sanitizeSegment(options.sessionId.slice(0, 12))

  const baseDirs: string[] = []
  const seenBaseDirs = new Set<string>()
  const pushBaseDir = (dir: string): void => {
    const resolved = resolve(dir)
    if (seenBaseDirs.has(resolved)) return
    seenBaseDirs.add(resolved)
    baseDirs.push(resolved)
  }

  const configuredRoot = options.workspaceRootDir?.trim()
  if (configuredRoot) {
    pushBaseDir(repoRoot ? resolveConfiguredBaseDir(repoRoot, configuredRoot) : resolve(configuredRoot))
  } else {
    if (repoRoot) pushBaseDir(repoWorkspaceBaseDir(repoRoot))
    pushBaseDir(legacyWorkspaceBaseDir())
  }

  const force = options.force === true
  const normalizedActive = [...options.activeWorkspacePaths].map(p => resolve(p))
  const isActiveRoot = (candidateRoot: string): boolean => {
    const resolvedRoot = resolve(candidateRoot)
    const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`
    return normalizedActive.some(active => active === resolvedRoot || active.startsWith(prefix))
  }

  const removed: string[] = []
  const skipped: SkippedOrphanWorkspace[] = []
  const failed: string[] = []
  let inspectedAnyDir = false

  for (const baseDir of baseDirs) {
    const sessionDir = join(baseDir, sessionSeg)
    if (!existsSync(sessionDir)) continue
    inspectedAnyDir = true

    const entries = await readdir(sessionDir, { withFileTypes: true }).catch(() => [])

    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const candidateRoot = join(sessionDir, entry.name)
      if (isActiveRoot(candidateRoot)) continue

      assertSafeRemovalTarget(candidateRoot, repoRoot)

      const detectedMode = await detectIsolatedWorkspaceMode(candidateRoot)
      if (!force && detectedMode) {
        const branch = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], candidateRoot)
          .then(b => (b && b !== 'HEAD' ? b : undefined), () => undefined)
        const safety = await inspectWorkspaceSafety({
          mode: detectedMode,
          workspacePath: candidateRoot,
          ...(branch ? { gitBranch: branch } : {}),
          baseCwd: options.baseCwd,
        })
        if (!safety.safe) {
          skipped.push({
            path: candidateRoot,
            reason: safety.reason ?? 'unlanded changes',
            ...(branch ? { branch } : {}),
          })
          continue
        }
      }

      if (repoRoot !== undefined && detectedMode !== 'branch') {
        const removeArgs = force
          ? ['worktree', 'remove', '--force', candidateRoot]
          : ['worktree', 'remove', candidateRoot]
        await runGit(removeArgs, repoRoot).catch(() => undefined)
      }
      if (existsSync(candidateRoot)) {
        if (!force && detectedMode === 'share') {
          // Non-force git worktree remove refused (e.g. locked worktree); do not silently rm -rf.
          skipped.push({
            path: candidateRoot,
            reason: 'git worktree remove refused (worktree may be locked or dirty)',
          })
          continue
        }
        await rm(candidateRoot, { recursive: true, force: true }).catch(() => undefined)
      }

      if (existsSync(candidateRoot)) {
        failed.push(candidateRoot)
      } else {
        removed.push(candidateRoot)
      }
    }

    // Remove the session wrapper directory (and empty repo-local `.agents/swarm-worktrees` / `.agents`).
    await removeEmptyDir(sessionDir)
    if (repoRoot && resolve(baseDir) === resolve(repoWorkspaceBaseDir(repoRoot))) {
      await removeEmptyDir(repoWorkspaceBaseDir(repoRoot))
      await removeEmptyDir(resolve(repoRoot, '.agents'))
    }
  }

  if (repoRoot !== undefined && inspectedAnyDir) {
    await runGit(['worktree', 'prune'], repoRoot).catch(() => undefined)
  }

  return { removed, skipped, failed }
}
