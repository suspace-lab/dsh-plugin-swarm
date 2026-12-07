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
import { mkdir, readdir, rm, rmdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import type { SwarmWorkspaceMode } from '../shared/types.ts'

const execFileAsync = promisify(execFile)

export interface ProvisionedWorkspace {
  readonly mode: SwarmWorkspaceMode
  /** Working directory for the worker (preserving any repo subdirectory offset). */
  readonly workspacePath: string
  /** Root directory of the provisioned worktree or clone (used for cleanup on kill). */
  readonly provisionedRoot?: string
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

async function runGit(args: readonly string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync('git', [...args], {
    cwd,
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

function sanitizeSegment(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 32) || 'swarm'
}

export function defaultWorkspaceBaseDir(): string {
  const dshHome = process.env.DSH_HOME?.trim()
  if (dshHome) return join(dshHome, 'swarm-workspaces')
  return join(homedir(), '.dsh', 'swarm-workspaces')
}

export async function provisionWorkerWorkspace(options: {
  readonly mode: SwarmWorkspaceMode
  readonly baseCwd: string
  readonly sessionId: string
  readonly workerName: string
  readonly workspaceRootDir?: string
}): Promise<ProvisionedWorkspace> {
  const { mode, baseCwd, sessionId, workerName } = options
  if (mode === 'inherit') {
    return { mode: 'inherit', workspacePath: baseCwd }
  }

  const repoRoot = await findGitRepoRoot(baseCwd)
  if (repoRoot === undefined) {
    throw new Error(
      `Workspace mode "${mode}" requires a Git repository, but "${baseCwd}" is not inside a Git repo. Use workspace="inherit" instead.`,
    )
  }

  const subPath = relative(repoRoot, resolve(baseCwd))
  const sessionSeg = sanitizeSegment(sessionId.slice(0, 12))
  const suffix = randomBytes(3).toString('hex')
  const baseDir = options.workspaceRootDir ?? defaultWorkspaceBaseDir()
  const targetRoot = join(baseDir, sessionSeg, `${workerName}-${suffix}`)
  const branchName = `swarm/${sessionSeg}/${workerName}-${suffix}`

  await mkdir(join(baseDir, sessionSeg), { recursive: true })

  if (mode === 'share') {
    await runGit(['worktree', 'add', '-b', branchName, targetRoot, 'HEAD'], repoRoot)
  } else {
    // Isolated clone (`branch`)
    await runGit(['clone', '--local', '--no-hardlinks', repoRoot, targetRoot], repoRoot)
    await runGit(['checkout', '-b', branchName], targetRoot)
  }

  const workspacePath = subPath && !subPath.startsWith('..') ? join(targetRoot, subPath) : targetRoot
  return {
    mode,
    workspacePath,
    provisionedRoot: targetRoot,
    gitBranch: branchName,
  }
}

/**
 * Inspect an isolated worker workspace (`share` worktree or `branch` clone) for
 * unlanded work (uncommitted changes or commits not yet merged into the parent repo's `HEAD`).
 * Used by safe `kill` / batch cleanup to avoid silently destroying unfinished edits.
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

  let dirtyFiles = 0
  try {
    const statusOut = await runGit(['status', '--porcelain'], workspacePath)
    if (statusOut !== '') {
      dirtyFiles = statusOut.split('\n').filter(line => line.trim() !== '').length
    }
  } catch {
    // Non-git or unreadable directory: do not block cleanup indefinitely.
  }

  let unmergedCommits = 0
  try {
    if (mode === 'share') {
      const repoRoot = await findGitRepoRoot(baseCwd)
      if (repoRoot) {
        const ref = gitBranch || await runGit(['rev-parse', 'HEAD'], workspacePath)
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
      const countRaw = await runGit(['rev-list', '--count', `${baseRef}..HEAD`], workspacePath)
      const parsed = Number.parseInt(countRaw, 10)
      if (Number.isFinite(parsed) && parsed > 0) unmergedCommits = parsed
    }
  } catch {
    // Best-effort unmerged check.
  }

  if (dirtyFiles > 0 || unmergedCommits > 0) {
    const parts: string[] = []
    if (dirtyFiles > 0) parts.push(`${dirtyFiles} uncommitted file(s)`)
    if (unmergedCommits > 0) {
      parts.push(`${unmergedCommits} unmerged commit(s)${gitBranch ? ` on ${gitBranch}` : ''}`)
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
}): Promise<boolean> {
  const { mode, workspacePath, baseCwd } = options
  if (mode === 'inherit') return false

  if (mode === 'share') {
    const repoRoot = await findGitRepoRoot(baseCwd)
    const workerRepoRoot = (await findGitRepoRoot(workspacePath)) ?? workspacePath
    if (repoRoot !== undefined) {
      try {
        await runGit(['worktree', 'remove', '--force', workerRepoRoot], repoRoot)
        await runGit(['worktree', 'prune'], repoRoot).catch(() => undefined)
        return !existsSync(workerRepoRoot)
      } catch {
        // Fall back to direct filesystem removal + prune
      }
    }
    await rm(workerRepoRoot, { recursive: true, force: true }).catch(() => undefined)
    if (repoRoot !== undefined) {
      await runGit(['worktree', 'prune'], repoRoot).catch(() => undefined)
    }
    return !existsSync(workerRepoRoot)
  }

  // `branch`: remove independent clone directory
  const workerRepoRoot = (await findGitRepoRoot(workspacePath)) ?? workspacePath
  await rm(workerRepoRoot, { recursive: true, force: true }).catch(() => undefined)
  return !existsSync(workerRepoRoot)
}

export interface OrphanWorkspaceCleanupResult {
  readonly removed: readonly string[]
  readonly failed: readonly string[]
}

/**
 * Sweep orphaned swarm worktrees / clones for a session that are no longer referenced
 * by any active (non-killed) member, then run `git worktree prune`.
 */
export async function cleanupOrphanWorkspaces(options: {
  readonly sessionId: string
  readonly baseCwd: string
  readonly activeWorkspacePaths: ReadonlySet<string>
  readonly workspaceRootDir?: string
}): Promise<OrphanWorkspaceCleanupResult> {
  const baseDir = options.workspaceRootDir ?? defaultWorkspaceBaseDir()
  const sessionSeg = sanitizeSegment(options.sessionId.slice(0, 12))
  const sessionDir = join(baseDir, sessionSeg)
  if (!existsSync(sessionDir)) {
    return { removed: [], failed: [] }
  }

  const normalizedActive = [...options.activeWorkspacePaths].map(p => resolve(p))
  const isActiveRoot = (candidateRoot: string): boolean => {
    const resolvedRoot = resolve(candidateRoot)
    const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`
    return normalizedActive.some(active => active === resolvedRoot || active.startsWith(prefix))
  }

  const repoRoot = await findGitRepoRoot(options.baseCwd)
  const entries = await readdir(sessionDir, { withFileTypes: true }).catch(() => [])
  const removed: string[] = []
  const failed: string[] = []

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const candidateRoot = join(sessionDir, entry.name)
    if (isActiveRoot(candidateRoot)) continue

    if (repoRoot !== undefined) {
      await runGit(['worktree', 'remove', '--force', candidateRoot], repoRoot).catch(() => undefined)
    }
    if (existsSync(candidateRoot)) {
      await rm(candidateRoot, { recursive: true, force: true }).catch(() => undefined)
    }

    if (existsSync(candidateRoot)) {
      failed.push(candidateRoot)
    } else {
      removed.push(candidateRoot)
    }
  }

  if (repoRoot !== undefined) {
    await runGit(['worktree', 'prune'], repoRoot).catch(() => undefined)
  }

  // Remove the session wrapper directory if it is now empty.
  const remaining = await readdir(sessionDir).catch(() => [])
  if (remaining.length === 0) {
    await rmdir(sessionDir).catch(() => undefined)
  }

  return { removed, failed }
}
