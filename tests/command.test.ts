import { describe, expect, it, vi } from 'vitest'
import { registerSwarmCommand } from '../src/host/command.ts'
import type { SwarmService } from '../src/host/service.ts'
import type { DshAgent, DshCommandRegistration, DshHostContext, SwarmView } from '../src/shared/types.ts'

function setupCommand(overrides: Partial<Record<keyof SwarmService, unknown>> = {}) {
  const steered: unknown[] = []
  const root: DshAgent = {
    id: 'root-1',
    status: 'idle',
    options: {},
    session: { id: 'root-1', header: { id: 'root-1', cwd: '/repo' } },
    steer: (msg) => { steered.push(msg) },
  }

  let registered: DshCommandRegistration | undefined
  let disposed = false

  const baseView: SwarmView = {
    sessionId: 'root-1',
    active: true,
    title: 'My Swarm',
    maxLiveWorkers: 6,
    liveWorkers: 1,
    head: 2,
    totalPosts: 2,
    members: [],
    posts: [],
  }

  const swarm = {
    rootOf: (a: DshAgent) => a,
    activate: vi.fn(async () => baseView),
    getView: vi.fn(async () => baseView),
    setTitle: vi.fn(async (_root: DshAgent, title: string) => ({ ...baseView, title })),
    cleanupOrphanWorkspaces: vi.fn(async () => ({ removed: [], skipped: [], failed: [] })),
    ...overrides,
  } as unknown as SwarmService

  const commands = {
    register(cmd: DshCommandRegistration) {
      registered = cmd
      return () => { disposed = true }
    },
  }

  let disposeEffect: (() => void) | undefined
  const ctx = {
    commands,
    get: (name: string) => (name === 'commands' ? commands : undefined),
    inject: (_services: readonly string[], cb: (c: DshHostContext) => void) => {
      cb(ctx as unknown as DshHostContext)
      return () => undefined
    },
    effect: (cb: () => (() => void) | void) => {
      const fn = cb()
      if (fn) disposeEffect = fn
      return () => { fn?.() }
    },
  } as unknown as DshHostContext

  registerSwarmCommand(ctx, swarm)
  return { root, registered: registered!, swarm, steered, dispose: () => { disposeEffect?.() }, isDisposed: () => disposed }
}

describe('registerSwarmCommand', () => {
  it('registers /swarm with recordInput: false and cleans up on dispose', () => {
    const { registered, dispose, isDisposed } = setupCommand()
    expect(registered.name).toBe('swarm')
    expect(registered.definitionId).toBe('dsh-plugin-swarm/swarm')
    expect(registered.recordInput).toBe(false)
    dispose()
    expect(isDisposed()).toBe(true)
  })

  it('rejects attachments on non-kickoff subcommands instead of silently dropping them', async () => {
    const { registered, root } = setupCommand()
    const attachment = [{ type: 'text' as const, text: 'attached note' }]

    const statusRes = await registered.handler({ agent: root, rawInput: 'status', attachments: attachment })
    expect(statusRes.kind).toBe('error')
    expect(statusRes.text).toContain('does not accept attachments')

    const cleanupRes = await registered.handler({ agent: root, rawInput: 'cleanup', attachments: attachment })
    expect(cleanupRes.kind).toBe('error')

    const titleRes = await registered.handler({ agent: root, rawInput: 'title New', attachments: attachment })
    expect(titleRes.kind).toBe('error')
  })

  it('handles /swarm cleanup (safe default) and /swarm cleanup --force', async () => {
    const cleanupMock = vi.fn(async (_root: DshAgent, opts?: { force?: boolean }) => {
      if (opts?.force) {
        return { removed: ['/tmp/ws/dirty'], skipped: [], failed: [] }
      }
      return {
        removed: ['/tmp/ws/clean'],
        skipped: [{ path: '/tmp/ws/dirty', branch: 'swarm/r1/coder-abc', reason: '2 uncommitted file(s)' }],
        failed: [],
      }
    })
    const { registered, root } = setupCommand({ cleanupOrphanWorkspaces: cleanupMock })

    const safeRes = await registered.handler({ agent: root, rawInput: 'cleanup', attachments: [] })
    expect(safeRes.kind).toBe('success')
    expect(safeRes.text).toContain('Removed 1 orphaned workspace(s)')
    expect(safeRes.text).toContain('Skipped 1 workspace(s)')
    expect(safeRes.text).toContain('--force')
    expect(cleanupMock).toHaveBeenCalledWith(root, { force: false })

    const forceRes = await registered.handler({ agent: root, rawInput: 'cleanup --force', attachments: [] })
    expect(forceRes.kind).toBe('success')
    expect(forceRes.text).toContain('Removed 1 orphaned workspace(s)')
    expect(cleanupMock).toHaveBeenCalledWith(root, { force: true })
  })

  it('forwards attachments on kickoff and handles title & empty invocation', async () => {
    const { registered, root, steered } = setupCommand()

    const emptyRes = await registered.handler({ agent: root, rawInput: '', attachments: [] })
    expect(emptyRes.kind).toBe('success')
    expect(steered).toHaveLength(0)

    const titleRes = await registered.handler({ agent: root, rawInput: 'title Refactor Auth', attachments: [] })
    expect(titleRes.kind).toBe('success')
    expect(titleRes.text).toContain('Refactor Auth')

    const kickRes = await registered.handler({
      agent: root,
      rawInput: 'Refactor auth module',
      attachments: [{ type: 'text', text: 'spec.md' }],
    })
    expect(kickRes.kind).toBe('success')
    expect(steered).toHaveLength(1)
    const msg = steered[0] as { content: Array<{ text: string }> }
    expect(msg.content).toHaveLength(2)
    expect(msg.content[0]!.text).toBe('spec.md')
    expect(msg.content[1]!.text).toContain('Refactor auth module')
  })
})
