import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import {
  cleanupOrphanWorkspaces,
  cleanupWorkerWorkspace,
  inspectWorkspaceSafety,
  provisionWorkerWorkspace,
} from '../src/host/workspace.ts'

const execFileAsync = promisify(execFile)

async function initTempGitRepo(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-swarm-repo-'))
  await execFileAsync('git', ['init'], { cwd: dir })
  await execFileAsync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir })
  await execFileAsync('git', ['config', 'user.name', 'Test User'], { cwd: dir })
  await writeFile(join(dir, 'README.md'), '# test repo\n', 'utf8')
  await execFileAsync('git', ['add', '.'], { cwd: dir })
  await execFileAsync('git', ['commit', '-m', 'init'], { cwd: dir })
  return dir
}

describe('workspace isolation manager', () => {
  const dirsToClean: string[] = []

  afterEach(async () => {
    for (const dir of dirsToClean.splice(0)) {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined)
    }
  })

  it('provisions and cleans up git worktree (share) and isolated clone (branch)', async () => {
    const repo = await initTempGitRepo()
    const wsRoot = await mkdtemp(join(tmpdir(), 'dsh-swarm-ws-'))
    dirsToClean.push(repo, wsRoot)

    // 1. inherit
    const inherited = await provisionWorkerWorkspace({
      mode: 'inherit',
      baseCwd: repo,
      sessionId: 'sess-1234',
      workerName: 'reader',
      workspaceRootDir: wsRoot,
    })
    expect(inherited.workspacePath).toBe(repo)

    // 2. share (git worktree)
    const shared = await provisionWorkerWorkspace({
      mode: 'share',
      baseCwd: repo,
      sessionId: 'sess-1234',
      workerName: 'coder',
      workspaceRootDir: wsRoot,
    })
    expect(shared.workspacePath).not.toBe(repo)
    expect(existsSync(join(shared.workspacePath, 'README.md'))).toBe(true)
    expect(shared.gitBranch).toMatch(/^swarm\/sess-1234\/coder-/)

    // Writing in worktree does not dirty parent repo
    await writeFile(join(shared.workspacePath, 'worker.txt'), 'isolated', 'utf8')
    expect(existsSync(join(repo, 'worker.txt'))).toBe(false)

    const cleanedShare = await cleanupWorkerWorkspace({
      mode: 'share',
      workspacePath: shared.workspacePath,
      baseCwd: repo,
    })
    expect(cleanedShare).toBe(true)
    expect(existsSync(shared.workspacePath)).toBe(false)

    // 3. branch (isolated clone)
    const branched = await provisionWorkerWorkspace({
      mode: 'branch',
      baseCwd: repo,
      sessionId: 'sess-1234',
      workerName: 'exp',
      workspaceRootDir: wsRoot,
    })
    expect(existsSync(join(branched.workspacePath, 'README.md'))).toBe(true)
    const cleanedBranch = await cleanupWorkerWorkspace({
      mode: 'branch',
      workspacePath: branched.workspacePath,
      baseCwd: repo,
    })
    expect(cleanedBranch).toBe(true)
    expect(existsSync(branched.workspacePath)).toBe(false)
  })

  it('sweeps orphaned workspaces while preserving active worker worktrees', async () => {
    const repo = await initTempGitRepo()
    const wsRoot = await mkdtemp(join(tmpdir(), 'dsh-swarm-ws-'))
    dirsToClean.push(repo, wsRoot)

    const active = await provisionWorkerWorkspace({
      mode: 'share',
      baseCwd: repo,
      sessionId: 'sess-orphan-1',
      workerName: 'keep',
      workspaceRootDir: wsRoot,
    })
    const orphan = await provisionWorkerWorkspace({
      mode: 'share',
      baseCwd: repo,
      sessionId: 'sess-orphan-1',
      workerName: 'stale',
      workspaceRootDir: wsRoot,
    })

    expect(existsSync(active.workspacePath)).toBe(true)
    expect(existsSync(orphan.workspacePath)).toBe(true)

    const result = await cleanupOrphanWorkspaces({
      sessionId: 'sess-orphan-1',
      baseCwd: repo,
      activeWorkspacePaths: new Set([active.workspacePath]),
      workspaceRootDir: wsRoot,
    })
    expect(result.failed).toEqual([])
    expect(result.removed).toHaveLength(1)
    expect(existsSync(orphan.workspacePath)).toBe(false)
    expect(existsSync(active.workspacePath)).toBe(true)

    // Clean up remaining active worktree
    await cleanupWorkerWorkspace({ mode: 'share', workspacePath: active.workspacePath, baseCwd: repo })
  })

  it('detects uncommitted edits and unmerged commits via inspectWorkspaceSafety', async () => {
    const repo = await initTempGitRepo()
    const wsRoot = await mkdtemp(join(tmpdir(), 'dsh-swarm-ws-'))
    dirsToClean.push(repo, wsRoot)

    const shared = await provisionWorkerWorkspace({
      mode: 'share',
      baseCwd: repo,
      sessionId: 'sess-safe-1',
      workerName: 'author',
      workspaceRootDir: wsRoot,
    })

    // Fresh worktree is clean and merged.
    const clean = await inspectWorkspaceSafety({
      mode: 'share',
      workspacePath: shared.workspacePath,
      gitBranch: shared.gitBranch,
      baseCwd: repo,
    })
    expect(clean.safe).toBe(true)
    expect(clean.dirtyFiles).toBe(0)
    expect(clean.unmergedCommits).toBe(0)

    // Uncommitted file marks worktree unsafe.
    await writeFile(join(shared.workspacePath, 'wip.ts'), 'export const x = 1\n', 'utf8')
    const dirty = await inspectWorkspaceSafety({
      mode: 'share',
      workspacePath: shared.workspacePath,
      gitBranch: shared.gitBranch,
      baseCwd: repo,
    })
    expect(dirty.safe).toBe(false)
    expect(dirty.dirtyFiles).toBe(1)
    expect(dirty.unmergedCommits).toBe(0)

    // Committing on the worker branch without merging into parent is still unsafe.
    await execFileAsync('git', ['add', 'wip.ts'], { cwd: shared.workspacePath })
    await execFileAsync('git', ['commit', '-m', 'wip feature'], { cwd: shared.workspacePath })
    const unmerged = await inspectWorkspaceSafety({
      mode: 'share',
      workspacePath: shared.workspacePath,
      gitBranch: shared.gitBranch,
      baseCwd: repo,
    })
    expect(unmerged.safe).toBe(false)
    expect(unmerged.dirtyFiles).toBe(0)
    expect(unmerged.unmergedCommits).toBe(1)

    // Merging the branch into parent makes the worktree safe to remove.
    await execFileAsync('git', ['merge', shared.gitBranch!], { cwd: repo })
    const merged = await inspectWorkspaceSafety({
      mode: 'share',
      workspacePath: shared.workspacePath,
      gitBranch: shared.gitBranch,
      baseCwd: repo,
    })
    expect(merged.safe).toBe(true)
    expect(merged.dirtyFiles).toBe(0)
    expect(merged.unmergedCommits).toBe(0)

    await cleanupWorkerWorkspace({ mode: 'share', workspacePath: shared.workspacePath, baseCwd: repo })
  })

  it('cleanupOrphanWorkspaces skips dirty/unmerged share & branch orphans by default unless force: true', async () => {
    const repo = await initTempGitRepo()
    const wsRoot = await mkdtemp(join(tmpdir(), 'dsh-swarm-ws-'))
    dirsToClean.push(repo, wsRoot)

    const cleanOrphan = await provisionWorkerWorkspace({
      mode: 'share',
      baseCwd: repo,
      sessionId: 'sess-safe-clean',
      workerName: 'clean-dev',
      workspaceRootDir: wsRoot,
    })
    const dirtyShare = await provisionWorkerWorkspace({
      mode: 'share',
      baseCwd: repo,
      sessionId: 'sess-safe-clean',
      workerName: 'dirty-dev',
      workspaceRootDir: wsRoot,
    })
    const unmergedBranch = await provisionWorkerWorkspace({
      mode: 'branch',
      baseCwd: repo,
      sessionId: 'sess-safe-clean',
      workerName: 'clone-dev',
      workspaceRootDir: wsRoot,
    })

    await writeFile(join(dirtyShare.workspacePath, 'wip.txt'), 'uncommitted\n', 'utf8')
    await writeFile(join(unmergedBranch.workspacePath, 'feature.txt'), 'committed-not-merged\n', 'utf8')
    await execFileAsync('git', ['add', 'feature.txt'], { cwd: unmergedBranch.workspacePath })
    await execFileAsync(
      'git',
      ['-c', 'user.email=test@example.com', '-c', 'user.name=Test User', 'commit', '-m', 'unmerged clone commit'],
      { cwd: unmergedBranch.workspacePath },
    )

    // Safe default: removes only the clean orphan and skips both dirty/unmerged workspaces
    const safeResult = await cleanupOrphanWorkspaces({
      sessionId: 'sess-safe-clean',
      baseCwd: repo,
      activeWorkspacePaths: new Set(),
      workspaceRootDir: wsRoot,
    })
    expect(safeResult.removed).toHaveLength(1)
    expect(safeResult.skipped).toHaveLength(2)
    expect(safeResult.failed).toEqual([])
    expect(existsSync(cleanOrphan.workspacePath)).toBe(false)
    expect(existsSync(dirtyShare.workspacePath)).toBe(true)
    expect(existsSync(unmergedBranch.workspacePath)).toBe(true)

    // Non-force cleanupWorkerWorkspace also refuses dirty worktree
    const refused = await cleanupWorkerWorkspace({
      mode: 'share',
      workspacePath: dirtyShare.workspacePath,
      baseCwd: repo,
      force: false,
    })
    expect(refused).toBe(false)
    expect(existsSync(dirtyShare.workspacePath)).toBe(true)

    // Explicit force: true removes both remaining orphans
    const forcedResult = await cleanupOrphanWorkspaces({
      sessionId: 'sess-safe-clean',
      baseCwd: repo,
      activeWorkspacePaths: new Set(),
      workspaceRootDir: wsRoot,
      force: true,
    })
    expect(forcedResult.removed).toHaveLength(2)
    expect(forcedResult.skipped).toEqual([])
    expect(existsSync(dirtyShare.workspacePath)).toBe(false)
    expect(existsSync(unmergedBranch.workspacePath)).toBe(false)
  })

  it('rejects path-traversal or flag-like worker names directly in provisionWorkerWorkspace', async () => {
    const repo = await initTempGitRepo()
    const wsRoot = await mkdtemp(join(tmpdir(), 'dsh-swarm-ws-'))
    dirsToClean.push(repo, wsRoot)

    await expect(provisionWorkerWorkspace({
      mode: 'share',
      baseCwd: repo,
      sessionId: 'sess-sec',
      workerName: '../escape',
      workspaceRootDir: wsRoot,
    })).rejects.toThrow(/Invalid worker name/)

    await expect(provisionWorkerWorkspace({
      mode: 'share',
      baseCwd: repo,
      sessionId: 'sess-sec',
      workerName: '--upload-pack=bad',
      workspaceRootDir: wsRoot,
    })).rejects.toThrow(/Invalid worker name/)
  })
})
