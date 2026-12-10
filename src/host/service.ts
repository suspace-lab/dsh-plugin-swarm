/**
 * Core Swarm orchestration service for DeepSeek Harness.
 *
 * Implements Antigravity-style shared message board + @mention dispatch,
 * roster lifecycle (working / waiting / stopped / killed), hierarchical
 * permissions, hot model switching, and git worktree/clone workspace isolation
 * directly on top of DSH's native `ctx.subagents`, with durable board/roster state
 * in a plugin-owned storage domain instead of the Session event log.
 */

import { createHash, randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import {
  COORDINATOR_NAME,
  expandRosterNames,
  extractMentions,
  isCoordinatorDonePost,
  isDonePost,
  resolveDispatchTargets,
  resolveGroupTargets,
  suggestReplacementName,
  validateWorkerName,
} from '../shared/names.ts'
import type {
  DshAgent,
  DshContentBlock,
  DshHostContext,
  DshLlmModelEntry,
  DshSandboxPolicy,
  DshSession,
  DshSubagentActivation,
  DshSubagentRunEndInfo,
  DshToolExecution,
  SwarmBoardPost,
  SwarmKillFilter,
  SwarmMemberPhase,
  SwarmMemberRecord,
  SwarmMemberState,
  SwarmMemberView,
  SwarmMessagesPage,
  SwarmModelOption,
  SwarmModelRef,
  SwarmPluginConfig,
  SwarmPostKind,
  SwarmStatePayload,
  SwarmStateSnapshot,
  SwarmView,
  SwarmWakeMode,
  SwarmWorkspaceMode,
} from '../shared/types.ts'
import { headSeqOf, patchMember, upsertMember, withPost } from './state.ts'
import { SwarmStore } from './store.ts'
import {
  cleanupOrphanWorkspaces,
  cleanupWorkerWorkspace,
  findGitRepoRoot,
  inspectWorkspaceSafety,
  isSameOrWithinPath,
  provisionWorkerWorkspace,
  type OrphanWorkspaceCleanupResult,
} from './workspace.ts'

const DEFAULT_WAIT_TIMEOUT_MS = 120_000
const MAX_WAIT_TIMEOUT_MS = 300_000

const NORMAL_STOP_REASONS = new Set([
  'completed',
  'end_turn',
  'stop',
  'done',
  'idle',
  'success',
  'pause_turn',
])

const READ_ONLY_BLOCKED_TOOLS = new Set([
  'write',
  'edit',
  'multi_edit',
  'multiedit',
  'apply_patch',
  'patch',
  'delete',
  'remove',
  'move',
  'rename',
  'mkdir',
  'notebook_edit',
  'write_file',
  'edit_file',
  'delete_file',
  'create_file',
  'remove_file',
  'move_file',
  'rename_file',
  'replace_file_content',
  'multi_replace_file_content',
  'write_to_file',
  'append_file',
  'save_file',
  'patch_file',
  'str_replace_editor',
  'insert_text',
])

const READ_ONLY_BLOCKED_TOOL_PREFIXES = [
  'write_',
  'edit_',
  'delete_',
  'create_',
  'remove_',
  'move_',
  'rename_',
  'patch_',
  'apply_patch',
] as const

const READ_ONLY_BLOCKED_TOOL_KINDS = new Set(['edit', 'delete', 'move'])

const SHELL_TOOL_NAMES = new Set(['bash', 'pwsh', 'powershell', 'shell', 'run_command', 'terminal', 'pty'])

function stripShellQuotedStrings(command: string): string {
  return command
    .replace(/'[^']*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
}

function extractShellCommandText(args: unknown): string | undefined {
  if (typeof args === 'string') return args
  if (!args || typeof args !== 'object') return undefined
  const rec = args as Record<string, unknown>
  for (const key of ['command', 'cmd', 'CommandLine', 'script', 'input']) {
    if (typeof rec[key] === 'string' && rec[key].trim()) return rec[key]
  }
  return undefined
}

function findMutatingShellOperation(args: unknown): string | undefined {
  const raw = extractShellCommandText(args)
  if (!raw) return undefined
  const unquoted = stripShellQuotedStrings(raw)

  const gitWrite = unquoted.match(
    /(?:^|[;&|\n]\s*)git(?:\s+-[cC]\s+\S+)*\s+(add|commit|push|merge|rebase|reset|checkout|switch|cherry-pick|revert|clean|apply|am|stash|tag|rm|mv)\b/i,
  )
  if (gitWrite) return `git ${gitWrite[1]!.toLowerCase()}`

  if (/(?:^|[;&|\n]\s*)git(?:\s+-[cC]\s+\S+)*\s+branch\s+-[dDmM]\b/i.test(unquoted)) {
    return 'git branch mutation'
  }

  const fsCmd = unquoted.match(
    /(?:^|[;&|\n]\s*)(?:sudo\s+)?(rm|mv|cp|mkdir|rmdir|touch|truncate|chmod|chown|install|dd|tee)\b/,
  )
  if (fsCmd) return fsCmd[1]!

  const inplace = unquoted.match(/(?:^|[;&|\n]\s*)(sed|perl)\b[^\n;&|]*\s-i(?:\b|\S)/)
  if (inplace) return `${inplace[1]!} -i`

  const pkgMut = unquoted.match(
    /(?:^|[;&|\n]\s*)(?:sudo\s+)?(npm|pnpm|yarn|bun|pip|pip3|uv|cargo|apt|apt-get|brew)\s+(install|i|add|remove|rm|uninstall|update|upgrade|publish|link|unlink)\b/i,
  )
  if (pkgMut) return `${pkgMut[1]!.toLowerCase()} ${pkgMut[2]!.toLowerCase()}`

  // Detect output file redirection (`>` / `>>`) while allowing fd merges (`2>&1`) and `/dev/null`.
  const redir = unquoted.match(/(?:^|[^0-9&])(>>?)\s*(?!&|\/dev\/null\b)(\S+)/)
  if (redir) return `output redirection (${redir[1]})`

  return undefined
}

function isMutatingToolName(toolName: string, toolKind?: string): boolean {
  if (toolKind && READ_ONLY_BLOCKED_TOOL_KINDS.has(toolKind.toLowerCase())) return true
  const normalized = toolName.trim().toLowerCase()
  if (READ_ONLY_BLOCKED_TOOLS.has(normalized)) return true
  return READ_ONLY_BLOCKED_TOOL_PREFIXES.some(prefix => normalized.startsWith(prefix))
}

type ClassifiedStopReason = 'normal' | 'aborted' | 'refusal' | 'max-tokens' | 'error'

function classifyStopReason(stopReason: string | undefined): ClassifiedStopReason {
  if (!stopReason) return 'normal'
  const normalized = stopReason.trim().toLowerCase()
  if (!normalized || NORMAL_STOP_REASONS.has(normalized)) return 'normal'
  if (normalized === 'aborted' || normalized === 'cancelled' || normalized === 'canceled') return 'aborted'
  if (normalized === 'refusal' || normalized === 'declined') return 'refusal'
  if (normalized === 'max-tokens' || normalized === 'max_tokens' || normalized === 'length') return 'max-tokens'
  return 'error'
}

function normalizeReasoningEffort(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function isResetReasoningEffort(raw: string): boolean {
  return raw.trim().toLowerCase() === 'default'
}

function sanitizeModelRef(
  ref: Readonly<{ provider: string; model: string; reasoningEffort?: string }> | undefined,
): SwarmModelRef | undefined {
  if (!ref?.provider || !ref.model) return undefined
  const effort = normalizeReasoningEffort(ref.reasoningEffort)
  return {
    provider: ref.provider,
    model: ref.model,
    ...(effort ? { reasoningEffort: effort } : {}),
  }
}

function extractModelReasoningMeta(entry: DshLlmModelEntry): {
  readonly reasoningEfforts?: readonly string[]
  readonly defaultReasoningEffort?: string
} {
  let efforts: string[] | undefined
  if (entry.reasoningEfforts === false) {
    efforts = []
  } else if (Array.isArray(entry.reasoning?.efforts)) {
    efforts = entry.reasoning.efforts
      .map(v => (typeof v === 'string' ? v.trim() : ''))
      .filter(Boolean)
  } else if (Array.isArray(entry.reasoningEfforts)) {
    efforts = entry.reasoningEfforts
      .map(v => (typeof v === 'string' ? v.trim() : ''))
      .filter(Boolean)
  } else if (entry.reasoningEfforts && typeof entry.reasoningEfforts === 'object') {
    efforts = Object.keys(entry.reasoningEfforts)
      .map(k => k.trim())
      .filter(Boolean)
  }

  const uniqueEfforts = efforts ? [...new Set(efforts)] : undefined
  const defaultEffort = normalizeReasoningEffort(entry.reasoning?.defaultEffort ?? entry.defaultReasoningEffort)
  return {
    ...(uniqueEfforts !== undefined ? { reasoningEfforts: uniqueEfforts } : {}),
    ...(defaultEffort ? { defaultReasoningEffort: defaultEffort } : {}),
  }
}

function formatModelRouteLabel(ref: SwarmModelRef): string {
  return ref.reasoningEffort
    ? `${ref.provider}/${ref.model} (effort=${ref.reasoningEffort})`
    : `${ref.provider}/${ref.model}`
}

export interface SwarmAddParams {
  readonly name: string
  readonly brief: string
  readonly model?: string
  readonly reasoningEffort?: string
  readonly workspace?: SwarmWorkspaceMode
  readonly fork?: string
  readonly isolated?: boolean
  readonly readOnly?: boolean
  readonly n?: number
  readonly tasks?: readonly string[]
  /** Optional explicit DSH subagent backend provider (e.g. `spawn`, `fork`, `codex`, `claude-code`). */
  readonly provider?: string
}

export interface SwarmModelSwitchParams {
  readonly name?: string
  readonly model?: string
  readonly reasoningEffort?: string
  readonly reason?: string
}

export interface SwarmResumeParams {
  readonly name: string
  readonly message?: string
  readonly model?: string
  readonly reasoningEffort?: string
}

export interface SwarmReplaceParams {
  readonly name: string
  readonly newName?: string
  readonly brief?: string
  readonly model?: string
  readonly reasoningEffort?: string
  readonly isolated?: boolean
  readonly readOnly?: boolean
  readonly preserveWorkspace?: boolean
  readonly provider?: string
}

export interface SwarmKillOptions {
  readonly name?: string
  readonly names?: readonly string[]
  readonly filter?: SwarmKillFilter
  readonly force?: boolean
  readonly isUser?: boolean
}

export interface SwarmKillResult {
  readonly killed: string
  readonly killedNames: readonly string[]
  readonly skipped: readonly { readonly name: string; readonly reason: string }[]
  readonly cleanedWorkspace: boolean
  readonly view: SwarmView
}

export interface SwarmReadBoardParams {
  readonly since?: number
  readonly limit?: number
  readonly seqs?: readonly number[]
}

export interface SwarmReadBoardResult {
  readonly head: number
  readonly totalPosts: number
  readonly lastReadSeq: number
  readonly unread: number
  readonly posts: readonly SwarmBoardPost[]
}

export interface SwarmWaitParams {
  readonly since: number
  readonly mentionsOnly?: boolean
  readonly timeoutMs?: number
  readonly signal: AbortSignal
}

export interface SwarmWaitResult {
  readonly woken: boolean
  readonly immediate: boolean
  readonly timedOut?: boolean
  readonly head: number
  readonly since: number
  readonly posts: readonly SwarmBoardPost[]
}

export interface SwarmGetViewOptions {
  readonly includeModels?: boolean
  readonly etag?: string
  readonly since?: number
  readonly known?: number
  readonly tail?: number
}

interface BoardWaiter {
  readonly memberName: string
  readonly sessionId: string
  readonly since: number
  readonly mentionsOnly: boolean
  readonly resolve: (result: SwarmWaitResult) => void
  readonly reject: (err: Error) => void
  readonly cleanup: () => void
}

interface CoordinatorGuardState {
  goalActive: boolean
  /**
   * True only between a fresh kickoff (`/swarm <goal>` or initial `title` before any worker exists)
   * and the first worker spawn (`addWorkers`). Only while `awaitingInitialSpawn` is true does
   * `0 live workers` count as a kickoff stall; once workers have been spawned and later all killed,
   * returning to `0 live workers` cleanly disarms the guard instead of looping.
   */
  awaitingInitialSpawn: boolean
  /** Board head sequence at the start of this goal so prior rounds' `[done]` posts do not satisfy it. */
  goalStartSeq: number
  /** Monotonic nudge counter for the current goal; only reset on explicit user action. */
  nudgesSent: number
  timer?: ReturnType<typeof setTimeout>
}

const DEFAULT_COORDINATOR_GUARD_DELAY_MS = 400
const DEFAULT_MAX_COORDINATOR_NUDGES = 2

function extractAgentStatusEvent(
  args: readonly unknown[],
): { readonly id: string; readonly status: 'idle' | 'running' } | undefined {
  const first = args[0]
  if (!first || typeof first !== 'object') return undefined
  const obj = first as {
    readonly id?: unknown
    readonly sessionId?: unknown
    readonly status?: unknown
    readonly agent?: { readonly id?: unknown; readonly status?: unknown }
  }
  const second = args[1]
  const rawId = typeof obj.id === 'string'
    ? obj.id
    : typeof obj.sessionId === 'string'
      ? obj.sessionId
      : typeof obj.agent?.id === 'string'
        ? obj.agent.id
        : undefined
  const rawStatus = (second === 'idle' || second === 'running')
    ? second
    : (obj.status === 'idle' || obj.status === 'running')
      ? obj.status
      : (obj.agent?.status === 'idle' || obj.agent?.status === 'running')
        ? obj.agent.status
        : undefined
  if (!rawId || !rawStatus) return undefined
  return { id: rawId, status: rawStatus }
}

function extractAgentIdEvent(args: readonly unknown[]): string | undefined {
  const first = args[0]
  if (typeof first === 'string' && first) return first
  if (!first || typeof first !== 'object') return undefined
  const obj = first as { readonly id?: unknown; readonly sessionId?: unknown; readonly agent?: { readonly id?: unknown } }
  if (typeof obj.id === 'string') return obj.id
  if (typeof obj.sessionId === 'string') return obj.sessionId
  if (typeof obj.agent?.id === 'string') return obj.agent.id
  return undefined
}

export class SwarmService {
  readonly maxLiveWorkers: number
  readonly enableWorkspaces: boolean
  readonly defaultSpawnProvider: string
  readonly defaultForkProvider: string
  readonly maxBoardPosts: number
  readonly rateLimitPerMinute: number
  readonly maxDepth?: number

  /** Durable board/roster state (storage domain, memory fallback). */
  private readonly store: SwarmStore
  /** Live child activations keyed by child sessionId (used for clean teardown on kill). */
  private readonly activations = new Map<string, DshSubagentActivation>()
  /** Tracks worker sessionIds that explicitly posted during their current turn to avoid duplicate auto-mirrors. */
  private readonly postedInCurrentTurn = new Set<string>()
  /** Tracks worker sessionIds that posted a `[done]` or `@mention` handoff during their current turn. */
  private readonly actionablePostInTurn = new Set<string>()
  /** Counts consecutive premature stops (no `[done]` / no `@mention` handoff) per worker sessionId. */
  private readonly workerPrematureStops = new Map<string, number>()
  /** Deduplicates crash alerts when both `activation.result` and `subagent/end` fire for the same failure. */
  private readonly reportedFailureForTurn = new Set<string>()
  /** Tracks worker sessionIds intentionally interrupted/disposed by kill, replace, or interrupt. */
  private readonly interrupting = new Set<string>()
  /** Tracks board seqs directly delivered to idle members via `sendMessage` for park-guard accounting. */
  private readonly deliveredDirectSeqs = new Map<string, Set<number>>()
  /** Active `swarm_wait` waiters keyed by root sessionId. */
  private readonly waiters = new Map<string, Set<BoardWaiter>>()
  /** Sliding-window timestamps per `${rootId}:${author}` for per-member board rate limiting. */
  private readonly postRateWindows = new Map<string, number[]>()
  /** Per-root coordinator continuation guard state (prevents premature idle stalls with 0 working workers). */
  private readonly coordinatorGuards = new Map<string, CoordinatorGuardState>()
  /** Tracks root sessionIds whose coordinator has entered `running` so direct board deliveries can be marked read on turn end. */
  private readonly coordinatorRunning = new Set<string>()
  /** Optional workspace base directory override (used in tests). */
  workspaceRootDir?: string
  /** Debounce delay before nudging an idle coordinator with 0 working workers (overridable in tests). */
  coordinatorGuardDelayMs = DEFAULT_COORDINATOR_GUARD_DELAY_MS
  /** Maximum automatic continuation nudges per stall episode before disarming. */
  maxCoordinatorNudges = DEFAULT_MAX_COORDINATOR_NUDGES
  /** Maximum automatic continuation nudges for a worker that ends a turn prematurely without `[done]` or `@mention`. */
  maxWorkerNudges = DEFAULT_MAX_COORDINATOR_NUDGES

  constructor(
    private readonly ctx: DshHostContext,
    config: SwarmPluginConfig = {},
  ) {
    const configuredMax = Math.max(1, config.maxLiveWorkers ?? 10)
    const hostCap = typeof ctx.subagents.maxActiveSubagents === 'number' && ctx.subagents.maxActiveSubagents >= 1
      ? ctx.subagents.maxActiveSubagents
      : undefined
    this.maxLiveWorkers = hostCap !== undefined ? Math.min(configuredMax, hostCap) : configuredMax
    this.enableWorkspaces = config.enableWorkspaces !== false
    this.defaultSpawnProvider = config.defaultSpawnProvider ?? 'spawn'
    this.defaultForkProvider = config.defaultForkProvider ?? 'fork'
    this.maxBoardPosts = Math.max(20, config.maxBoardPosts ?? 300)
    this.rateLimitPerMinute = Math.max(0, config.rateLimitPerMinute ?? 30)
    if (typeof config.maxDepth === 'number' && Number.isInteger(config.maxDepth) && config.maxDepth >= 1) {
      this.maxDepth = config.maxDepth
    }
    const configuredWorkspaceRoot = config.workspaceRootDir?.trim()
    if (configuredWorkspaceRoot) {
      this.workspaceRootDir = configuredWorkspaceRoot
    }
    this.store = new SwarmStore(this.maxLiveWorkers)
  }

  async init(): Promise<void> {
    await this.store.open(this.ctx)
    this.ctx.effect(() => () => {
      this.rejectAllWaiters('Swarm plugin unloaded.')
      this.clearAllCoordinatorGuards()
      this.coordinatorRunning.clear()
      this.deliveredDirectSeqs.clear()
      this.workerPrematureStops.clear()
      this.actionablePostInTurn.clear()
      for (const activation of this.activations.values()) {
        void activation.dispose().catch(() => undefined)
      }
      this.activations.clear()
      return this.store.close()
    }, 'dsh-plugin-swarm: store & waiters')

    // When a swarm worker finishes a turn without calling `swarm_post`, automatically
    // nudge premature stops or mirror its final assistant text to the shared board.
    this.ctx.on('subagent/end', (info: DshSubagentRunEndInfo) => {
      void this.handleSubagentEnd(info).catch(() => undefined)
    })

    // Register monotonic tool guard for read-only and isolated workers when DSH exposes `ctx.tools.guard`.
    if (typeof this.ctx.tools.guard === 'function') {
      this.ctx.effect(
        () => this.ctx.tools.guard!((execution) => this.guardToolExecution(execution)),
        'dsh-plugin-swarm: tool guard',
      )
    }

    // Clear per-turn markers whenever a child starts a new turn.
    this.ctx.on('subagent/start', (info: { readonly id: string }) => {
      this.postedInCurrentTurn.delete(info.id)
      this.actionablePostInTurn.delete(info.id)
      this.reportedFailureForTurn.delete(info.id)
      this.interrupting.delete(info.id)
      this.markMemberRunning(info.id)
      const childAgent = this.ctx.agents.get(info.id)
      if (childAgent && this.isReadOnly(childAgent)) {
        void this.applyReadOnlySandbox(info.id)
      }
    })

    // Watch coordinator status transitions so an active swarm does not silently stall
    // when the coordinator ends its turn with 0 working workers and no `[done]` post.
    this.ctx.on('agent/status', (...args: unknown[]) => {
      this.handleAgentStatus(args)
    })

    this.ctx.on('agent/disposed', (...args: unknown[]) => {
      const id = extractAgentIdEvent(args)
      if (id) {
        this.clearCoordinatorGuard(id)
        this.coordinatorRunning.delete(id)
        this.deliveredDirectSeqs.delete(id)
        this.workerPrematureStops.delete(id)
        this.actionablePostInTurn.delete(id)
      }
    })
  }

  /** Mark a root session's swarm goal as actively in flight (resets continuation-guard nudge budget). */
  markGoalActive(
    root: DshAgent,
    options: { readonly awaitingInitialSpawn?: boolean } = {},
  ): void {
    const existing = this.coordinatorGuards.get(root.id)
    if (existing?.timer !== undefined) {
      clearTimeout(existing.timer)
      existing.timer = undefined
    }
    const goalStartSeq = headSeqOf(this.stateOf(root.session))
    this.coordinatorGuards.set(root.id, {
      goalActive: true,
      awaitingInitialSpawn: options.awaitingInitialSpawn !== false,
      goalStartSeq,
      nudgesSent: 0,
    })
  }

  /**
   * Transition the coordinator continuation guard once workers have been spawned.
   * Preserves `nudgesSent` on agent-initiated spawns so a guard-triggered respawn cannot
   * infinitely reset the nudge budget; only explicit user spawns (`isUser: true`) reset it.
   */
  private recordWorkersSpawned(root: DshAgent, isUser: boolean): void {
    const existing = this.coordinatorGuards.get(root.id)
    if (existing) {
      if (existing.timer !== undefined) {
        clearTimeout(existing.timer)
        existing.timer = undefined
      }
      existing.goalActive = true
      existing.awaitingInitialSpawn = false
      if (isUser) {
        existing.nudgesSent = 0
      }
      return
    }
    this.coordinatorGuards.set(root.id, {
      goalActive: true,
      awaitingInitialSpawn: false,
      goalStartSeq: headSeqOf(this.stateOf(root.session)),
      nudgesSent: 0,
    })
  }

  /** Resolve the live root Agent for a caller (coordinator or worker). */
  rootOf(caller: DshAgent): DshAgent {
    try {
      return this.ctx.subagents.rootOf(caller)
    } catch {
      return caller
    }
  }

  /** Read the current swarm snapshot for a root session (synchronous, in memory). */
  stateOf(rootSession: DshSession): SwarmStateSnapshot {
    return this.store.get(rootSession.id)
  }

  /** Apply one pure snapshot transition for a root agent. */
  private updateState(
    root: DshAgent,
    transition: (state: SwarmStateSnapshot) => SwarmStateSnapshot,
  ): SwarmStateSnapshot {
    return this.store.update(root.id, transition)
  }

  /** Apply one pure snapshot transition and await durable confirmation from the storage domain. */
  private updateStateDurable(
    root: DshAgent,
    transition: (state: SwarmStateSnapshot) => SwarmStateSnapshot,
  ): Promise<SwarmStateSnapshot> {
    return this.store.updateDurable(root.id, transition)
  }

  /** True when board/roster writes are backed by an active storage domain without unrecovered errors. */
  get isDurable(): boolean {
    return this.store.isDurable
  }

  /** Most recent storage persistence error message, if any. */
  get persistenceError(): string | undefined {
    return this.store.lastError
  }

  /** Check whether a swarm is active on the caller's root session. */
  isActive(caller: DshAgent): boolean {
    const root = this.rootOf(caller)
    return this.stateOf(root.session).active
  }

  /** Look up the Swarm member record for a live Agent, if registered in an active swarm. */
  memberRecordOf(agent: DshAgent | undefined): SwarmMemberRecord | undefined {
    if (!agent) return undefined
    const root = this.rootOf(agent)
    const state = this.stateOf(root.session)
    if (!state.active) return undefined
    return state.members.find(m => m.sessionId === agent.id)
  }

  /** True when the calling agent is a worker running in isolated (blind / zero-context) mode. */
  isIsolated(caller: DshAgent | undefined): boolean {
    return this.memberRecordOf(caller)?.isolated === true
  }

  /** True when the calling agent is a worker running in host-enforced read-only mode. */
  isReadOnly(caller: DshAgent | undefined): boolean {
    return this.memberRecordOf(caller)?.readOnly === true
  }

  /** Monotonic host-side tool guard enforcing `read_only` and `isolated` boundaries. */
  guardToolExecution(execution: Readonly<DshToolExecution>): string | undefined {
    const agent = execution.agent
    if (!agent) return undefined
    const member = this.memberRecordOf(agent)
    if (!member || member.killed) return undefined

    const normalizedName = execution.name.trim().toLowerCase()
    if (member.isolated && normalizedName === 'swarm_read') {
      return `Isolated worker @${member.name} cannot read board history via "swarm_read".`
    }

    if (member.readOnly) {
      if (isMutatingToolName(execution.name, execution.definition?.kind)) {
        return `Read-only worker @${member.name} cannot invoke mutating tool "${execution.name}".`
      }
      if (SHELL_TOOL_NAMES.has(normalizedName)) {
        const mutatingOp = findMutatingShellOperation(execution.arguments ?? execution.args)
        if (mutatingOp) {
          return `Read-only worker @${member.name} cannot execute mutating shell command (${mutatingOp}). Only read-only inspection and verification commands are permitted.`
        }
      }
    }

    return undefined
  }

  /** Resolve the roster name of a live Agent (`coordinator` or its registered worker name). */
  rosterNameOf(agent: DshAgent): string {
    const root = this.rootOf(agent)
    if (agent.id === root.id) return COORDINATOR_NAME
    const state = this.stateOf(root.session)
    const found = state.members.find(m => m.sessionId === agent.id)
    if (found) return found.name
    try {
      const names = this.ctx.subagents.namesOf(agent)
      return names.self
    } catch {
      return agent.id
    }
  }

  /** Compute live lifecycle state for a member record. */
  computeMemberState(member: SwarmMemberRecord): SwarmMemberState {
    if (member.killed) return 'killed'
    const live = this.ctx.agents.get(member.sessionId)
    if (!live) return 'stopped'
    return live.status === 'running' ? 'working' : 'waiting'
  }

  /** Build a complete client/tool view of the swarm for a root agent. */
  async getView(root: DshAgent, includeModels = false): Promise<SwarmView> {
    const payload = await this.getStatePayload(root, { includeModels })
    if ('unchanged' in payload) {
      return this.buildFullView(root, includeModels)
    }
    return payload
  }

  /** Build a conditional / delta / tail-windowed Swarm state payload for HTTP polling. */
  async getStatePayload(root: DshAgent, options: SwarmGetViewOptions = {}): Promise<SwarmStatePayload> {
    const state = this.stateOf(root.session)
    const fullView = await this.buildFullView(root, options.includeModels === true)

    if (options.etag && !options.includeModels && options.etag === fullView.etag) {
      return {
        sessionId: root.id,
        unchanged: true,
        etag: fullView.etag,
      }
    }

    // Incremental delta when client's prefix anchor `(known, since)` matches the append-only log.
    if (
      options.since !== undefined
      && options.known !== undefined
      && Number.isInteger(options.known)
      && options.known >= 0
      && options.known <= state.posts.length
    ) {
      const anchorOk = options.known === 0
        ? options.since === 0
        : state.posts[options.known - 1]?.seq === options.since
      if (anchorOk) {
        return {
          ...fullView,
          delta: true,
          since: options.since,
          posts: state.posts.slice(options.known),
        }
      }
    }

    // Tail windowing (when requested by UI).
    if (options.tail !== undefined && Number.isInteger(options.tail) && options.tail > 0 && state.posts.length > options.tail) {
      const offset = state.posts.length - options.tail
      return {
        ...fullView,
        postsOffset: offset,
        posts: state.posts.slice(offset),
      }
    }

    return fullView
  }

  /** Fetch an earlier slice of board messages for UI pagination or `#seq` jump. */
  getMessagesPage(
    root: DshAgent,
    options: { readonly beforeSeq?: number; readonly fromSeq?: number; readonly limit?: number } = {},
  ): SwarmMessagesPage {
    const state = this.stateOf(root.session)
    const limit = Math.min(500, Math.max(1, options.limit ?? 200))
    const posts = state.posts

    let endIdx = posts.length
    if (options.beforeSeq !== undefined) {
      const idx = posts.findIndex(p => p.seq >= options.beforeSeq!)
      endIdx = idx === -1 ? posts.length : idx
    }

    let startIdx = Math.max(0, endIdx - limit)
    if (options.fromSeq !== undefined) {
      const targetIdx = posts.findIndex(p => p.seq >= options.fromSeq!)
      if (targetIdx >= 0 && targetIdx < startIdx) {
        startIdx = targetIdx
      }
    }

    return {
      sessionId: root.id,
      totalPosts: posts.length,
      offset: startIdx,
      ...(options.beforeSeq !== undefined ? { beforeSeq: options.beforeSeq } : {}),
      posts: posts.slice(startIdx, endIdx),
    }
  }

  /** Read messages from the full append-only board and advance caller's `lastReadSeq` cursor. */
  async readBoard(caller: DshAgent, params: SwarmReadBoardParams = {}): Promise<SwarmReadBoardResult> {
    const root = this.rootOf(caller)
    const state = this.stateOf(root.session)
    const callerName = this.rosterNameOf(caller)
    const selfRecord = state.members.find(m => m.name === callerName)
    if (selfRecord?.isolated) {
      throw new Error(`Permission denied: @${callerName} is running in isolated (blind) mode and cannot read board history.`)
    }
    const head = headSeqOf(state)
    const limit = Math.min(200, Math.max(1, params.limit ?? 20))

    let selected: SwarmBoardPost[]
    if (params.seqs && params.seqs.length > 0) {
      const wanted = new Set(params.seqs)
      selected = state.posts.filter(p => wanted.has(p.seq))
    } else if (params.since !== undefined) {
      selected = state.posts.filter(p => p.seq > params.since!).slice(0, limit)
    } else {
      selected = state.posts.slice(-limit)
    }

    const maxReturnedSeq = selected.length > 0 ? selected[selected.length - 1]!.seq : 0
    if (state.active && maxReturnedSeq > 0) {
      this.recordMemberRead(root, callerName, maxReturnedSeq)
    }

    const updatedState = this.stateOf(root.session)
    const updatedMember = updatedState.members.find(m => m.name === callerName)
    const lastReadSeq = updatedMember?.lastReadSeq ?? maxReturnedSeq
    const unread = updatedState.posts.filter(p => p.seq > lastReadSeq).length

    return {
      head,
      totalPosts: updatedState.posts.length,
      lastReadSeq,
      unread,
      posts: selected,
    }
  }

  /**
   * Block until a matching board message arrives after `since` (or return immediately if one
   * already exists — `wait_check` prevents lost wakeups).
   */
  async waitForBoard(caller: DshAgent, params: SwarmWaitParams): Promise<SwarmWaitResult> {
    const root = this.rootOf(caller)
    await this.activate(root)

    const callerName = this.rosterNameOf(caller)
    const state = this.stateOf(root.session)
    const selfRecord = state.members.find(m => m.name === callerName)

    if (selfRecord?.killed) {
      throw new Error(`Member "@${callerName}" has been killed and cannot wait on the board.`)
    }

    const isIsolated = selfRecord?.isolated === true
    const mentionsOnly = isIsolated ? true : params.mentionsOnly !== false
    const since = isIsolated
      ? Math.max(0, Math.floor(params.since), selfRecord?.spawnSeq ?? 0)
      : Math.max(0, Math.floor(params.since))

    const activeMembers = state.members.filter(m => !m.killed)
    const activeNames = activeMembers.map(m => m.name)
    const isolatedNames = new Set(activeMembers.filter(m => m.isolated).map(m => m.name))
    const head = headSeqOf(state)
    const postsAfter = state.posts.filter(p => p.seq > since)
    const visiblePostsAfter = isIsolated
      ? postsAfter.filter(p => this.postMatchesWaiter(p, callerName, true, activeNames, isolatedNames))
      : postsAfter

    // `wait_check`: if a matching post already arrived after `since`, wake immediately to prevent lost wakeup.
    const alreadyMatching = visiblePostsAfter.some(p => this.postMatchesWaiter(p, callerName, mentionsOnly, activeNames, isolatedNames))
    if (alreadyMatching) {
      this.recordMemberRead(root, callerName, head)
      this.recordMemberWait(root, callerName, 'working', since)
      return {
        woken: true,
        immediate: true,
        head,
        since,
        posts: visiblePostsAfter,
      }
    }

    params.signal.throwIfAborted()

    const rawTimeout = params.timeoutMs
    const timeoutMs = typeof rawTimeout === 'number' && Number.isFinite(rawTimeout) && rawTimeout > 0
      ? Math.min(MAX_WAIT_TIMEOUT_MS, Math.floor(rawTimeout))
      : DEFAULT_WAIT_TIMEOUT_MS

    const wakeMode: SwarmWakeMode = mentionsOnly ? 'mentions' : 'anything'
    this.recordMemberWait(root, callerName, wakeMode, since)

    return new Promise<SwarmWaitResult>((resolve, reject) => {
      let bucket = this.waiters.get(root.id)
      if (!bucket) {
        bucket = new Set()
        this.waiters.set(root.id, bucket)
      }

      let timer: ReturnType<typeof setTimeout> | undefined

      const onAbort = () => {
        waiter.cleanup()
        this.recordMemberWait(root, callerName, 'working')
        const reason = params.signal.reason
        reject(reason instanceof Error ? reason : new Error('Swarm wait aborted.'))
      }

      const waiter: BoardWaiter = {
        memberName: callerName,
        sessionId: caller.id,
        since,
        mentionsOnly,
        resolve,
        reject,
        cleanup: () => {
          if (timer !== undefined) {
            clearTimeout(timer)
            timer = undefined
          }
          params.signal.removeEventListener('abort', onAbort)
          bucket?.delete(waiter)
          if (bucket && bucket.size === 0) {
            this.waiters.delete(root.id)
          }
        },
      }

      timer = setTimeout(() => {
        waiter.cleanup()
        this.recordMemberWait(root, callerName, 'working')
        const latestState = this.stateOf(root.session)
        resolve({
          woken: false,
          immediate: false,
          timedOut: true,
          head: headSeqOf(latestState),
          since,
          posts: [],
        })
      }, timeoutMs)

      bucket.add(waiter)
      params.signal.addEventListener('abort', onAbort, { once: true })
    })
  }

  /** Activate Swarm on a root session and ensure `coordinator` is on the roster. */
  async activate(root: DshAgent, title?: string): Promise<SwarmView> {
    const state = this.stateOf(root.session)
    const nextTitle = title?.trim()
    const needsHeaderUpdate = !state.active
      || (Boolean(nextTitle) && nextTitle !== state.title)
      || state.maxLiveWorkers !== this.maxLiveWorkers
    const needsCoordinator = !state.members.some(m => m.name === COORDINATOR_NAME)

    if (needsHeaderUpdate || needsCoordinator) {
      const coordRecord: SwarmMemberRecord | undefined = needsCoordinator
        ? {
            name: COORDINATOR_NAME,
            sessionId: root.id,
            role: 'coordinator',
            backend: 'root',
            ...(this.modelRefOf(root) ? { model: this.modelRefOf(root) } : {}),
            workspaceMode: 'inherit',
            workspacePath: this.cwdOf(root),
            killed: false,
            createdAt: Date.now(),
            lastReadSeq: headSeqOf(state),
            lastNudgedSeq: 0,
            wakeMode: 'mentions',
          }
        : undefined

      this.updateState(root, current => ({
        ...current,
        active: true,
        ...(nextTitle ? { title: nextTitle } : {}),
        maxLiveWorkers: this.maxLiveWorkers,
        ...(coordRecord && !current.members.some(m => m.name === COORDINATOR_NAME)
          ? { members: upsertMember(current.members, coordRecord) }
          : {}),
      }))
    }
    return this.getView(root)
  }

  /** Set the Swarm title (coordinator or user only). */
  async setTitle(caller: DshAgent, title: string, isUser = false): Promise<SwarmView> {
    const root = this.rootOf(caller)
    if (!isUser && caller.id !== root.id) {
      throw new Error('Only the coordinator (or user) can change the swarm title.')
    }
    const trimmed = title.trim()
    if (!trimmed) throw new Error('Swarm title must not be empty.')
    const stateBefore = this.stateOf(root.session)
    const shouldArmKickoffGuard = !isUser
      && !this.coordinatorGuards.has(root.id)
      && stateBefore.title === 'Swarm'
      && stateBefore.members.every(m => m.role !== 'worker')
    const view = await this.activate(root, trimmed)
    if (shouldArmKickoffGuard) {
      this.markGoalActive(root, { awaitingInitialSpawn: true })
      return this.getView(root)
    }
    return view
  }

  /** List available models across all registered DSH LLM providers. */
  async listModels(caller: DshAgent, all = false): Promise<SwarmModelOption[]> {
    const llm = this.ctx.get<DshHostContext['llm']>('llm')
    const current = this.modelRefOf(caller)
    const results: SwarmModelOption[] = []
    const seen = new Set<string>()

    if (llm) {
      const providers = llm.listProviders()
      for (const provider of providers) {
        try {
          const models = await llm.listModels(provider.id)
          for (const model of models) {
            const key = `${provider.id}/${model.id}`
            if (seen.has(key)) continue
            seen.add(key)
            const reasoningMeta = extractModelReasoningMeta(model)
            results.push({
              provider: provider.id,
              providerName: provider.name,
              id: model.id,
              name: model.name,
              ...(model.description ? { description: model.description } : {}),
              display: key,
              ...reasoningMeta,
            })
          }
        } catch {
          // Skip providers whose catalog cannot be queried right now.
        }
      }
    }

    if (current) {
      const key = `${current.provider}/${current.model}`
      if (!seen.has(key)) {
        results.unshift({
          provider: current.provider,
          providerName: current.provider,
          id: current.model,
          name: current.model,
          display: key,
        })
      }
    }

    if (!all && results.length > 20) {
      return results.slice(0, 20)
    }
    return results
  }

  /** Spawn one or more workers (`single`, `n`, or `tasks[]`) and post their public brief on the board. */
  async addWorkers(
    caller: DshAgent,
    params: SwarmAddParams,
    signal: AbortSignal,
    isUser = false,
  ): Promise<{ readonly spawned: readonly SwarmMemberView[]; readonly view: SwarmView }> {
    const root = this.rootOf(caller)
    await this.activate(root)

    const brief = params.brief?.trim() ?? ''
    if (!brief) {
      throw new Error('`brief` is required when adding a worker: describe what it owns and what done looks like.')
    }

    const expanded = expandRosterNames(params.name, params.n, params.tasks)
    if (!expanded.ok) throw new Error(expanded.error)
    const workerNames = expanded.names

    const state = this.stateOf(root.session)
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller)
    const callerRecord = state.members.find(m => m.name === callerName)
    if (!isUser && callerRecord?.killed) {
      throw new Error(`Permission denied: @${callerName} was killed and cannot add workers.`)
    }

    const liveWorkers = state.members.filter(m => m.role === 'worker' && !m.killed)
    if (liveWorkers.length + workerNames.length > state.maxLiveWorkers) {
      const doneNames = liveWorkers
        .filter(m => m.doneSeq !== undefined && this.computeMemberState(m) !== 'working')
        .map(m => `@${m.name}`)
      const failedNames = liveWorkers
        .filter(m => m.phase === 'failed')
        .map(m => `@${m.name}`)
      const stoppedNames = liveWorkers
        .filter(m => this.computeMemberState(m) === 'stopped' && m.phase !== 'failed')
        .map(m => `@${m.name}`)
      const hints: string[] = []
      if (doneNames.length > 0) {
        hints.push(`Finished ([done]): ${doneNames.join(', ')} — free slots with \`swarm({ action: "kill", filter: "done" })\``)
      }
      if (failedNames.length > 0) {
        hints.push(`Failed: ${failedNames.join(', ')} — recover with \`resume\`, hand off with \`replace\` (0 net slots), or free with \`swarm({ action: "kill", filter: "failed" })\``)
      }
      if (stoppedNames.length > 0) {
        hints.push(`Stopped: ${stoppedNames.join(', ')} — revive with \`resume\`, hand off with \`replace\`, or free with \`kill\``)
      }
      if (hints.length === 0) {
        hints.push('Kill finished/unneeded workers first, or use `replace` to swap a worker at 0 net slots')
      }
      throw new Error(
        `Swarm worker limit reached (${liveWorkers.length}/${state.maxLiveWorkers} live). `
        + `Cannot add ${workerNames.length} worker(s). ${hints.join('. ')}.`,
      )
    }

    for (const workerName of workerNames) {
      const existing = state.members.find(m => m.name === workerName)
      if (existing) {
        if (existing.killed) {
          throw new Error(
            `Worker name "${workerName}" was already used and killed in this swarm. `
            + `Killed names cannot be reused (to preserve #seq board history); pick a new name such as "${workerName}-2".`,
          )
        }
        throw new Error(`Worker "${workerName}" already exists in this swarm. Pick a different name or message @${workerName}.`)
      }
    }

    const callerIsIsolated = !isUser && callerRecord?.isolated === true
    const callerIsReadOnly = !isUser && callerRecord?.readOnly === true
    if (callerIsIsolated && params.isolated === false) {
      throw new Error(`Permission denied: isolated worker @${callerName} cannot spawn non-isolated helpers.`)
    }
    if (callerIsReadOnly && params.readOnly === false) {
      throw new Error(`Permission denied: read-only worker @${callerName} cannot spawn writable helpers.`)
    }
    const isolated = params.isolated === true || callerIsIsolated
    const readOnly = params.readOnly === true || callerIsReadOnly

    if (isolated && params.fork?.trim()) {
      throw new Error('Cannot combine `isolated: true` with `fork`: isolated workers start with zero conversation and board context.')
    }

    const workspaceMode: SwarmWorkspaceMode = params.workspace ?? 'inherit'
    if (readOnly && workspaceMode !== 'inherit') {
      throw new Error(`Read-only workers must use \`workspace: "inherit"\` (got "${workspaceMode}").`)
    }
    if (workspaceMode !== 'inherit' && !this.enableWorkspaces) {
      throw new Error(`Workspace mode "${workspaceMode}" is disabled by plugin configuration.`)
    }

    // Resolve model & reasoning effort selection (default: inherit caller's current route).
    const modelSelection = await this.resolveModelSelection(caller, {
      model: params.model,
      reasoningEffort: params.reasoningEffort,
      fallbackModel: this.modelRefOf(caller),
    })
    const resolvedModel = modelSelection.modelRef
    const resolvedAgentOptions = modelSelection.agentOptions

    // Resolve spawn parent & backend provider (supports `fork` from coordinator or any member,
    // including killed/stopped members via board-history handover when no longer loaded in memory).
    let spawnParent: DshAgent = caller
    let backend = params.provider ?? this.defaultSpawnProvider
    let forkedFrom: string | undefined
    let coldForkContext: {
      readonly sourceName: string
      readonly sourceState: 'killed' | 'stopped'
      readonly sourceBrief?: string
      readonly sourcePosts: readonly SwarmBoardPost[]
    } | undefined

    if (params.fork) {
      const forkTargetName = params.fork.trim()
      const forkMember = state.members.find(m => m.name === forkTargetName)
      if (!forkMember) {
        throw new Error(`Cannot fork from "${forkTargetName}": no swarm member with that name exists.`)
      }
      const forkAgent = this.ctx.agents.get(forkMember.sessionId)
      forkedFrom = forkTargetName
      if (forkAgent) {
        spawnParent = forkAgent
        backend = params.provider ?? this.defaultForkProvider
      } else {
        const sourcePosts = state.posts
          .filter(p => p.author === forkTargetName || p.mentions.includes(forkTargetName))
          .slice(-15)
        coldForkContext = {
          sourceName: forkTargetName,
          sourceState: forkMember.killed ? 'killed' : 'stopped',
          ...(forkMember.brief ? { sourceBrief: forkMember.brief } : {}),
          sourcePosts,
        }
      }
    }

    const baseCwd = this.cwdOf(caller)
    const spawnedRecords: SwarmMemberRecord[] = []

    for (let idx = 0; idx < workerNames.length; idx += 1) {
      signal.throwIfAborted()
      const workerName = workerNames[idx]!
      const shardTarget = params.tasks?.[idx]
      const assignmentText = shardTarget
        ? `${brief}\n\nAssigned slice: ${shardTarget}`
        : brief

      const provisioned = await provisionWorkerWorkspace({
        mode: workspaceMode,
        baseCwd,
        sessionId: root.id,
        workerName,
        ...(this.workspaceRootDir ? { workspaceRootDir: this.workspaceRootDir } : {}),
      })

      // Public board post announcing the assignment via @mention.
      const boardMessage = `@${workerName} ${assignmentText}`
      const post = await this.appendBoardPostDurable(root, {
        author: isUser ? 'user' : callerName,
        authorRole: isUser ? 'user' : (callerName === COORDINATOR_NAME ? 'coordinator' : 'worker'),
        content: boardMessage,
        mentions: [workerName],
        kind: 'brief',
      })

      const initialPrompt = this.buildWorkerInitialPrompt({
        workerName,
        spawnedBy: callerName,
        title: this.stateOf(root.session).title,
        workspaceMode: provisioned.mode,
        workspacePath: provisioned.workspacePath,
        gitBranch: provisioned.gitBranch,
        assignment: assignmentText,
        boardSeq: post.seq,
        ...(isolated ? { isolated: true } : {}),
        ...(readOnly ? { readOnly: true } : {}),
        ...(coldForkContext ? { coldForkContext } : {}),
      })

      let activation: DshSubagentActivation
      try {
        activation = await this.ctx.subagents.startActivation({
          provider: backend,
          label: `swarm:${workerName}`,
          name: workerName,
          cwd: provisioned.workspacePath,
          prompt: [{ type: 'text', text: initialPrompt }],
          parent: spawnParent,
          signal,
          delivery: 'caller',
          ...(resolvedAgentOptions ? { agentOptions: resolvedAgentOptions } : {}),
          ...(this.maxDepth !== undefined ? { maxDepth: this.maxDepth } : {}),
        })
      } catch (error) {
        // Roll back provisioned worktree/clone on startup failure.
        await cleanupWorkerWorkspace({
          mode: provisioned.mode,
          workspacePath: provisioned.workspacePath,
          baseCwd,
        }).catch(() => undefined)
        throw error
      }

      if (provisioned.mode !== 'inherit') {
        this.registerWorkspaceWritableRoots(root, activation.childId, {
          mode: provisioned.mode,
          ...(provisioned.repoRoot ? { repoRoot: provisioned.repoRoot } : {}),
          workspacePath: provisioned.workspacePath,
          ...(provisioned.provisionedRoot ? { provisionedRoot: provisioned.provisionedRoot } : {}),
        })
      }
      if (readOnly) {
        await this.applyReadOnlySandbox(activation.childId)
      }

      this.activations.set(activation.childId, activation)
      this.watchActivation(root, workerName, activation)

      const record: SwarmMemberRecord = {
        name: workerName,
        sessionId: activation.childId,
        role: 'worker',
        spawnedBy: callerName,
        backend,
        ...(resolvedModel ? { model: resolvedModel } : {}),
        workspaceMode: provisioned.mode,
        workspacePath: provisioned.workspacePath,
        ...(provisioned.gitBranch ? { gitBranch: provisioned.gitBranch } : {}),
        brief: assignmentText,
        ...(forkedFrom ? { forkedFrom } : {}),
        ...(isolated ? { isolated: true } : {}),
        ...(readOnly ? { readOnly: true } : {}),
        spawnSeq: post.seq,
        killed: false,
        createdAt: Date.now(),
        lastReadSeq: post.seq,
        lastNudgedSeq: 0,
        wakeMode: 'working',
        phase: 'running',
      }
      await this.updateStateDurable(root, current => ({ ...current, active: true, members: upsertMember(current.members, record) }))
      spawnedRecords.push(record)
    }

    this.recordWorkersSpawned(root, isUser)
    const view = await this.getView(root)
    const spawnedSet = new Set(spawnedRecords.map(r => r.name))
    return {
      spawned: view.members.filter(m => spawnedSet.has(m.name)),
      view,
    }
  }

  /**
   * Post a message onto the public shared message board and wake/steer any `@mentioned` members.
   */
  async postToBoard(
    caller: DshAgent,
    content: string,
    signal: AbortSignal,
    options: { readonly isUser?: boolean; readonly kind?: SwarmPostKind } = {},
  ): Promise<{ readonly post: SwarmBoardPost; readonly dispatched: readonly string[]; readonly view: SwarmView }> {
    const root = this.rootOf(caller)
    await this.activate(root)

    const trimmed = content.trim()
    if (!trimmed) throw new Error('Message content must not be empty.')

    const state = this.stateOf(root.session)
    const activeMembers = state.members.filter(m => !m.killed)
    const activeNames = activeMembers.map(m => m.name)
    const activeNameSet = new Set(activeNames)

    const isUser = options.isUser === true
    const authorName = isUser ? 'user' : this.rosterNameOf(caller)
    const authorRole: SwarmBoardPost['authorRole'] = isUser
      ? 'user'
      : (authorName === COORDINATOR_NAME ? 'coordinator' : 'worker')

    if (!isUser && options.kind !== 'system') {
      this.checkRateLimit(root.id, authorName)
    }

    if (!isUser && authorRole === 'worker') {
      this.postedInCurrentTurn.add(caller.id)
    }

    const mentions = extractMentions(trimmed, activeNameSet)
    const post = await this.appendBoardPostDurable(root, {
      author: authorName,
      authorRole,
      content: trimmed,
      mentions,
      kind: options.kind ?? 'message',
    })

    if (authorRole === 'worker' && (options.kind ?? 'message') === 'message' && isDonePost(trimmed)) {
      this.recordMemberDone(root, authorName, post.seq)
    }
    if (authorRole === 'coordinator' && (options.kind ?? 'message') === 'message' && isCoordinatorDonePost(trimmed)) {
      this.clearCoordinatorGuard(root.id)
    } else if (isUser) {
      this.resetCoordinatorNudgeBudget(root.id)
    }

    // Wake any members currently blocked in `swarm_wait`.
    const wokenByWait = this.notifyWaiters(root, post)
    for (const wokenName of wokenByWait) {
      if (options.kind !== 'system') {
        this.clearMemberDone(root, wokenName)
      }
    }

    const isolatedNames = new Set(activeMembers.filter(m => m.isolated).map(m => m.name))
    const dispatchTargets = resolveDispatchTargets(mentions, authorName, activeNames, { excludeFromAll: isolatedNames })
    if (!isUser && authorRole === 'worker' && (isDonePost(trimmed) || dispatchTargets.length > 0)) {
      this.actionablePostInTurn.add(caller.id)
      this.workerPrematureStops.delete(caller.id)
    }

    const delivered: string[] = [...wokenByWait]
    const deliveredSet = new Set<string>(wokenByWait)
    const senderAgent = isUser ? root : caller

    for (const targetName of dispatchTargets) {
      if (deliveredSet.has(targetName)) continue
      const target = activeMembers.find(m => m.name === targetName)
      if (!target) continue

      const targetState = this.computeMemberState(target)
      const targetOwner = target.spawnedBy ?? COORDINATOR_NAME
      const recipientHint = target.role === 'coordinator'
        ? `(Board head is now #${post.seq}. Judge this update: assign follow-up work via \`swarm_post\`, land/merge and \`kill\` finished workers, or post \`[done] <summary>\` (no \`@\`) and report to the user if all work is complete.)`
        : `(You were @mentioned as @${targetName} at #${post.seq}. Execute this immediately with your tools — do NOT just acknowledge and stop. Post your update or handoff via \`swarm_post\` — start completion posts with \`@${targetOwner} [done] <summary>\` — then end your turn; do NOT call \`swarm_wait\` after finishing.)`
      const notificationText =
        `[Swarm Board #${post.seq}] @${authorName} posted:\n\n`
        + `${trimmed}\n\n`
        + recipientHint

      try {
        if (target.role === 'coordinator' && isUser) {
          // User directly @mentioned coordinator from the Swarm UI panel.
          if (typeof root.steer === 'function') {
            root.steer({
              id: `swarm-msg-${post.id}`,
              role: 'user',
              content: [{ type: 'text', text: notificationText }],
              source: { kind: 'user' },
            })
            delivered.push(targetName)
            deliveredSet.add(targetName)
            if (targetState !== 'working') {
              this.recordDirectDelivery(target.sessionId, post.seq)
            }
          }
        } else {
          await this.ctx.subagents.sendMessage(
            senderAgent,
            target.sessionId,
            [{ type: 'text', text: notificationText }],
            { signal },
          )
          delivered.push(targetName)
          deliveredSet.add(targetName)
          if (target.role === 'worker' && options.kind !== 'system') {
            this.clearMemberDone(root, targetName)
            this.workerPrematureStops.delete(target.sessionId)
            if (target.phase === 'failed' || targetState === 'stopped') {
              this.recordMemberHealthyRunning(root, targetName)
            }
          }
          if (targetState !== 'working') {
            this.recordDirectDelivery(target.sessionId, post.seq)
          }
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err)
        if (target.role === 'worker') {
          this.recordMemberFailed(root, targetName, 'wake_failed', errMsg)
        }
        // Record delivery warning without losing the board post.
        this.appendBoardPost(root, {
          author: 'system',
          authorRole: 'system',
          content: `Could not wake @${targetName}: ${errMsg}. Try \`swarm({ action: "resume", name: "${targetName}" })\`, \`swarm({ action: "replace", name: "${targetName}" })\` (0 net slots), or \`swarm({ action: "kill", name: "${targetName}" })\`.`,
          mentions: [],
          kind: 'system',
        })
      }
    }

    return { post, dispatched: delivered, view: await this.getView(root) }
  }

  /**
   * Hot-switch a waiting/stopped worker's (or own) model while preserving its full conversation history.
   */
  async switchModel(
    caller: DshAgent,
    params: SwarmModelSwitchParams,
    signal: AbortSignal,
    isUser = false,
  ): Promise<{ readonly member: SwarmMemberView; readonly view: SwarmView }> {
    const root = this.rootOf(caller)
    await this.activate(root)

    const state = this.stateOf(root.session)
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller)
    const targetName = params.name?.trim() || callerName
    const target = state.members.find(m => m.name === targetName)

    if (!target) {
      throw new Error(`No swarm member named "${targetName}".`)
    }
    if (target.killed) {
      throw new Error(`Cannot switch model for killed worker "${targetName}".`)
    }

    // Hierarchical permission check.
    if (!isUser && callerName !== COORDINATOR_NAME && targetName !== callerName && target.spawnedBy !== callerName) {
      throw new Error(`Permission denied: @${callerName} can only change the model of itself or helpers it added.`)
    }

    // Require target to be waiting/stopped unless switching self.
    const liveState = this.computeMemberState(target)
    if (liveState === 'working' && targetName !== callerName) {
      throw new Error(`Worker "${targetName}" is currently working. Wait until it is waiting (idle) before switching its model.`)
    }

    if (!params.model?.trim() && !params.reasoningEffort?.trim()) {
      throw new Error('Specify `model`, `reasoning_effort`, or both when switching model settings.')
    }

    const targetAgent = this.ctx.agents.get(target.sessionId)
    const previousModel = sanitizeModelRef(targetAgent?.model?.current()) ?? target.model ?? this.modelRefOf(targetAgent)
    const modelSelection = await this.resolveModelSelection(caller, {
      model: params.model,
      reasoningEffort: params.reasoningEffort,
      fallbackModel: previousModel ?? this.modelRefOf(caller),
    })
    const nextModel = modelSelection.modelRef
    if (!nextModel) {
      throw new Error(`Cannot change reasoning effort for @${targetName}: current model is unknown. Specify \`model\` explicitly.`)
    }

    if (target.role === 'coordinator') {
      if (!targetAgent?.model) {
        throw new Error('Coordinator model selection API is unavailable in this runtime.')
      }
      targetAgent.model.select(nextModel)
      await this.ctx.sessions.flush(targetAgent.session)
    } else if (typeof this.ctx.subagents.selectModel === 'function') {
      const authority = isUser
        ? ({ kind: 'user' } as const)
        : ({ kind: 'ancestor', agent: callerName === COORDINATOR_NAME ? root : caller } as const)
      await this.ctx.subagents.selectModel(target.sessionId, nextModel, authority, signal)
    } else if (targetAgent?.model) {
      // Compatibility path for DeepSeek Harness 0.2.2-rc.x where `subagents.selectModel` is not yet exposed.
      targetAgent.model.select(nextModel)
      await this.ctx.sessions.flush(targetAgent.session)
    } else {
      const replaceArgs = [
        `action: "replace"`,
        `name: "${targetName}"`,
        ...(params.model?.trim() ? [`model: "${params.model.trim()}"`] : []),
        ...(params.reasoningEffort?.trim() ? [`reasoning_effort: "${params.reasoningEffort.trim()}"`] : []),
      ].join(', ')
      throw new Error(
        `Worker "${targetName}" is stopped and this DSH runtime does not expose cold subagent model selection. `
        + `Use \`swarm({ ${replaceArgs} })\` to switch while preserving its workspace (0 net slots), or resume @${targetName} first.`,
      )
    }

    this.updateState(root, current => ({
      ...current,
      members: patchMember(current.members, targetName, member => ({ ...member, model: nextModel })),
    }))
    const modelRouteLabel = formatModelRouteLabel(nextModel)
    const modelChanged = !previousModel
      || previousModel.provider !== nextModel.provider
      || previousModel.model !== nextModel.model
    const reasonSuffix = params.reason ? ` (${params.reason})` : ''
    const switchSummary = modelChanged
      ? `Switched @${targetName} to model \`${modelRouteLabel}\`${reasonSuffix}.`
      : nextModel.reasoningEffort
        ? `Switched @${targetName} reasoning effort to \`${nextModel.reasoningEffort}\` (model \`${nextModel.provider}/${nextModel.model}\`)${reasonSuffix}.`
        : `Reset @${targetName} reasoning effort to default (model \`${nextModel.provider}/${nextModel.model}\`)${reasonSuffix}.`
    this.appendBoardPost(root, {
      author: 'system',
      authorRole: 'system',
      content: switchSummary,
      mentions: [targetName],
      kind: 'model-switch',
    })

    // Notify the worker about the model/effort switch so it can resume any unfinished work.
    if (target.role === 'worker' && targetName !== callerName) {
      const targetOwner = target.spawnedBy ?? COORDINATOR_NAME
      const switchNotice = modelChanged
        ? `Your model has been switched to ${modelRouteLabel}${reasonSuffix}.`
        : nextModel.reasoningEffort
          ? `Your reasoning effort has been switched to ${nextModel.reasoningEffort} (model ${nextModel.provider}/${nextModel.model})${reasonSuffix}.`
          : `Your reasoning effort has been reset to default (model ${nextModel.provider}/${nextModel.model})${reasonSuffix}.`
      const readMissedHint = target.isolated
        ? ''
        : `read any missed posts via \`swarm_read({ since: ${target.lastReadSeq ?? 0} })\`, `
      try {
        await this.ctx.subagents.sendMessage(
          isUser ? root : caller,
          target.sessionId,
          [{
            type: 'text',
            text: `[Swarm System] ${switchNotice} `
              + `Your conversation history is intact; ${readMissedHint}`
              + `resume unfinished work, report via \`swarm_post\` (use \`@${targetOwner} [done] <summary>\` when finished), and end your turn.`,
          }],
          { signal },
        )
      } catch {
        // Non-fatal if the worker cannot immediately accept a wake-up message.
      }
    }

    const view = await this.getView(root)
    const updated = view.members.find(m => m.name === targetName)!
    return { member: updated, view }
  }

  /**
   * Attempt to revive a `stopped`, `failed`, or idle worker in place (0 extra slots)
   * using DSH's cold/hot `sendMessage` resume, preserving its session and workspace.
   */
  async resumeWorker(
    caller: DshAgent,
    params: SwarmResumeParams,
    signal: AbortSignal,
    isUser = false,
  ): Promise<{ readonly member: SwarmMemberView; readonly view: SwarmView }> {
    const root = this.rootOf(caller)
    await this.activate(root)

    const state = this.stateOf(root.session)
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller)
    const targetName = params.name.trim()
    const target = state.members.find(m => m.name === targetName)

    if (!target) {
      throw new Error(`No swarm member named "${targetName}".`)
    }
    if (target.role === 'coordinator') {
      throw new Error('Cannot resume the coordinator.')
    }
    if (target.killed) {
      throw new Error(
        `Worker "@${targetName}" was permanently killed and cannot be resumed. `
        + `Use \`swarm({ action: "add", name: "${suggestReplacementName(targetName, new Set(state.members.map(m => m.name)))}", brief: "...", fork: "${targetName}" })\` to continue from its board history.`,
      )
    }
    if (!isUser && callerName !== COORDINATOR_NAME && target.spawnedBy !== callerName) {
      throw new Error(`Permission denied: @${callerName} may only resume helpers it added (cannot resume @${targetName}).`)
    }

    const liveState = this.computeMemberState(target)
    if (liveState === 'working') {
      throw new Error(`Worker "@${targetName}" is already working. Use \`swarm_post\` with \`@${targetName}\` to steer it.`)
    }

    // Optional model / reasoning effort switch before resuming.
    let nextModelLabel: string | undefined
    if (params.model?.trim() || params.reasoningEffort?.trim()) {
      const targetAgent = this.ctx.agents.get(target.sessionId)
      const fallbackModel = sanitizeModelRef(targetAgent?.model?.current()) ?? target.model ?? this.modelRefOf(targetAgent) ?? this.modelRefOf(caller)
      const modelSelection = await this.resolveModelSelection(caller, {
        model: params.model,
        reasoningEffort: params.reasoningEffort,
        fallbackModel,
      })
      const nextModel = modelSelection.modelRef
      if (!nextModel) {
        throw new Error(`Cannot change reasoning effort for @${targetName}: current model is unknown. Specify \`model\` explicitly.`)
      }
      if (typeof this.ctx.subagents.selectModel === 'function') {
        const authority = isUser
          ? ({ kind: 'user' } as const)
          : ({ kind: 'ancestor', agent: callerName === COORDINATOR_NAME ? root : caller } as const)
        await this.ctx.subagents.selectModel(target.sessionId, nextModel, authority, signal)
      } else if (targetAgent?.model) {
        targetAgent.model.select(nextModel)
        await this.ctx.sessions.flush(targetAgent.session)
      } else {
        const replaceArgs = [
          `action: "replace"`,
          `name: "${targetName}"`,
          ...(params.model?.trim() ? [`model: "${params.model.trim()}"`] : []),
          ...(params.reasoningEffort?.trim() ? [`reasoning_effort: "${params.reasoningEffort.trim()}"`] : []),
        ].join(', ')
        throw new Error(
          `Cannot switch model/effort for stopped worker "@${targetName}" in place (runtime lacks cold selectModel). `
          + `Use \`swarm({ ${replaceArgs} })\` to switch while preserving its workspace (0 net slots).`,
        )
      }
      this.updateState(root, current => ({
        ...current,
        members: patchMember(current.members, targetName, member => ({ ...member, model: nextModel })),
      }))
      nextModelLabel = formatModelRouteLabel(nextModel)
    }

    // Drop any stale activation handle (do NOT delete the workspace).
    const staleActivation = this.activations.get(target.sessionId)
    if (staleActivation && liveState === 'stopped') {
      this.activations.delete(target.sessionId)
    }
    this.reportedFailureForTurn.delete(target.sessionId)
    this.postedInCurrentTurn.delete(target.sessionId)
    this.actionablePostInTurn.delete(target.sessionId)
    this.workerPrematureStops.delete(target.sessionId)

    const customMsg = params.message?.trim()
    const errorContext = target.lastError || target.lastStopReason
      ? `You previously stopped (${target.lastStopReason ?? 'stopped'}${target.lastError ? `: ${target.lastError}` : ''}). `
      : ''
    const wsHint = target.workspaceMode !== 'inherit'
      ? `Check your workspace at \`${target.workspacePath}\` (\`git status\`) before continuing. `
      : ''
    const targetOwner = target.spawnedBy ?? COORDINATOR_NAME
    const readCustomHint = target.isolated
      ? 'Report'
      : `Read any missed posts via \`swarm_read({ since: ${target.lastReadSeq ?? 0} })\`, report`
    const readDefaultHint = target.isolated
      ? 'Continue your assignment. '
      : `Read any missed board posts via \`swarm_read({ since: ${target.lastReadSeq ?? 0} })\` and continue your assignment. `
    const resumeText = customMsg
      ? `[Swarm Resume by @${isUser ? 'user' : callerName}${nextModelLabel ? `, model=${nextModelLabel}` : ''}]\n\n${customMsg}\n\n`
        + `(${readCustomHint} progress or \`@${targetOwner} [done] <summary>\` via \`swarm_post\`, then end your turn.)`
      : `[Swarm Resume by @${isUser ? 'user' : callerName}${nextModelLabel ? `, model=${nextModelLabel}` : ''}] `
        + `${errorContext}${wsHint}`
        + readDefaultHint
        + `Report progress or \`@${targetOwner} [done] <summary>\` via \`swarm_post\`, then end your turn.`

    try {
      await this.ctx.subagents.sendMessage(
        isUser ? root : caller,
        target.sessionId,
        [{ type: 'text', text: resumeText }],
        { signal },
      )
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err)
      this.recordMemberFailed(root, targetName, 'resume_failed', errMsg)
      throw new Error(
        `Failed to resume @${targetName} in place: ${errMsg}. `
        + `Use \`swarm({ action: "replace", name: "${targetName}" })\` to hand off its work/workspace to a fresh worker (0 net slots), `
        + `or \`swarm({ action: "kill", name: "${targetName}" })\` to free the slot.`,
      )
    }

    this.recordMemberHealthyRunning(root, targetName)
    this.appendBoardPost(root, {
      author: 'system',
      authorRole: 'system',
      content: `Resumed @${targetName} in place (by @${isUser ? 'user' : callerName}${nextModelLabel ? `, model \`${nextModelLabel}\`` : ''}).`,
      mentions: [],
      kind: 'system',
    })

    const view = await this.getView(root)
    const updated = view.members.find(m => m.name === targetName)!
    return { member: updated, view }
  }

  /**
   * Atomically retire a live (typically `failed` or `stopped`) worker and hand off its
   * assignment, board history, and optionally its isolated workspace (`share`/`branch`)
   * to a fresh replacement worker at 0 net worker slots (works even when at capacity).
   */
  async replaceWorker(
    caller: DshAgent,
    params: SwarmReplaceParams,
    signal: AbortSignal,
    isUser = false,
  ): Promise<{
    readonly replaced: string
    readonly replacement: SwarmMemberView
    readonly transferredWorkspace: boolean
    readonly view: SwarmView
  }> {
    const root = this.rootOf(caller)
    await this.activate(root)

    const state = this.stateOf(root.session)
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller)
    const callerRecord = state.members.find(m => m.name === callerName)
    if (!isUser && callerRecord?.killed) {
      throw new Error(`Permission denied: @${callerName} was killed and cannot replace workers.`)
    }

    const targetName = params.name.trim()
    const target = state.members.find(m => m.name === targetName)
    if (!target) {
      throw new Error(`No swarm worker named "${targetName}".`)
    }
    if (target.role === 'coordinator') {
      throw new Error('Cannot replace the coordinator.')
    }
    if (target.killed) {
      throw new Error(
        `Worker "@${targetName}" is already killed. Use \`swarm({ action: "add", name: "${suggestReplacementName(targetName, new Set(state.members.map(m => m.name)))}", brief: "...", fork: "${targetName}" })\` instead.`,
      )
    }
    if (!isUser && callerName !== COORDINATOR_NAME && target.spawnedBy !== callerName) {
      throw new Error(`Permission denied: @${callerName} may only replace helpers it added (cannot replace @${targetName}).`)
    }

    const usedNames = new Set(state.members.map(m => m.name))
    const newName = params.newName?.trim() || suggestReplacementName(targetName, usedNames)
    const nameCheck = validateWorkerName(newName)
    if (!nameCheck.ok) throw new Error(nameCheck.error)
    const existingNew = state.members.find(m => m.name === newName)
    if (existingNew) {
      if (existingNew.killed) {
        throw new Error(`Replacement name "${newName}" was already used and killed; pick an unused name.`)
      }
      throw new Error(`Worker "${newName}" already exists in this swarm. Pick a different replacement name.`)
    }

    const callerIsIsolated = !isUser && callerRecord?.isolated === true
    const callerIsReadOnly = !isUser && callerRecord?.readOnly === true
    if (callerIsIsolated && params.isolated === false) {
      throw new Error(`Permission denied: isolated worker @${callerName} cannot downgrade a replacement to non-isolated mode.`)
    }
    if (callerIsReadOnly && params.readOnly === false) {
      throw new Error(`Permission denied: read-only worker @${callerName} cannot downgrade a replacement to writable mode.`)
    }
    const isolated = params.isolated !== undefined ? params.isolated : (target.isolated === true || callerIsIsolated)
    const readOnly = params.readOnly !== undefined ? params.readOnly : (target.readOnly === true || callerIsReadOnly)

    const modelSelection = await this.resolveModelSelection(caller, {
      model: params.model,
      reasoningEffort: params.reasoningEffort,
      fallbackModel: target.model ?? this.modelRefOf(caller),
    })
    const resolvedModel = modelSelection.modelRef
    const resolvedAgentOptions = modelSelection.agentOptions

    if (readOnly && target.workspaceMode !== 'inherit' && params.preserveWorkspace === true) {
      throw new Error(
        `Cannot set \`read_only: true\` while preserving isolated ${target.workspaceMode} workspace from @${targetName}. `
        + 'Pass `preserve_workspace: false` or keep the replacement writable.',
      )
    }

    const preserveWorkspace = !readOnly && params.preserveWorkspace !== false
    const canTransferWorkspace = preserveWorkspace
      && target.workspaceMode !== 'inherit'
      && !target.workspaceTransferred
      && existsSync(target.workspacePath)

    const baseCwd = this.cwdOf(caller)
    const assignmentText = params.brief?.trim()
      || target.brief
      || `Take over @${targetName}'s assignment and complete it.`

    const authority = isUser
      ? ({ kind: 'user' } as const)
      : ({ kind: 'ancestor', agent: callerName === COORDINATOR_NAME ? root : caller } as const)

    // 1. Free the old worker's runtime activation BEFORE starting the replacement so
    //    DSH's `maxActiveSubagents` slot is also freed at capacity.
    this.rejectWaitersForMember(root.id, target.name, `Worker @${target.name} is being replaced by @${newName}.`)
    this.interrupting.add(target.sessionId)
    try {
      this.ctx.subagents.interrupt(target.sessionId, authority)
    } catch {
      // Ignore if already stopped/disposed.
    }
    const oldActivation = this.activations.get(target.sessionId)
    if (oldActivation) {
      this.activations.delete(target.sessionId)
      await oldActivation.dispose().catch(() => undefined)
    }
    this.deliveredDirectSeqs.delete(target.sessionId)
    this.postedInCurrentTurn.delete(target.sessionId)
    this.actionablePostInTurn.delete(target.sessionId)
    this.workerPrematureStops.delete(target.sessionId)
    this.reportedFailureForTurn.delete(target.sessionId)
    this.postRateWindows.delete(`${root.id}:${target.name}`)

    // 2. Provision a workspace only if we are NOT inheriting the old worker's isolated workspace.
    let workspaceMode: SwarmWorkspaceMode = readOnly ? 'inherit' : target.workspaceMode
    let workspacePath = readOnly ? baseCwd : target.workspacePath
    let workspaceProvisionedRoot: string | undefined = readOnly ? undefined : target.workspacePath
    let workspaceRepoRoot: string | undefined
    let gitBranch = readOnly ? undefined : target.gitBranch
    let provisionedFresh = false

    if (!canTransferWorkspace) {
      const targetProvisionMode: SwarmWorkspaceMode = readOnly || target.workspaceMode === 'inherit' || !this.enableWorkspaces
        ? 'inherit'
        : target.workspaceMode
      const provisioned = await provisionWorkerWorkspace({
        mode: targetProvisionMode,
        baseCwd,
        sessionId: root.id,
        workerName: newName,
        ...(this.workspaceRootDir ? { workspaceRootDir: this.workspaceRootDir } : {}),
      })
      workspaceMode = provisioned.mode
      workspacePath = provisioned.workspacePath
      workspaceProvisionedRoot = provisioned.provisionedRoot
      workspaceRepoRoot = provisioned.repoRoot
      gitBranch = provisioned.gitBranch
      provisionedFresh = provisioned.mode !== 'inherit'
    } else if (workspaceMode !== 'inherit') {
      workspaceRepoRoot = await findGitRepoRoot(baseCwd)
    }

    const sourcePosts = isolated
      ? []
      : state.posts
          .filter(p => p.author === targetName || p.mentions.includes(targetName))
          .slice(-15)

    const handoverNote = [
      target.lastError || target.lastStopReason
        ? `Previous failure/stop reason: ${target.lastStopReason ?? 'stopped'}${target.lastError ? ` — ${target.lastError}` : ''}.`
        : undefined,
      canTransferWorkspace
        ? `You inherited @${targetName}'s isolated ${workspaceMode} workspace at \`${workspacePath}\`${gitBranch ? ` (branch \`${gitBranch}\`)` : ''}. Inspect \`git status\` / \`git diff\` first to continue from its in-progress work.`
        : undefined,
    ].filter((line): line is string => Boolean(line)).join(' ')

    // Public brief post for the replacement worker.
    const post = await this.appendBoardPostDurable(root, {
      author: isUser ? 'user' : callerName,
      authorRole: isUser ? 'user' : (callerName === COORDINATOR_NAME ? 'coordinator' : 'worker'),
      content: `@${newName} (replacing @${targetName}) ${assignmentText}`,
      mentions: [newName],
      kind: 'brief',
    })

    const initialPrompt = this.buildWorkerInitialPrompt({
      workerName: newName,
      spawnedBy: callerName,
      title: this.stateOf(root.session).title,
      workspaceMode,
      workspacePath,
      gitBranch,
      assignment: assignmentText,
      boardSeq: post.seq,
      ...(isolated ? { isolated: true } : {}),
      ...(readOnly ? { readOnly: true } : {}),
      ...(!isolated
        ? {
            coldForkContext: {
              sourceName: targetName,
              sourceState: target.phase === 'failed' ? 'failed' : 'stopped',
              ...(target.brief ? { sourceBrief: target.brief } : {}),
              ...(handoverNote ? { handoverNote } : {}),
              sourcePosts,
            },
          }
        : {}),
    })

    const backend = params.provider?.trim() || this.defaultSpawnProvider
    let activation: DshSubagentActivation
    try {
      activation = await this.ctx.subagents.startActivation({
        provider: backend,
        label: `swarm:${newName}`,
        name: newName,
        cwd: workspacePath,
        prompt: [{ type: 'text', text: initialPrompt }],
        parent: caller,
        signal,
        delivery: 'caller',
        ...(resolvedAgentOptions ? { agentOptions: resolvedAgentOptions } : {}),
        ...(this.maxDepth !== undefined ? { maxDepth: this.maxDepth } : {}),
      })
    } catch (error) {
      if (provisionedFresh) {
        await cleanupWorkerWorkspace({
          mode: workspaceMode,
          workspacePath,
          baseCwd,
        }).catch(() => undefined)
      }
      this.recordMemberFailed(
        root,
        targetName,
        'replace_failed',
        `Replacement @${newName} failed to start: ${error instanceof Error ? error.message : String(error)}`,
      )
      throw error
    }

    if (workspaceMode !== 'inherit') {
      this.registerWorkspaceWritableRoots(root, activation.childId, {
        mode: workspaceMode,
        ...(workspaceRepoRoot ? { repoRoot: workspaceRepoRoot } : {}),
        workspacePath,
        ...(workspaceProvisionedRoot ? { provisionedRoot: workspaceProvisionedRoot } : {}),
      })
    }
    if (readOnly) {
      await this.applyReadOnlySandbox(activation.childId)
    }

    this.activations.set(activation.childId, activation)
    this.watchActivation(root, newName, activation)

    // 3. Clean up old workspace only if NOT transferred (and caller explicitly opted out of preserving).
    if (!canTransferWorkspace && target.workspaceMode !== 'inherit' && !target.workspaceTransferred) {
      await cleanupWorkerWorkspace({
        mode: target.workspaceMode,
        workspacePath: target.workspacePath,
        baseCwd: this.cwdOf(root),
      }).catch(() => undefined)
    }

    const replacementRecord: SwarmMemberRecord = {
      name: newName,
      sessionId: activation.childId,
      role: 'worker',
      spawnedBy: callerName,
      backend,
      ...(resolvedModel ? { model: resolvedModel } : {}),
      workspaceMode,
      workspacePath,
      ...(gitBranch ? { gitBranch } : {}),
      brief: assignmentText,
      ...(!isolated ? { forkedFrom: targetName } : {}),
      ...(isolated ? { isolated: true } : {}),
      ...(readOnly ? { readOnly: true } : {}),
      spawnSeq: post.seq,
      killed: false,
      createdAt: Date.now(),
      lastReadSeq: post.seq,
      lastNudgedSeq: 0,
      wakeMode: 'working',
      phase: 'running',
    }

    // 4. Atomically retire the old worker tombstone and insert the replacement record.
    await this.updateStateDurable(root, current => {
      const retiredMembers = patchMember(current.members, targetName, member => ({
        ...member,
        killed: true,
        killedAt: Date.now(),
        phase: 'killed',
        wakeMode: 'working',
        replacedBy: newName,
        ...(canTransferWorkspace ? { workspaceTransferred: true } : {}),
      }))
      return {
        ...current,
        active: true,
        members: upsertMember(retiredMembers, replacementRecord),
      }
    })

    await this.appendBoardPostDurable(root, {
      author: 'system',
      authorRole: 'system',
      content: `Worker @${targetName} was retired and replaced by @${newName}`
        + (canTransferWorkspace ? ' (inherited isolated workspace, 0 net slots).' : ' (0 net slots).'),
      mentions: [],
      kind: 'kill',
    })

    const view = await this.getView(root)
    const replacement = view.members.find(m => m.name === newName)!
    return {
      replaced: targetName,
      replacement,
      transferredWorkspace: canTransferWorkspace,
      view,
    }
  }

  /**
   * Permanently kill one or more workers (exact name, shard group prefix `<name>-1..k`,
   * batch `names[]`, or state `filter: "done" | "failed" | "stopped"`) to free worker slots.
   * Protects isolated `share`/`branch` workspaces with unlanded changes unless `force: true`.
   * Killing a worker does NOT kill helpers it added.
   */
  async killWorker(
    caller: DshAgent,
    nameOrOptions: string | SwarmKillOptions,
    isUserArg = false,
  ): Promise<SwarmKillResult> {
    const options: SwarmKillOptions = typeof nameOrOptions === 'string'
      ? { name: nameOrOptions, isUser: isUserArg }
      : nameOrOptions
    const isUser = options.isUser === true
    const force = options.force === true

    const root = this.rootOf(caller)
    const state = this.stateOf(root.session)
    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller)
    const isBatch = Boolean(options.filter) || (options.names !== undefined && options.names.length > 0)

    const requestedNames: string[] = []
    if (options.name?.trim()) requestedNames.push(options.name.trim())
    if (options.names) {
      for (const n of options.names) {
        if (n.trim()) requestedNames.push(n.trim())
      }
    }

    if (requestedNames.length === 0 && !options.filter) {
      throw new Error('Specify `name`, `names`, or `filter` ("done" | "failed" | "stopped") for action="kill".')
    }

    const targets: SwarmMemberRecord[] = []
    const seenTargets = new Set<string>()
    const skipped: Array<{ readonly name: string; readonly reason: string }> = []
    const liveWorkerRecords = state.members.filter(m => !m.killed && m.role === 'worker')
    const liveWorkerNames = liveWorkerRecords.map(m => m.name)

    const addTarget = (member: SwarmMemberRecord) => {
      if (seenTargets.has(member.name)) return
      seenTargets.add(member.name)
      targets.push(member)
    }

    for (const rawName of requestedNames) {
      if (rawName === COORDINATOR_NAME) {
        if (!isBatch && requestedNames.length === 1) {
          throw new Error('Cannot kill the coordinator.')
        }
        skipped.push({ name: COORDINATOR_NAME, reason: 'Coordinator cannot be killed.' })
        continue
      }

      const exact = state.members.find(m => m.name === rawName)
      if (exact) {
        if (exact.killed) {
          if (!isBatch && requestedNames.length === 1 && !options.filter) {
            return {
              killed: rawName,
              killedNames: [],
              skipped: [],
              cleanedWorkspace: false,
              view: await this.getView(root),
            }
          }
          skipped.push({ name: rawName, reason: 'Already killed.' })
          continue
        }
        addTarget(exact)
      } else {
        const groupNames = resolveGroupTargets(rawName, liveWorkerNames)
        if (groupNames.length === 0) {
          if (!isBatch && requestedNames.length === 1 && !options.filter) {
            throw new Error(`No swarm worker named "${rawName}".`)
          }
          skipped.push({ name: rawName, reason: 'No matching live worker.' })
          continue
        }
        for (const groupName of groupNames) {
          const member = state.members.find(m => m.name === groupName && !m.killed)
          if (member) addTarget(member)
        }
      }
    }

    if (options.filter) {
      for (const worker of liveWorkerRecords) {
        if (!isUser && callerName !== COORDINATOR_NAME && worker.spawnedBy !== callerName) {
          continue
        }
        const liveState = this.computeMemberState(worker)
        if (options.filter === 'done') {
          if (worker.doneSeq !== undefined && liveState !== 'working') addTarget(worker)
        } else if (options.filter === 'failed') {
          if (worker.phase === 'failed' && liveState !== 'working') addTarget(worker)
        } else if (options.filter === 'stopped') {
          if (liveState === 'stopped') addTarget(worker)
        }
      }
    }

    // Permission check for explicitly named targets.
    const permittedTargets: SwarmMemberRecord[] = []
    for (const target of targets) {
      if (!isUser && callerName !== COORDINATOR_NAME && target.spawnedBy !== callerName) {
        if (!isBatch && targets.length === 1) {
          throw new Error(`Permission denied: @${callerName} may only kill helpers it added (cannot kill @${target.name}).`)
        }
        skipped.push({ name: target.name, reason: `Permission denied: not added by @${callerName}.` })
        continue
      }
      permittedTargets.push(target)
    }

    const authority = isUser
      ? ({ kind: 'user' } as const)
      : ({ kind: 'ancestor', agent: callerName === COORDINATOR_NAME ? root : caller } as const)

    const killedNames: string[] = []
    let hadIsolatedWorkspace = false
    let allWorkspacesCleaned = true
    const singleExplicitTarget = !isBatch && !options.filter && permittedTargets.length === 1

    for (const target of permittedTargets) {
      // Safe-kill guard: protect isolated workspaces with uncommitted or unmerged changes unless `force: true`.
      if (!force && target.workspaceMode !== 'inherit' && !target.workspaceTransferred) {
        const safety = await inspectWorkspaceSafety({
          mode: target.workspaceMode,
          workspacePath: target.workspacePath,
          ...(target.gitBranch ? { gitBranch: target.gitBranch } : {}),
          baseCwd: this.cwdOf(root),
        })
        if (!safety.safe) {
          const reason = `Isolated workspace "${target.workspacePath}" has unlanded work (${safety.reason}).`
          const landHint = target.gitBranch
            ? `commit/merge branch \`${target.gitBranch}\` first`
            : `commit/land changes in \`${target.workspacePath}\` first`
          if (singleExplicitTarget) {
            throw new Error(
              `Refusing to kill @${target.name}: ${reason} `
              + `To keep this work, ${landHint} or use \`swarm({ action: "replace", name: "${target.name}" })\` to hand off the workspace. `
              + `Only pass \`force: true\` if you intentionally want to permanently discard these changes.`,
            )
          }
          skipped.push({
            name: target.name,
            reason: `${reason} To keep work, ${landHint} or use \`replace\`; only pass \`force: true\` to discard.`,
          })
          continue
        }
      }

      // 1. Cancel any active `swarm_wait` waiters for this worker.
      this.rejectWaitersForMember(root.id, target.name, `Worker @${target.name} was killed while waiting.`)

      // 2. Interrupt and dispose live subagent activation.
      this.interrupting.add(target.sessionId)
      try {
        this.ctx.subagents.interrupt(target.sessionId, authority)
      } catch {
        // Ignore if already idle/disposed.
      }
      const activation = this.activations.get(target.sessionId)
      if (activation) {
        this.activations.delete(target.sessionId)
        await activation.dispose().catch(() => undefined)
      }
      this.deliveredDirectSeqs.delete(target.sessionId)
      this.postedInCurrentTurn.delete(target.sessionId)
      this.actionablePostInTurn.delete(target.sessionId)
      this.workerPrematureStops.delete(target.sessionId)
      this.reportedFailureForTurn.delete(target.sessionId)
      this.postRateWindows.delete(`${root.id}:${target.name}`)

      // 3. Clean up isolated workspace (`share` worktree or `branch` clone); never touch `inherit` or transferred workspaces.
      let cleanedThis = false
      if (target.workspaceMode !== 'inherit' && !target.workspaceTransferred) {
        hadIsolatedWorkspace = true
        cleanedThis = await cleanupWorkerWorkspace({
          mode: target.workspaceMode,
          workspacePath: target.workspacePath,
          baseCwd: this.cwdOf(root),
        })
        if (!cleanedThis) allWorkspacesCleaned = false
      }

      // 4. Persist permanent killed tombstone & announce on board.
      await this.updateStateDurable(root, current => ({
        ...current,
        members: patchMember(current.members, target.name, member => ({
          ...member,
          killed: true,
          killedAt: Date.now(),
          phase: 'killed',
          wakeMode: 'working',
        })),
      }))
      await this.appendBoardPostDurable(root, {
        author: 'system',
        authorRole: 'system',
        content: `Worker @${target.name} was permanently killed by @${isUser ? 'user' : callerName}`
          + (target.workspaceMode !== 'inherit' && !target.workspaceTransferred
            ? (cleanedThis ? ' (isolated workspace removed).' : ' (warning: isolated workspace could not be fully removed).')
            : '.'),
        mentions: [],
        kind: 'kill',
      })
      killedNames.push(target.name)
    }

    if (isUser && killedNames.length > 0) {
      const updatedState = this.stateOf(root.session)
      const remainingLiveWorkers = updatedState.members.filter(m => m.role === 'worker' && !m.killed).length
      const guard = this.coordinatorGuards.get(root.id)
      if (remainingLiveWorkers === 0 && guard && !guard.awaitingInitialSpawn) {
        this.clearCoordinatorGuard(root.id)
      }
    }

    const cleanedWorkspace = hadIsolatedWorkspace && allWorkspacesCleaned
    return {
      killed: killedNames.join(', '),
      killedNames,
      skipped,
      cleanedWorkspace,
      view: await this.getView(root),
    }
  }

  /** Sweep orphaned worktrees/clones for this session that no longer belong to any live worker. */
  async cleanupOrphanWorkspaces(
    root: DshAgent,
    options: { readonly force?: boolean } = {},
  ): Promise<OrphanWorkspaceCleanupResult> {
    const state = this.stateOf(root.session)
    const activePaths = new Set(
      state.members
        .filter(m => !m.killed && m.workspaceMode !== 'inherit')
        .map(m => m.workspacePath),
    )
    return cleanupOrphanWorkspaces({
      sessionId: root.id,
      baseCwd: this.cwdOf(root),
      activeWorkspacePaths: activePaths,
      ...(options.force ? { force: true } : {}),
      ...(this.workspaceRootDir ? { workspaceRootDir: this.workspaceRootDir } : {}),
    })
  }

  /** Softly interrupt a working member's current turn without killing it. */
  async interruptWorker(root: DshAgent, name: string): Promise<SwarmView> {
    const state = this.stateOf(root.session)
    const target = state.members.find(m => m.name === name && !m.killed)
    if (!target) throw new Error(`No active member named "${name}".`)
    if (target.role === 'coordinator') {
      this.clearCoordinatorGuard(root.id)
      root.cancel?.('user', { keepInbox: true })
    } else {
      this.interrupting.add(target.sessionId)
      this.ctx.subagents.interrupt(target.sessionId, { kind: 'user' })
    }
    return this.getView(root)
  }

  /**
   * Build the static Swarm system-prompt section (identity, playbook, board rules).
   * Kept free of per-post dynamic state so system prompt KV-cache prefixes hit across turns;
   * dynamic board state is served by `buildPromptContext` via `ctx.systemPrompt.context`.
   */
  buildPromptSection(
    agent: DshAgent | undefined,
    options: { readonly includeLiveContext?: boolean } = {},
  ): string {
    if (!agent) return ''
    const root = this.rootOf(agent)
    const state = this.stateOf(root.session)

    if (!state.active) {
      // Only advertise the swarm tool lightly to the root agent when inactive.
      if (agent.id !== root.id) return ''
      return 'Swarm mode is available via `swarm`, but ONLY when the user explicitly invokes `/swarm` or asks for a multi-agent swarm (use the regular `subagent` tool for ordinary delegation). Never start or inspect a swarm on your own.'
    }

    const selfName = this.rosterNameOf(agent)
    const selfRecord = state.members.find(m => m.name === selfName)
    const isCoordinator = selfName === COORDINATOR_NAME
    const isSelfIsolated = selfRecord?.isolated === true
    const isSelfReadOnly = selfRecord?.readOnly === true
    const workerOwner = selfRecord?.spawnedBy ?? COORDINATOR_NAME
    const rolePlaybook = isCoordinator
      ? [
          '### Coordinator Playbook',
          '- **Do not do the technical work**: coding, investigations, builds/tests, and review fixes go to workers. Read what comes back, judge it, and decide next steps. Run at most 1–2 quick read-only lookups to plan a split, and **never** end a turn mid-plan before dispatching workers. If the user asks for something new mid-swarm, brief a worker for it instead of doing it inline.',
          '- **Size & split cleanly**: keep the swarm lean (usually 2–4 workers; split only along truly independent files/targets — never let two authors edit the same file). Name workers for their job using lowercase letters, digits, and hyphens starting with a letter (`parser`, `auth-fix`, `verifier` — never `agent-1`). Pair every 2–4 authors (`workspace: "share"`) with 1 read-only verifier (`workspace: "inherit"`, `read_only: true`).',
          '- **Write complete, self-contained briefs**: a fresh worker has not seen this conversation unless `fork` is set. Every `brief` is public and must state: (1) owned files/scope, (2) what NOT to touch, (3) key context/constraints it cannot easily infer, and (4) exact done criteria — require workers to start completion posts with `@coordinator [done] <summary>` (e.g. `@coordinator [done] Updated src/parser.ts (branch ..., commit ...); tests pass.`).',
          '- **Isolation & read-only controls**: pass `read_only: true` (with `workspace: "inherit"`) for verifiers, reviewers, and researchers to enforce host-side read-only tool/sandbox guards. Pass `isolated: true` (cannot combine with `fork`) for blind/zero-context evaluation or independent review — an isolated worker sees NO peer roster, NO board history, cannot call `swarm_read`, and is skipped by `@all` (wake it only via direct `@<name>`).',
          '- **Model, thinking effort & backend discipline**: leave `model`, `reasoning_effort`, and `provider` unset on `add` unless the user asked or a specific role clearly benefits from tuning `reasoning_effort` (e.g., `high`/`max` for deep architecture/review/debugging, `off`/`low` for quick mechanical lookups; check `swarm({ action: "models" })` for model-supported effort levels, or pass `"default"` to reset). Only call `model` to switch routes or adjust `reasoning_effort` (state `reason`; never `kill` and `add` just to change model/effort).',
          '- **Member states**: `working` = mid-turn (messages queue for when it finishes; do not expect an immediate reply or kill it prematurely); `waiting` = idle at zero cost (hand it follow-up work via `@name`); `stopped` = unloaded (`@name` or `resume` revives it); `killed` = permanent tombstone (name cannot be reused).',
          '- **Land isolated work BEFORE `kill`**: `workspace: "share"` creates a git worktree from `HEAD` (uncommitted edits in the parent repo are NOT copied). Require authors to `git add && git commit` inside their workspace and include their branch + commit hash in `[done]`. Before `kill`, merge each branch into the main workspace (e.g. `git merge <branch>`, or delegate multi-branch integration to an `integrator` worker on `workspace: "inherit"`) and verify tests pass. Push to a remote only if the user asks. NEVER pass `force: true` to `kill` just to bypass an unlanded-work error unless you intentionally want to discard those changes.',
          `- **Recover failures & manage slots (cap ${state.maxLiveWorkers})**:`,
          '  - When a worker is `stopped` or `FAILED` once, try `swarm({ action: "resume", name })` first (0 extra slots). If it fails repeatedly (`x2+`) or `resume` fails, use `swarm({ action: "replace", name, model? })` to hand off its task and isolated workspace at **0 net slots** (works even at full capacity).',
          '  - Keep `waiting` workers if follow-up work is coming; once a `[done]` worker\'s changes are landed (or a failed worker is unneeded), free its slot with `swarm({ action: "kill", name })`, `names: [...]`, or `filter: "done" | "failed"`. Killing a worker does NOT kill helpers it added.',
          '- **Waiting, stalls & wrap-up**:',
          '  - Once workers are `working`, prefer briefly updating the user and ending your turn — worker `@coordinator` posts will wake you automatically without blocking the UI. Only call `swarm_wait({ since })` when you explicitly need to wait silently inside the same turn (pass the highest `#seq` you have seen; it returns new `messages` directly so do NOT immediately call `swarm_read({ since })` again).',
          '  - If a `Stall Warning` appears or every worker is `waiting` while the goal is unfinished, unblock it immediately: route unaddressed results, re-ping unanswered mentions, `resume`/`replace` failed workers, or assign the next step.',
          '  - Before giving the final answer to the user, post one line `[done] <summary>` (with NO `@`) on the board.',
        ]
      : [
          '### Worker Playbook',
          '- **Stay in your lane**: own only what your brief assigns and never touch files owned by other workers.',
          ...(isSelfReadOnly
            ? ['- **Read-only mode (host-enforced)**: you are strictly read-only. Do NOT attempt to write, edit, patch, or delete files or run mutating shell commands; use read/search tools and read-only verification commands only.']
            : []),
          ...(isSelfIsolated
            ? ['- **Isolated (blind) mode**: you have zero prior conversation history, no peer roster visibility, and no board history access. Rely strictly on your assignment brief and the files/evidence you inspect directly.']
            : []),
          '- **Do not chat or stop mid-task**: the board is NOT a chat room. Do NOT call `swarm_post` (or emit a plain reply and end your turn) just to say "understood / starting / reading files now". Call your tools immediately and keep working until your slice is implemented and verified.',
          '- **Verify with evidence**: if you are a verifier, read the actual diffs/files and run tests/commands — never approve from another worker\'s summary alone. Report issues directly to the author by `@name` with exact `file:line` and repro steps (do NOT edit their files and do NOT CC `@coordinator` unless blocked); post `@coordinator [done] ...` once verified.',
          `- **Doorbell addressing & \`[done]\` format**: \`@<name>\` is a wakeup doorbell, never a CC (every \`@mention\` wakes that agent and costs a turn). Only call \`swarm_post\` when you have a final deliverable (\`@${workerOwner} [done] <summary>\`), a peer handoff (\`@<peer>\`), or a real blocker (\`@${workerOwner} ...\`). Start completion posts with \`[done]\` immediately after \`@mention\` (exact format: \`@${workerOwner} [done] <summary>\` — NEVER put \`[done]\` at the end).`,
          '- **Commit & end your turn cleanly**: if you are in a `share`/`branch` workspace, `git add && git commit` your changes and include the branch name + commit hash in your `[done]` post (push to a remote only if asked). ONLY after posting your final `[done]` report, peer handoff, or blocker via `swarm_post`, **stop calling tools and end your turn immediately** — do NOT call `swarm_wait` (calling `swarm_wait` keeps you marked `working` in DSH; ending your turn puts you in `waiting` cleanly so future `@mentions` wake you).',
          '- **Helpers**: do NOT spawn sub-helpers unless your brief explicitly requests it or your slice genuinely requires parallel sub-tasks. If you do spawn helpers, you may manage (`model`/`resume`/`replace`/`kill`) only helpers you added.',
        ]

    const boardRules = isSelfIsolated
      ? [
          '### Shared Message Board Rules (Isolated Mode)',
          `- Use \`swarm_post\` to send your final \`@${workerOwner} [done] <summary>\` report or blockers.`,
          '- Board history (`swarm_read`) and peer roster inspection are disabled in isolated mode; work strictly from your brief and direct workspace inspection.',
          '- Never poll `swarm({ action: "status" })` in a loop. Post via `swarm_post` and end your turn.',
        ]
      : [
          '### Shared Message Board Rules',
          '- Use `swarm_post` to post updates, questions, handoffs, or `[done]` reports to the public board.',
          '- `@<name>` is a wakeup doorbell, never a CC (supports exact names, shard prefixes like `@coder` for `coder-1..k`, and `@all` strictly for swarm-wide rules/decisions — never for routine status).',
          '- Cite earlier board posts by `#seq` (e.g. `#4`) — never copy-paste or paraphrase another member\'s full report into a new post.',
          '- Use `swarm_read({ since, limit, seqs })` to read full untruncated board history (`since: 0` from the start, or `seqs: [4]` for a specific post).',
          '- Never poll `swarm({ action: "status" })` in a loop. Coordinator may wait with `swarm_wait({ since })` (returns new posts directly); workers should post via `swarm_post` and end their turn.',
        ]

    const modeBadges = [
      ...(isSelfIsolated ? ['isolated'] : []),
      ...(isSelfReadOnly ? ['read-only'] : []),
    ]

    const lines = [
      '## Active Swarm Mode',
      `Your roster name is \`@${selfName}\` (role: ${isCoordinator ? 'coordinator' : 'worker'}${modeBadges.length > 0 ? `, mode: ${modeBadges.join(', ')}` : ''}).`,
      ...(selfRecord?.spawnedBy ? [`You were spawned by \`@${selfRecord.spawnedBy}\`. Report final deliverables and blockers to \`@${selfRecord.spawnedBy}\` on the board.`] : []),
      ...(selfRecord?.workspaceMode && selfRecord.workspaceMode !== 'inherit'
        ? [`Your isolated workspace (${selfRecord.workspaceMode}) is at \`${selfRecord.workspacePath}\` on branch \`${selfRecord.gitBranch ?? 'HEAD'}\`.`]
        : []),
      '',
      ...rolePlaybook,
      '',
      ...boardRules,
    ]

    if (options.includeLiveContext) {
      const live = this.buildPromptContext(agent)
      if (live) lines.push('', live)
    }

    return lines.join('\n')
  }

  /**
   * Build the dynamic per-step Swarm context snapshot (title, board head, unread count,
   * capacity, stall warning, live roster, and recent posts) for `ctx.systemPrompt.context`.
   */
  buildPromptContext(agent: DshAgent | undefined): string {
    if (!agent) return ''
    const root = this.rootOf(agent)
    const state = this.stateOf(root.session)
    if (!state.active) return ''

    const selfName = this.rosterNameOf(agent)
    const selfRecord = state.members.find(m => m.name === selfName)

    // Isolated (blind) workers receive ZERO peer roster and ZERO board history.
    if (selfRecord?.isolated === true) {
      const modeDesc = selfRecord.readOnly
        ? 'isolated (blind — no peer roster or board history), read-only (host-enforced)'
        : 'isolated (blind — no peer roster or board history)'
      return [
        `### Live Swarm State ("${state.title}")`,
        `Mode: ${modeDesc}.`,
        `Your assignment post: #${selfRecord.spawnSeq ?? selfRecord.lastReadSeq ?? 0}.`,
      ].join('\n')
    }

    const activeMembers = state.members.filter(m => !m.killed)
    const head = headSeqOf(state)
    const selfReadSeq = selfRecord?.lastReadSeq ?? 0
    const selfUnread = state.posts.filter(p => p.seq > selfReadSeq).length

    const liveWorkers = activeMembers.filter(m => m.role === 'worker')
    const doneWorkers = liveWorkers.filter(m => m.doneSeq !== undefined && this.computeMemberState(m) !== 'working')
    const failedWorkers = liveWorkers.filter(m => m.phase === 'failed')
    const stoppedWorkers = liveWorkers.filter(m => this.computeMemberState(m) === 'stopped' && m.phase !== 'failed')

    const liveMemberSummaries = state.members.map(m => ({
      name: m.name,
      role: m.role,
      state: this.computeMemberState(m),
      ...(m.phase ? { phase: m.phase } : {}),
      ...(m.lastReadSeq !== undefined ? { lastReadSeq: m.lastReadSeq } : {}),
      ...(m.waitSince !== undefined ? { waitSince: m.waitSince } : {}),
      ...(m.wakeMode ? { wakeMode: m.wakeMode } : {}),
      ...(m.isolated ? { isolated: true } : {}),
    }))
    const guard = this.coordinatorGuards.get(root.id)
    const awaitingInitialSpawn = guard?.goalActive === true && guard.awaitingInitialSpawn === true
    const stallWarning = this.computeStallWarning(state, liveMemberSummaries, guard)

    const rosterLines = activeMembers.map(m => {
      const liveState = this.computeMemberState(m)
      const live = this.ctx.agents.get(m.sessionId)
      const currentModel = sanitizeModelRef(live?.model?.current()) ?? sanitizeModelRef(m.model) ?? this.modelRefOf(live)
      const modelStr = currentModel ? formatModelRouteLabel(currentModel) : 'default'
      const wsInfo = m.workspaceMode === 'inherit' ? 'inherit' : `${m.workspaceMode}:${m.gitBranch ?? m.workspacePath}`
      const unreadCount = state.posts.filter(p => p.seq > (m.lastReadSeq ?? 0)).length
      const flagParts: string[] = []
      if (m.isolated) flagParts.push('isolated')
      if (m.readOnly) flagParts.push('read-only')
      const flagHint = flagParts.length > 0 ? `, ${flagParts.join(', ')}` : ''
      const parkHint = m.waitSince !== undefined && m.wakeMode && m.wakeMode !== 'working'
        ? `, parked=${m.wakeMode}@#${m.waitSince}`
        : ''
      const healthParts: string[] = []
      if (m.phase === 'failed') {
        const failCountStr = m.failureCount && m.failureCount > 1 ? ` x${m.failureCount}` : ''
        healthParts.push(`FAILED${failCountStr}${m.lastStopReason ? `:${m.lastStopReason}` : ''}${m.lastError ? ` (${m.lastError.slice(0, 80)})` : ''}`)
      }
      if (m.doneSeq !== undefined && liveState !== 'working') {
        healthParts.push(`done@#${m.doneSeq}`)
      }
      const healthHint = healthParts.length > 0 ? `, ${healthParts.join(', ')}` : ''
      return `- @${m.name} (${m.role}, ${liveState}, model=${modelStr}, workspace=${wsInfo}${flagHint}, unread=${unreadCount}${parkHint}${healthHint})`
    })

    const recentBoard = state.posts.slice(-8).map(p => {
      const snippet = p.content.length > 280
        ? `${p.content.slice(0, 280)}... [truncated; call swarm_read({ seqs: [${p.seq}] })]`
        : p.content
      return `[#${p.seq}] @${p.author}: ${snippet}`
    })

    const capacityParts: string[] = [`${liveWorkers.length}/${state.maxLiveWorkers} live workers`]
    if (doneWorkers.length > 0) capacityParts.push(`${doneWorkers.length} done`)
    if (failedWorkers.length > 0) capacityParts.push(`${failedWorkers.length} failed`)
    if (stoppedWorkers.length > 0) capacityParts.push(`${stoppedWorkers.length} stopped`)
    const capacityLine = `Capacity: ${capacityParts.join(', ')}.`
      + (liveWorkers.length >= Math.ceil(state.maxLiveWorkers * 0.7) && (doneWorkers.length > 0 || failedWorkers.length > 0)
        ? ' Slots are running high — reclaim finished/unneeded workers with `swarm({ action: "kill", filter: "done" | "failed" })` or use `replace` (0 net slots).'
        : '')

    const isCoordinator = selfName === COORDINATOR_NAME
    const lines = [
      `### Live Swarm State ("${state.title}")`,
      `Board head: #${head} (your last_read_seq: #${selfReadSeq}, unread: ${selfUnread}).`,
      capacityLine,
      ...(isCoordinator && liveWorkers.length === 0 && !awaitingInitialSpawn
        ? ['Swarm status: idle (0 live workers). Answer normal follow-up questions directly; only spawn new workers if a new multi-agent task is needed.']
        : []),
      ...(!this.store.isDurable
        ? [`**Storage Warning**: durable storage unavailable${this.store.lastError ? ` (${this.store.lastError})` : ''}; board state is in-memory only.`]
        : []),
      ...(isCoordinator && stallWarning ? [`**Stall Warning**: ${stallWarning}`] : []),
      '',
      '### Swarm Roster',
      ...rosterLines,
    ]

    if (recentBoard.length > 0) {
      lines.push('', '### Recent Board Activity', ...recentBoard)
    }

    return lines.join('\n')
  }

  // ---- Internal helpers ----

  private async buildFullView(root: DshAgent, includeModels: boolean): Promise<SwarmView> {
    const state = this.stateOf(root.session)
    const head = headSeqOf(state)

    // Pre-compute post counts & last post seq per author.
    const postStats = new Map<string, { count: number; lastSeq: number }>()
    for (const post of state.posts) {
      const prev = postStats.get(post.author)
      if (prev) {
        prev.count += 1
        prev.lastSeq = post.seq
      } else {
        postStats.set(post.author, { count: 1, lastSeq: post.seq })
      }
    }

    const members: SwarmMemberView[] = state.members.map(member => {
      const live = this.ctx.agents.get(member.sessionId)
      const currentModel = sanitizeModelRef(live?.model?.current()) ?? sanitizeModelRef(member.model) ?? this.modelRefOf(live)
      const modelLabel = currentModel ? `${currentModel.provider}/${currentModel.model}` : 'default'
      const reasoningEffort = currentModel?.reasoningEffort
      const lastReadSeq = member.lastReadSeq ?? 0
      const unread = member.killed ? 0 : state.posts.filter(p => p.seq > lastReadSeq).length
      const stats = postStats.get(member.name)
      return {
        name: member.name,
        sessionId: member.sessionId,
        role: member.role,
        ...(member.spawnedBy ? { spawnedBy: member.spawnedBy } : {}),
        backend: member.backend,
        ...(currentModel ? { model: currentModel } : {}),
        workspaceMode: member.workspaceMode,
        workspacePath: member.workspacePath,
        ...(member.gitBranch ? { gitBranch: member.gitBranch } : {}),
        ...(member.brief ? { brief: member.brief } : {}),
        ...(member.forkedFrom ? { forkedFrom: member.forkedFrom } : {}),
        ...(member.isolated ? { isolated: true } : {}),
        ...(member.readOnly ? { readOnly: true } : {}),
        ...(member.spawnSeq !== undefined ? { spawnSeq: member.spawnSeq } : {}),
        createdAt: member.createdAt,
        ...(member.killedAt !== undefined ? { killedAt: member.killedAt } : {}),
        ...(member.lastReadSeq !== undefined ? { lastReadSeq: member.lastReadSeq } : {}),
        ...(member.lastNudgedSeq !== undefined ? { lastNudgedSeq: member.lastNudgedSeq } : {}),
        ...(member.waitSince !== undefined ? { waitSince: member.waitSince } : {}),
        ...(member.wakeMode ? { wakeMode: member.wakeMode } : {}),
        ...(member.phase ? { phase: member.phase } : {}),
        ...(member.lastStopReason ? { lastStopReason: member.lastStopReason } : {}),
        ...(member.lastError ? { lastError: member.lastError } : {}),
        ...(member.failureCount !== undefined && member.failureCount > 0 ? { failureCount: member.failureCount } : {}),
        ...(member.doneSeq !== undefined ? { doneSeq: member.doneSeq } : {}),
        ...(member.replacedBy ? { replacedBy: member.replacedBy } : {}),
        ...(member.workspaceTransferred ? { workspaceTransferred: true } : {}),
        state: this.computeMemberState(member),
        modelLabel,
        ...(reasoningEffort ? { reasoningEffort } : {}),
        unread,
        postCount: stats?.count ?? 0,
        ...(stats ? { lastPostSeq: stats.lastSeq } : {}),
      }
    })

    const liveWorkers = state.members.filter(m => m.role === 'worker' && !m.killed).length
    const guard = this.coordinatorGuards.get(root.id)
    const stallWarning = this.computeStallWarning(state, members, guard)
    const etag = this.computeViewEtag(state, members, head, stallWarning)
    const availableModels = includeModels ? await this.listModels(root, true) : undefined

    return {
      sessionId: root.id,
      active: state.active,
      title: state.title,
      maxLiveWorkers: state.maxLiveWorkers,
      liveWorkers,
      head,
      totalPosts: state.posts.length,
      etag,
      ...(stallWarning ? { stallWarning } : {}),
      ...(!this.store.isDurable ? { durable: false, ...(this.store.lastError ? { persistenceError: this.store.lastError } : {}) } : {}),
      members,
      posts: state.posts,
      ...(availableModels ? { availableModels } : {}),
    }
  }

  private computeViewEtag(
    state: SwarmStateSnapshot,
    members: readonly SwarmMemberView[],
    head: number,
    stallWarning: string | undefined,
  ): string {
    const memberSig = members
      .map(m => `${m.name}:${m.state}:${m.phase ?? ''}:${m.doneSeq ?? ''}:${m.failureCount ?? 0}:${m.lastError ?? ''}:${m.modelLabel}:${m.reasoningEffort ?? ''}:${m.isolated ? 'I' : ''}:${m.readOnly ? 'R' : ''}:${m.lastReadSeq ?? 0}:${m.waitSince ?? ''}:${m.wakeMode ?? ''}`)
      .join('|')
    const raw = `${state.active ? 1 : 0}|${this.store.isDurable ? 1 : 0}|${state.title}|${state.maxLiveWorkers}|${head}|${state.posts.length}|${stallWarning ?? ''}|${memberSig}`
    return createHash('sha256').update(raw).digest('hex').slice(0, 32)
  }

  /** Lightweight stall detector (cheap monitor equivalent without an extra LLM worker). */
  private computeStallWarning(
    state: SwarmStateSnapshot,
    members: readonly Pick<SwarmMemberView, 'name' | 'role' | 'state' | 'phase' | 'lastReadSeq' | 'waitSince' | 'wakeMode' | 'isolated'>[],
    guard?: Pick<CoordinatorGuardState, 'goalActive' | 'awaitingInitialSpawn' | 'goalStartSeq'>,
  ): string | undefined {
    if (!state.active) return undefined
    const liveMembers = members.filter(m => m.state !== 'killed')
    const liveWorkers = liveMembers.filter(m => m.role === 'worker')
    const isActivelyWorking = (m: Pick<SwarmMemberView, 'state' | 'waitSince' | 'wakeMode'>): boolean =>
      m.state === 'working' && !(m.waitSince !== undefined && m.wakeMode && m.wakeMode !== 'working')
    if (liveMembers.some(isActivelyWorking)) return undefined

    const awaitingInitialSpawn = guard?.goalActive === true && guard.awaitingInitialSpawn === true
    const goalStartSeq = guard?.goalActive === true ? guard.goalStartSeq : 0
    const lastNonSystem = [...state.posts].reverse().find(p => p.kind === 'message' || p.kind === 'brief')
    if (
      lastNonSystem
      && lastNonSystem.seq > goalStartSeq
      && lastNonSystem.author === COORDINATOR_NAME
      && lastNonSystem.kind === 'message'
      && isCoordinatorDonePost(lastNonSystem.content)
    ) {
      return undefined
    }

    if (liveWorkers.length === 0) {
      if (awaitingInitialSpawn) {
        return 'Possible stall: @coordinator is idle with 0 live workers and no [done] summary; spawn worker(s) with swarm({ action: "add", ... }) or post [done] to wrap up.'
      }
      return undefined
    }

    const failedWorkers = liveWorkers.filter(m => m.phase === 'failed')
    if (failedWorkers.length > 0) {
      const names = failedWorkers.map(m => `@${m.name}`).join(', ')
      return `Action needed: ${names} stopped abnormally; use resume, replace (0 net slots), or kill to recover.`
    }

    if (!lastNonSystem) return undefined

    const activeNames = liveMembers.map(m => m.name)
    const isolatedNames = new Set(liveMembers.filter(m => m.isolated).map(m => m.name))
    for (const member of liveMembers) {
      const lastRead = member.lastReadSeq ?? 0
      const unreadMention = [...state.posts].reverse().find(p =>
        p.seq > lastRead
        && p.author !== member.name
        && (p.kind === 'message' || p.kind === 'brief')
        && resolveDispatchTargets(p.mentions, p.author, activeNames, { excludeFromAll: isolatedNames }).includes(member.name),
      )
      if (unreadMention) {
        return `Possible stall: all members are idle, and @${member.name} has an unread mention in #${unreadMention.seq}.`
      }
    }

    if (lastNonSystem.author !== COORDINATOR_NAME) {
      return `Possible stall: all workers are idle after #${lastNonSystem.seq} from @${lastNonSystem.author}; @coordinator may need to assign next steps or wrap up.`
    }
    return undefined
  }

  private postMatchesWaiter(
    post: SwarmBoardPost,
    memberName: string,
    mentionsOnly: boolean,
    activeMemberNames: readonly string[],
    isolatedNames?: ReadonlySet<string>,
  ): boolean {
    if (post.author === memberName) return false
    if (post.kind === 'kill' || post.kind === 'model-switch') return false
    const dispatchOptions = isolatedNames && isolatedNames.size > 0
      ? { excludeFromAll: isolatedNames }
      : undefined
    if (post.kind === 'system') {
      // Allow explicit system failure alerts mentioning a member (e.g. @coordinator) to wake `swarm_wait`.
      return post.mentions.length > 0
        && resolveDispatchTargets(post.mentions, post.author, activeMemberNames, dispatchOptions).includes(memberName)
    }
    if (!mentionsOnly) return true
    return resolveDispatchTargets(post.mentions, post.author, activeMemberNames, dispatchOptions).includes(memberName)
  }

  private notifyWaiters(root: DshAgent, post: SwarmBoardPost): Set<string> {
    const bucket = this.waiters.get(root.id)
    const woken = new Set<string>()
    if (!bucket || bucket.size === 0) return woken

    const state = this.stateOf(root.session)
    const activeMembers = state.members.filter(m => !m.killed)
    const activeNames = activeMembers.map(m => m.name)
    const isolatedNames = new Set(activeMembers.filter(m => m.isolated).map(m => m.name))
    const head = Math.max(headSeqOf(state), post.seq)

    for (const waiter of [...bucket]) {
      const waiterMember = activeMembers.find(m => m.name === waiter.memberName)
      const waiterIsolated = waiterMember?.isolated === true
      const effectiveSince = waiterIsolated
        ? Math.max(waiter.since, waiterMember?.spawnSeq ?? 0)
        : waiter.since
      if (post.seq <= effectiveSince) continue
      const effectiveMentionsOnly = waiterIsolated ? true : waiter.mentionsOnly
      if (!this.postMatchesWaiter(post, waiter.memberName, effectiveMentionsOnly, activeNames, isolatedNames)) continue

      waiter.cleanup()
      woken.add(waiter.memberName)
      this.recordMemberRead(root, waiter.memberName, head)
      this.recordMemberWait(root, waiter.memberName, 'working')
      const posts = waiterIsolated
        ? state.posts.filter(p =>
            p.seq > effectiveSince
            && this.postMatchesWaiter(p, waiter.memberName, true, activeNames, isolatedNames),
          )
        : state.posts.filter(p => p.seq > waiter.since)
      waiter.resolve({
        woken: true,
        immediate: false,
        head,
        since: effectiveSince,
        posts,
      })
    }

    return woken
  }

  private rejectAllWaiters(message: string): void {
    for (const bucket of this.waiters.values()) {
      for (const waiter of [...bucket]) {
        waiter.cleanup()
        waiter.reject(new Error(message))
      }
    }
    this.waiters.clear()
  }

  private rejectWaitersForMember(rootId: string, memberName: string, message: string): void {
    const bucket = this.waiters.get(rootId)
    if (!bucket) return
    for (const waiter of [...bucket]) {
      if (waiter.memberName !== memberName) continue
      waiter.cleanup()
      waiter.reject(new Error(message))
    }
  }

  private recordMemberRead(root: DshAgent, name: string, seq: number): void {
    if (seq <= 0) return
    const state = this.stateOf(root.session)
    const member = state.members.find(m => m.name === name)
    if (!member || (member.lastReadSeq ?? 0) >= seq) return
    this.updateState(root, current => ({
      ...current,
      members: patchMember(current.members, name, member => ({
        ...member,
        lastReadSeq: Math.max(member.lastReadSeq ?? 0, seq),
      })),
    }))
  }

  private recordMemberNudged(root: DshAgent, name: string, seq: number): void {
    if (seq <= 0) return
    const state = this.stateOf(root.session)
    const member = state.members.find(m => m.name === name)
    if (!member || (member.lastNudgedSeq ?? 0) >= seq) return
    this.updateState(root, current => ({
      ...current,
      members: patchMember(current.members, name, member => ({
        ...member,
        lastNudgedSeq: Math.max(member.lastNudgedSeq ?? 0, seq),
      })),
    }))
  }

  private recordMemberWait(root: DshAgent, name: string, wakeMode: SwarmWakeMode, waitSince?: number): void {
    this.updateState(root, current => ({
      ...current,
      members: patchMember(current.members, name, member => ({
        ...member,
        wakeMode,
        ...(waitSince !== undefined ? { waitSince } : {}),
      })),
    }))
  }

  private recordDirectDelivery(sessionId: string, seq: number): void {
    let set = this.deliveredDirectSeqs.get(sessionId)
    if (!set) {
      set = new Set()
      this.deliveredDirectSeqs.set(sessionId, set)
    }
    set.add(seq)
  }

  private checkRateLimit(rootId: string, authorName: string): void {
    if (this.rateLimitPerMinute <= 0) return
    const now = Date.now()
    const cutoff = now - 60_000
    const key = `${rootId}:${authorName}`
    const prev = this.postRateWindows.get(key) ?? []
    const recent = prev.filter(ts => ts > cutoff)
    if (recent.length >= this.rateLimitPerMinute) {
      this.postRateWindows.set(key, recent)
      throw new Error(
        `Board rate limit exceeded for @${authorName} (${this.rateLimitPerMinute} posts/min). `
        + 'Wait briefly or batch your updates into a single `swarm_post`.',
      )
    }
    recent.push(now)
    this.postRateWindows.set(key, recent)
    // Opportunistically prune expired buckets so inactive sessions do not leak memory.
    if (this.postRateWindows.size > 64) {
      for (const [k, list] of this.postRateWindows) {
        if (list.every(ts => ts <= cutoff)) this.postRateWindows.delete(k)
      }
    }
  }

  private createBoardPost(
    root: DshAgent,
    input: {
      readonly author: string
      readonly authorRole: SwarmBoardPost['authorRole']
      readonly content: string
      readonly mentions: readonly string[]
      readonly kind: SwarmPostKind
    },
  ): SwarmBoardPost {
    const state = this.stateOf(root.session)
    return {
      id: `post-${state.nextPostSeq}-${randomBytes(3).toString('hex')}`,
      seq: state.nextPostSeq,
      author: input.author,
      authorRole: input.authorRole,
      content: input.content,
      mentions: [...input.mentions],
      kind: input.kind,
      timestamp: Date.now(),
    }
  }

  private appendBoardPost(
    root: DshAgent,
    input: {
      readonly author: string
      readonly authorRole: SwarmBoardPost['authorRole']
      readonly content: string
      readonly mentions: readonly string[]
      readonly kind: SwarmPostKind
    },
  ): SwarmBoardPost {
    const post = this.createBoardPost(root, input)
    this.updateState(root, current => withPost(current, post, this.maxBoardPosts))
    return post
  }

  private async appendBoardPostDurable(
    root: DshAgent,
    input: {
      readonly author: string
      readonly authorRole: SwarmBoardPost['authorRole']
      readonly content: string
      readonly mentions: readonly string[]
      readonly kind: SwarmPostKind
    },
  ): Promise<SwarmBoardPost> {
    const post = this.createBoardPost(root, input)
    await this.updateStateDurable(root, current => withPost(current, post, this.maxBoardPosts))
    return post
  }

  private registerWorkspaceWritableRoots(
    root: DshAgent,
    childSessionId: string,
    info: {
      readonly mode: Exclude<SwarmWorkspaceMode, 'inherit'>
      readonly repoRoot?: string
      readonly workspacePath: string
      readonly provisionedRoot?: string
    },
  ): void {
    const policy = this.ctx.get<DshSandboxPolicy>('sandboxPolicy')
    if (!policy || typeof policy.registerWritableRoot !== 'function') return
    const childAgent = this.ctx.agents.get(childSessionId)
    const workRoot = info.provisionedRoot ?? info.workspacePath

    const register = (session: DshSession, dir: string, label: string): void => {
      try {
        policy.registerWritableRoot!(session, dir)
      } catch (err) {
        this.ctx.logger?.warn?.(
          `[dsh-plugin-swarm] Failed to register writable sandbox root "${dir}" for ${label}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }

    if (childAgent) {
      const childRoots = new Set<string>()
      // For `share` worktrees, `.git` points into `<repoRoot>/.git/worktrees/...`,
      // so `repoRoot` must be writable for `git add && git commit` even when the host
      // anchors the child session's `header.cwd` on the worktree directory.
      if (info.mode === 'share' && info.repoRoot) {
        childRoots.add(info.repoRoot)
      }
      // Also register the isolated workspace root itself when it is not already covered
      // by `repoRoot` (e.g. `branch` mode or a custom external `workspaceRootDir`).
      if (workRoot && (!info.repoRoot || !childRoots.has(info.repoRoot) || !isSameOrWithinPath(info.repoRoot, workRoot))) {
        childRoots.add(workRoot)
      }
      for (const dir of childRoots) {
        register(childAgent.session, dir, `worker session ${childSessionId}`)
      }
    }

    // If an isolated workspace is configured outside `repoRoot`, also grant the coordinator
    // session access so it can inspect, verify, and merge worker deliverables.
    if (workRoot && (!info.repoRoot || !isSameOrWithinPath(info.repoRoot, workRoot))) {
      register(root.session, workRoot, `coordinator session ${root.id}`)
    }
  }

  private async applyReadOnlySandbox(childSessionId: string): Promise<void> {
    const policy = this.ctx.get<DshSandboxPolicy>('sandboxPolicy')
    if (!policy || typeof policy.setSandboxMode !== 'function') return
    const childAgent = this.ctx.agents.get(childSessionId)
    if (!childAgent) return
    try {
      await policy.setSandboxMode(childAgent.session, 'read-only')
    } catch {
      // Best-effort: tool guard still enforces read-only boundaries even if OS sandbox is unavailable.
    }
  }

  private cwdOf(agent: DshAgent): string {
    const wd = this.ctx.get<DshHostContext['workingDirectory']>('workingDirectory')
    return wd?.get(agent.session) ?? agent.session.header.cwd ?? process.cwd()
  }

  private modelRefOf(agent: DshAgent | undefined): SwarmModelRef | undefined {
    if (!agent) return undefined
    const cur = sanitizeModelRef(agent.model?.current())
    if (cur) return cur
    if (agent.options?.provider && agent.options.model) {
      return sanitizeModelRef({
        provider: agent.options.provider,
        model: agent.options.model,
        ...(agent.options.reasoningEffort !== undefined ? { reasoningEffort: agent.options.reasoningEffort } : {}),
      })
    }
    return undefined
  }

  /**
   * Resolve model + reasoning effort selection cleanly:
   *  - Explicit `model` changes provider/model; if `reasoningEffort` is omitted and the model changed,
   *    we do NOT carry over an old effort that might be unsupported by the new model.
   *  - Explicit `reasoningEffort` alone inherits `fallbackModel`'s provider/model and overrides only effort.
   *  - `reasoningEffort: "default"` explicitly clears reasoningEffort to let the provider/model default apply.
   *  - When the matched catalog model advertises `reasoningEfforts`, validate the requested level early
   *    with a clear error listing the model's supported values.
   */
  private async resolveModelSelection(
    caller: DshAgent,
    options: {
      readonly model?: string
      readonly reasoningEffort?: string
      readonly fallbackModel?: SwarmModelRef
    },
  ): Promise<{
    readonly modelRef?: SwarmModelRef
    readonly agentOptions?: {
      readonly provider?: string
      readonly model?: string
      readonly reasoningEffort?: string
    }
  }> {
    const rawModel = options.model?.trim()
    const rawEffort = normalizeReasoningEffort(options.reasoningEffort)
    const fallback = sanitizeModelRef(options.fallbackModel)

    // Fast path: neither model nor reasoningEffort explicitly requested.
    if (!rawModel && !rawEffort) {
      return {
        ...(fallback ? {
          modelRef: fallback,
          agentOptions: {
            provider: fallback.provider,
            model: fallback.model,
            ...(fallback.reasoningEffort ? { reasoningEffort: fallback.reasoningEffort } : {}),
          },
        } : {}),
      }
    }

    const catalog = await this.listModels(caller, true)
    let resolvedBase: { readonly provider: string; readonly model: string } | undefined
    let catalogEntry: SwarmModelOption | undefined

    if (rawModel) {
      const lower = rawModel.toLowerCase()
      catalogEntry = catalog.find(m => m.display.toLowerCase() === lower)
        ?? catalog.find(m => m.id.toLowerCase() === lower || m.name.toLowerCase() === lower)
      if (catalogEntry) {
        resolvedBase = { provider: catalogEntry.provider, model: catalogEntry.id }
      } else {
        const slash = rawModel.indexOf('/')
        if (slash > 0 && slash < rawModel.length - 1) {
          resolvedBase = { provider: rawModel.slice(0, slash), model: rawModel.slice(slash + 1) }
        } else {
          const current = this.modelRefOf(caller) ?? fallback
          if (current) {
            resolvedBase = { provider: current.provider, model: rawModel }
          } else {
            throw new Error(`Unknown model "${rawModel}". Run \`swarm({ action: "models", all: true })\` to list available models.`)
          }
        }
        const exactKey = `${resolvedBase.provider}/${resolvedBase.model}`.toLowerCase()
        catalogEntry = catalog.find(m => m.display.toLowerCase() === exactKey)
      }
    } else if (fallback) {
      resolvedBase = { provider: fallback.provider, model: fallback.model }
      const exactKey = `${fallback.provider}/${fallback.model}`.toLowerCase()
      catalogEntry = catalog.find(m => m.display.toLowerCase() === exactKey)
    }

    let effectiveEffort: string | undefined
    if (rawEffort) {
      if (isResetReasoningEffort(rawEffort)) {
        effectiveEffort = undefined
      } else if (catalogEntry?.reasoningEfforts !== undefined) {
        if (catalogEntry.reasoningEfforts.length === 0) {
          throw new Error(
            `Model "${catalogEntry.display}" does not declare selectable reasoning efforts. `
            + 'Omit `reasoning_effort` or pass `"default"`.',
          )
        }
        const matched = catalogEntry.reasoningEfforts.find(e => e.toLowerCase() === rawEffort.toLowerCase())
        if (!matched) {
          throw new Error(
            `Unsupported reasoning_effort "${rawEffort}" for model "${catalogEntry.display}". `
            + `Supported levels: ${catalogEntry.reasoningEfforts.join(', ')} (or "default").`,
          )
        }
        effectiveEffort = matched
      } else {
        effectiveEffort = rawEffort
      }
    } else if (resolvedBase && fallback && resolvedBase.provider === fallback.provider && resolvedBase.model === fallback.model) {
      effectiveEffort = fallback.reasoningEffort
    }

    if (resolvedBase) {
      const modelRef: SwarmModelRef = {
        provider: resolvedBase.provider,
        model: resolvedBase.model,
        ...(effectiveEffort ? { reasoningEffort: effectiveEffort } : {}),
      }
      return {
        modelRef,
        agentOptions: {
          provider: modelRef.provider,
          model: modelRef.model,
          ...(modelRef.reasoningEffort ? { reasoningEffort: modelRef.reasoningEffort } : {}),
        },
      }
    }

    return effectiveEffort
      ? { agentOptions: { reasoningEffort: effectiveEffort } }
      : {}
  }

  private buildWorkerInitialPrompt(info: {
    readonly workerName: string
    readonly spawnedBy: string
    readonly title: string
    readonly workspaceMode: SwarmWorkspaceMode
    readonly workspacePath: string
    readonly gitBranch?: string
    readonly assignment: string
    readonly boardSeq: number
    readonly isolated?: boolean
    readonly readOnly?: boolean
    readonly coldForkContext?: {
      readonly sourceName: string
      readonly sourceState: 'killed' | 'stopped' | 'failed'
      readonly sourceBrief?: string
      readonly handoverNote?: string
      readonly sourcePosts: readonly SwarmBoardPost[]
    }
  }): string {
    const doneExample = info.workspaceMode !== 'inherit'
      ? `\`swarm_post({ message: "@${info.spawnedBy} [done] <summary of changes, branch ${info.gitBranch ?? '<branch>'}, commit <hash>, and test output>" })\``
      : `\`swarm_post({ message: "@${info.spawnedBy} [done] <concise summary of findings/changes and verification output>" })\``
    const modeFlags = [
      ...(info.isolated ? ['isolated (blind / zero-context)'] : []),
      ...(info.readOnly ? ['read-only (host-enforced)'] : []),
    ]
    const lines = [
      `You are worker \`@${info.workerName}\` in Swarm "${info.title}".`,
      `Spawned by: \`@${info.spawnedBy}\`.`,
      `Workspace (${info.workspaceMode}): \`${info.workspacePath}\`${info.gitBranch ? ` (branch: \`${info.gitBranch}\`)` : ''}.`,
      ...(modeFlags.length > 0 ? [`Mode: ${modeFlags.join(', ')}.`] : []),
      '',
      `### Assignment (Board #${info.boardSeq})`,
      info.assignment,
      '',
      '### Execution & Reporting Rules',
      '- **Start executing immediately — do NOT post "starting / reading files" chatter**: do NOT call `swarm_post` or end your turn just to acknowledge the brief or announce a plan. Use your tools right away and keep working until your assigned task is complete and verified.',
      '- Stay strictly within your assigned scope; do not edit files owned by other workers.',
      ...(info.readOnly
        ? ['- **Read-only constraint (host-enforced)**: you must NOT write, edit, patch, or delete files or execute mutating shell commands. Use read/search tools and read-only verification commands only.']
        : []),
      ...(info.isolated
        ? ['- **Isolated (blind) mode**: you have no visibility into prior conversation history, peer workers, or board history (`swarm_read` is disabled). Rely strictly on this assignment and the files/evidence you inspect directly.']
        : []),
      ...(info.workspaceMode !== 'inherit'
        ? [`- Before reporting done, \`git add && git commit\` your changes in \`${info.workspacePath}\` (push to a remote only if explicitly asked).`]
        : []),
      `- Only call \`swarm_post\` when you have a real deliverable, peer handoff (\`@<peer>\`), or blocker (\`@${info.spawnedBy} ...\`). Put \`[done]\` right after the \`@mention\` (never at the end), e.g.: ${doneExample}`,
      '- ONLY after calling `swarm_post` with your final `[done]` report, peer handoff, or blocker, **stop calling tools and end your turn immediately** — do NOT call `swarm_wait`.',
      ...(info.isolated
        ? ['- Do not spawn sub-helpers unless your assignment explicitly requires it.']
        : [`- Cite earlier posts by \`#seq\` (e.g. \`#${info.boardSeq}\`) and call \`swarm_read({ seqs: [...] })\` or \`swarm_read({ since: 0 })\` if you need earlier board history. Do not spawn sub-helpers unless your assignment requires it.`]),
    ]
    if (info.coldForkContext) {
      const cf = info.coldForkContext
      lines.push(
        '',
        `### Handover Context (Forked from \`@${cf.sourceName}\`, currently ${cf.sourceState})`,
        `\`@${cf.sourceName}\` is no longer loaded in memory, so its prior work is handed over from the shared board record below (use \`swarm_read({ since: 0 })\` if you need earlier posts).`,
      )
      if (cf.handoverNote) {
        lines.push(`Handover note: ${cf.handoverNote}`)
      }
      if (cf.sourceBrief) {
        const clippedBrief = cf.sourceBrief.length > 600 ? `${cf.sourceBrief.slice(0, 600)}...` : cf.sourceBrief
        lines.push(`Previous brief: ${clippedBrief}`)
      }
      if (cf.sourcePosts.length > 0) {
        lines.push(
          ...cf.sourcePosts.map(p => {
            const snippet = p.content.length > 320
              ? `${p.content.slice(0, 320)}... [truncated; call swarm_read({ seqs: [${p.seq}] })]`
              : p.content
            return `[#${p.seq}] @${p.author}: ${snippet}`
          }),
        )
      }
    }
    return lines.join('\n')
  }

  private watchActivation(root: DshAgent, workerName: string, activation: DshSubagentActivation): void {
    void activation.result.then((res) => {
      if (this.activations.get(activation.childId) === activation) {
        this.activations.delete(activation.childId)
      }
      const kind = classifyStopReason(res?.stopReason)
      if (kind === 'normal') return
      if (kind === 'aborted') {
        if (this.interrupting.delete(activation.childId)) return
        const member = this.stateOf(root.session).members.find(m => m.sessionId === activation.childId)
        if (!member || member.killed || member.workspaceTransferred) return
        this.recordMemberIdle(root, workerName, res.stopReason)
        return
      }
      const diagnostic = res?.diagnostic?.trim()
      const detail = diagnostic || (
        kind === 'refusal'
          ? 'Worker declined the assigned task (refusal).'
          : kind === 'max-tokens'
            ? 'Worker hit its token limit (max-tokens).'
            : `Worker stopped abnormally (${res.stopReason}).`
      )
      void this.handleWorkerFailure(
        root,
        workerName,
        res.stopReason,
        detail,
        kind,
      ).catch(() => undefined)
    }, (err) => {
      if (this.activations.get(activation.childId) === activation) {
        this.activations.delete(activation.childId)
      }
      if (this.interrupting.delete(activation.childId)) return
      const message = err instanceof Error ? err.message : String(err)
      void this.handleWorkerFailure(root, workerName, 'error', message, 'error').catch(() => undefined)
    })
  }

  private markMemberRunning(sessionId: string): void {
    for (const agent of this.ctx.agents.list()) {
      const state = this.stateOf(agent.session)
      if (!state.active) continue
      const member = state.members.find(m => m.sessionId === sessionId && !m.killed)
      if (!member) continue
      if (member.phase !== 'running') {
        this.updateState(agent, current => ({
          ...current,
          members: patchMember(current.members, member.name, m => ({ ...m, phase: 'running' })),
        }))
      }
      return
    }
  }

  private recordMemberDone(root: DshAgent, name: string, seq: number): void {
    this.updateState(root, current => ({
      ...current,
      members: patchMember(current.members, name, m => ({ ...m, doneSeq: seq })),
    }))
  }

  private clearMemberDone(root: DshAgent, name: string): void {
    const state = this.stateOf(root.session)
    const target = state.members.find(m => m.name === name)
    if (!target || target.doneSeq === undefined) return
    this.updateState(root, current => ({
      ...current,
      members: patchMember(current.members, name, ({ doneSeq: _doneSeq, ...rest }) => rest),
    }))
  }

  private recordMemberFailed(root: DshAgent, name: string, stopReason: string, errorMessage: string): void {
    const clipped = errorMessage.trim().slice(0, 400) || `Stopped abnormally (${stopReason})`
    this.updateState(root, current => ({
      ...current,
      members: patchMember(current.members, name, m => ({
        ...m,
        phase: 'failed' as SwarmMemberPhase,
        lastStopReason: stopReason,
        lastError: clipped,
        failureCount: (m.failureCount ?? 0) + 1,
        wakeMode: 'mentions',
      })),
    }))
  }

  private recordMemberHealthyRunning(root: DshAgent, name: string): void {
    this.updateState(root, current => ({
      ...current,
      members: patchMember(current.members, name, ({ lastError: _err, waitSince: _ws, doneSeq: _ds, ...rest }) => ({
        ...rest,
        phase: 'running' as SwarmMemberPhase,
        wakeMode: 'working',
      })),
    }))
  }

  private recordMemberIdle(root: DshAgent, name: string, stopReason: string): void {
    this.updateState(root, current => ({
      ...current,
      members: patchMember(current.members, name, ({ lastError: _err, ...rest }) => ({
        ...rest,
        phase: 'idle' as SwarmMemberPhase,
        lastStopReason: stopReason,
        failureCount: 0,
      })),
    }))
  }

  /**
   * Record an abnormal worker exit/crash, post a visible alert onto the board,
   * and wake its owner (`spawnedBy` or `@coordinator`) so the swarm never stalls silently.
   */
  private async handleWorkerFailure(
    root: DshAgent,
    workerName: string,
    stopReason: string,
    errorMessage: string,
    kind: Exclude<ClassifiedStopReason, 'normal' | 'aborted'> = 'error',
  ): Promise<void> {
    const state = this.stateOf(root.session)
    if (!state.active) return
    const member = state.members.find(m => m.name === workerName && !m.killed)
    if (!member) return
    if (this.reportedFailureForTurn.has(member.sessionId)) {
      const clipped = errorMessage.trim().slice(0, 400)
      const existingGeneric = !member.lastError
        || member.lastError.startsWith('Worker ended with stopReason=')
        || member.lastError.startsWith('Worker stopped abnormally')
        || member.lastError.startsWith('Worker hit its token limit')
        || member.lastError.startsWith('Worker declined')
      const incomingSpecific = clipped !== ''
        && !clipped.startsWith('Worker ended with stopReason=')
        && !clipped.startsWith('Worker stopped abnormally')
        && !clipped.startsWith('Worker hit its token limit')
        && !clipped.startsWith('Worker declined')
      if (existingGeneric && incomingSpecific) {
        this.updateState(root, current => ({
          ...current,
          members: patchMember(current.members, workerName, m => ({ ...m, lastError: clipped })),
        }))
      }
      return
    }
    this.reportedFailureForTurn.add(member.sessionId)

    this.recordMemberFailed(root, workerName, stopReason, errorMessage)

    const updatedFailureCount = this.stateOf(root.session).members.find(m => m.name === workerName)?.failureCount ?? 1
    const ownerName = member.spawnedBy ?? COORDINATOR_NAME
    const owner = state.members.find(m => m.name === ownerName && !m.killed)
    const mentions = owner ? [owner.name] : []
    const clipped = errorMessage.trim().slice(0, 300)
    const recoveryHint = kind === 'max-tokens'
      ? `Context/token ceiling reached — prefer \`swarm({ action: "replace", name: "${workerName}" })\` (0 net slots, preserves workspace, fresh context) with a narrower brief instead of retrying \`resume\`.`
      : kind === 'refusal'
        ? `Worker declined the request — adjust the brief or switch models via \`swarm({ action: "replace", name: "${workerName}", model?: "..." })\` or \`swarm({ action: "kill", name: "${workerName}" })\`.`
        : updatedFailureCount >= 2
          ? `Repeated failures (${updatedFailureCount}x) — prefer \`swarm({ action: "replace", name: "${workerName}" })\` (0 net slots, preserves workspace; optionally switch \`model\`) instead of retrying \`resume\`, or \`swarm({ action: "kill", name: "${workerName}" })\` if unneeded.`
          : `Try \`swarm({ action: "resume", name: "${workerName}" })\` first (0 extra slots), use \`swarm({ action: "replace", name: "${workerName}" })\` to hand off to a fresh worker (0 net slots, preserves workspace), or \`swarm({ action: "kill", name: "${workerName}" })\` to free the slot.`
    const headline = kind === 'refusal'
      ? `Worker @${workerName} declined the task (${stopReason}): ${clipped}.`
      : kind === 'max-tokens'
        ? `Worker @${workerName} hit its token limit (${stopReason}): ${clipped}.`
        : `Worker @${workerName} stopped abnormally (${stopReason}): ${clipped}.`
    const alertContent = `@${owner?.name ?? COORDINATOR_NAME} ${headline} ${recoveryHint}`

    const post = this.appendBoardPost(root, {
      author: 'system',
      authorRole: 'system',
      content: alertContent,
      mentions,
      kind: 'system',
    })

    const wokenByWait = this.notifyWaiters(root, post)
    if (owner && owner.name !== workerName && !wokenByWait.has(owner.name)) {
      const alertText = `[Swarm Alert #${post.seq}] ${alertContent}`
      const workerAgent = this.ctx.agents.get(member.sessionId)
      try {
        if (workerAgent) {
          await this.ctx.subagents.sendMessage(
            workerAgent,
            owner.sessionId,
            [{ type: 'text', text: alertText }],
            { signal: new AbortController().signal },
          )
        } else if (owner.role === 'coordinator' && typeof root.steer === 'function') {
          root.steer({
            id: `swarm-alert-${post.id}`,
            role: 'user',
            content: [{ type: 'text', text: alertText }],
            source: { kind: 'user' },
          })
        } else {
          await this.ctx.subagents.sendMessage(
            root,
            owner.sessionId,
            [{ type: 'text', text: alertText }],
            { signal: new AbortController().signal },
          )
        }
      } catch {
        // Best-effort delivery to owner.
      }
    }
  }

  /**
   * Handle worker turn completion:
   *  - Surface abnormal `stopReason`s as visible failures
   *  - Run Park Guard if unread `@mentions` exist
   *  - Run Worker Continuation Guard if the worker stopped prematurely without `[done]` or `@mention` handoff
   *  - Auto-mirror final assistant output onto the board (or alert owner on silent stall once nudges are exhausted)
   */
  private async handleSubagentEnd(info: DshSubagentRunEndInfo): Promise<void> {
    this.activations.delete(info.id)
    const didPostExplicitly = this.postedInCurrentTurn.has(info.id)
    if (didPostExplicitly) {
      this.postedInCurrentTurn.delete(info.id)
    }
    const didPostActionable = this.actionablePostInTurn.has(info.id)
    if (didPostActionable) {
      this.actionablePostInTurn.delete(info.id)
    }

    const text = (info.lastAssistantMessage ?? [])
      .filter((b): b is DshContentBlock => b.type === 'text' && typeof b.text === 'string')
      .map(b => b.text)
      .join('\n')
      .trim()

    // Find which live root session owns this worker.
    for (const agent of this.ctx.agents.list()) {
      const state = this.stateOf(agent.session)
      if (!state.active) continue
      const member = state.members.find(m => m.sessionId === info.id && !m.killed)
      if (!member) continue

      const stopKind = classifyStopReason(info.stopReason)
      if (stopKind === 'aborted') {
        if (this.interrupting.delete(info.id) || member.killed || member.workspaceTransferred) {
          return
        }
        this.recordMemberIdle(agent, member.name, info.stopReason || 'aborted')
        return
      }
      if (stopKind !== 'normal') {
        const diagnostic = info.diagnostic?.trim()
        const errDetail = diagnostic
          || (text
            ? `${info.stopReason}: ${text.slice(0, 220)}`
            : `Worker ended with stopReason="${info.stopReason}" without reporting on the board`)
        await this.handleWorkerFailure(agent, member.name, info.stopReason, errDetail, stopKind)
        return
      }

      this.recordMemberIdle(agent, member.name, info.stopReason || 'completed')

      const activeMembers = state.members.filter(m => !m.killed)
      const activeNameSet = new Set(activeMembers.map(m => m.name))
      const textMentions = text ? extractMentions(text, activeNameSet) : []
      const textIsActionable = Boolean(text && (textMentions.length > 0 || isDonePost(text)))
      const ownerName = member.spawnedBy ?? COORDINATOR_NAME

      // Check for unread @mentions first (Park Guard takes precedence over premature-stop nudging).
      const hasUnreadMentions = () => {
        const curState = this.stateOf(agent.session)
        const curMember = curState.members.find(m => m.name === member.name && !m.killed)
        if (!curMember) return { curMember: undefined, lastRead: 0, unreadMentions: [] as SwarmBoardPost[] }
        const lastRead = curMember.isolated
          ? Math.max(curMember.lastReadSeq ?? 0, curMember.spawnSeq ?? 0)
          : (curMember.lastReadSeq ?? 0)
        const lastNudged = curMember.lastNudgedSeq ?? 0
        const curActive = curState.members.filter(m => !m.killed)
        const activeNames = curActive.map(m => m.name)
        const isolatedNames = new Set(curActive.filter(m => m.isolated).map(m => m.name))
        const unreadMentions = curState.posts.filter(p =>
          p.seq > lastRead
          && p.seq > lastNudged
          && p.author !== member.name
          && (p.kind === 'message' || p.kind === 'brief')
          && resolveDispatchTargets(p.mentions, p.author, activeNames, { excludeFromAll: isolatedNames }).includes(member.name),
        )
        return { curMember, lastRead, unreadMentions }
      }

      const sendParkGuardNudge = async (): Promise<boolean> => {
        const { curMember, lastRead, unreadMentions } = hasUnreadMentions()
        if (!curMember || unreadMentions.length === 0) return false
        const newestUnread = unreadMentions[unreadMentions.length - 1]!
        this.recordMemberNudged(agent, member.name, newestUnread.seq)

        const seqList = unreadMentions.map(p => `#${p.seq} (@${p.author})`).join(', ')
        const preview = unreadMentions
          .slice(-3)
          .map(p => {
            const snippet = p.content.length > 240 ? `${p.content.slice(0, 240)}...` : p.content
            return `[#${p.seq}] @${p.author}: ${snippet}`
          })
          .join('\n')

        const parkGuardAction = curMember.isolated
          ? 'Reply via `swarm_post` if action is needed, then end your turn.'
          : `Read full context with \`swarm_read({ since: ${lastRead} })\`, reply via \`swarm_post\` if action is needed, then end your turn.`

        try {
          await this.ctx.subagents.sendMessage(
            agent,
            curMember.sessionId,
            [{
              type: 'text',
              text: `[Swarm Park Guard] You ended your turn with unread board message(s) mentioning you: ${seqList}.\n\n`
                + `${preview}\n\n`
                + parkGuardAction,
            }],
            { signal: new AbortController().signal },
          )
        } catch {
          // Best-effort compensation nudge.
        }
        return true
      }

      // Worker Continuation Guard: catch premature stops (status-only `swarm_post`, 1-sentence
      // ack/plan in plain text, or empty output with no `[done]` and no `@mention` handoff).
      const isPrematureStop = member.doneSeq === undefined && (
        (didPostExplicitly && !didPostActionable)
        || (!didPostExplicitly && !textIsActionable)
      )

      if (isPrematureStop) {
        if (await sendParkGuardNudge()) {
          return
        }
        const prevNudges = this.workerPrematureStops.get(info.id) ?? 0
        if (prevNudges < this.maxWorkerNudges) {
          this.workerPrematureStops.set(info.id, prevNudges + 1)
          const reasonDetail = didPostExplicitly
            ? 'You posted a status update without `[done]` or any `@mention` handoff and ended your turn.'
            : text
              ? 'You replied in plain text without completing your task or calling `swarm_post` with `[done]` or a `@mention` handoff.'
              : 'You ended your turn without calling `swarm_post` or producing any output.'
          try {
            await this.ctx.subagents.sendMessage(
              agent,
              member.sessionId,
              [{
                type: 'text',
                text: `[Swarm Worker Guard] ${reasonDetail} `
                  + `Do NOT chat on the board or stop after acknowledging/planning — execute your tools now to finish your assigned work, verify it, `
                  + `and call \`swarm_post({ message: "@${ownerName} [done] <summary>" })\` (or \`@${ownerName} <blocker>\` if genuinely blocked) before ending your turn.`,
              }],
              { signal: new AbortController().signal },
            )
            return
          } catch {
            // If direct wake fails, fall through to board mirror/alert so owner is notified.
          }
        }
      }

      let didRespond = didPostExplicitly

      if (!didPostExplicitly && text) {
        this.workerPrematureStops.delete(info.id)
        const fallbackMention = textMentions.length > 0 ? textMentions : [ownerName]
        const content = textMentions.length > 0
          ? text
          : `@${fallbackMention[0]} ${text}`

        const post = this.appendBoardPost(agent, {
          author: member.name,
          authorRole: 'worker',
          content,
          mentions: fallbackMention,
          kind: 'message',
        })
        didRespond = true

        if (isDonePost(content)) {
          this.recordMemberDone(agent, member.name, post.seq)
        }

        // Wake any members currently blocked in `swarm_wait`.
        const wokenByWait = this.notifyWaiters(agent, post)

        // Route @mentions in the mirrored reply to wake the target (e.g. coordinator or parent worker).
        const isolatedNames = new Set(activeMembers.filter(m => m.isolated).map(m => m.name))
        const targets = resolveDispatchTargets(
          fallbackMention,
          member.name,
          activeMembers.map(m => m.name),
          { excludeFromAll: isolatedNames },
        )
        const workerAgent = this.ctx.agents.get(member.sessionId) ?? agent
        for (const targetName of targets) {
          if (wokenByWait.has(targetName)) continue
          const target = activeMembers.find(m => m.name === targetName)
          if (!target) continue
          const targetState = this.computeMemberState(target)
          const targetOwner = target.spawnedBy ?? COORDINATOR_NAME
          const mirrorHint = target.role === 'coordinator'
            ? `(Board head is now #${post.seq}. Judge this update: assign follow-up work via \`swarm_post\`, land/merge and \`kill\` finished workers, or post \`[done] <summary>\` (no \`@\`) and report to the user if all work is complete.)`
            : `(You were @mentioned as @${targetName} at #${post.seq}. Execute this immediately with your tools — do NOT just acknowledge and stop. Post your update via \`swarm_post\` — use \`@${targetOwner} [done] <summary>\` if finished — then end your turn.)`
          try {
            await this.ctx.subagents.sendMessage(
              workerAgent,
              target.sessionId,
              [{
                type: 'text',
                text: `[Swarm Board #${post.seq}] @${member.name} reported:\n\n${content}\n\n${mirrorHint}`,
              }],
              { signal: new AbortController().signal },
            )
            if (targetState !== 'working') {
              this.recordDirectDelivery(target.sessionId, post.seq)
            }
          } catch {
            // Best-effort delivery.
          }
        }
      } else if (isPrematureStop) {
        // Worker exhausted continuation nudges with empty output or status-only posts: alert owner so swarm cannot stall silently.
        this.workerPrematureStops.delete(info.id)
        const owner = activeMembers.find(m => m.name === ownerName)
        const alertContent = `@${owner?.name ?? COORDINATOR_NAME} Worker @${member.name} stopped repeatedly without posting \`[done]\` or a \`@mention\` handoff. Check its progress, send a follow-up via \`@${member.name}\`, or use \`resume\` / \`replace\`.`
        const post = this.appendBoardPost(agent, {
          author: 'system',
          authorRole: 'system',
          content: alertContent,
          mentions: owner ? [owner.name] : [],
          kind: 'system',
        })
        const wokenByWait = this.notifyWaiters(agent, post)
        if (owner && owner.name !== member.name && !wokenByWait.has(owner.name)) {
          const alertText = `[Swarm Alert #${post.seq}] ${alertContent}`
          const workerAgent = this.ctx.agents.get(member.sessionId)
          try {
            if (workerAgent) {
              await this.ctx.subagents.sendMessage(
                workerAgent,
                owner.sessionId,
                [{ type: 'text', text: alertText }],
                { signal: new AbortController().signal },
              )
            } else if (owner.role === 'coordinator' && typeof agent.steer === 'function') {
              agent.steer({
                id: `swarm-stall-${post.id}`,
                role: 'user',
                content: [{ type: 'text', text: alertText }],
                source: { kind: 'user' },
              })
            } else {
              await this.ctx.subagents.sendMessage(
                agent,
                owner.sessionId,
                [{ type: 'text', text: alertText }],
                { signal: new AbortController().signal },
              )
            }
          } catch {
            // Best-effort owner notification.
          }
        }
      }

      // If this worker produced a response during this turn, mark any turn-triggering direct deliveries as seen.
      const directDelivered = this.deliveredDirectSeqs.get(info.id)
      if (didRespond && directDelivered && directDelivered.size > 0) {
        let maxDelivered = 0
        for (const seq of directDelivered) {
          if (seq > maxDelivered) maxDelivered = seq
        }
        directDelivered.clear()
        if (maxDelivered > 0) {
          this.recordMemberRead(agent, member.name, maxDelivered)
        }
      }

      // Lightweight Park Guard: if the worker ended its turn with unread @mentions
      // (e.g. arrived while working), send a single compensation nudge tracked by `lastNudgedSeq`.
      await sendParkGuardNudge()
      return
    }
  }

  private handleAgentStatus(args: readonly unknown[]): void {
    const parsed = extractAgentStatusEvent(args)
    if (!parsed) return
    const agent = this.ctx.agents.get(parsed.id)
    if (!agent) return
    const root = this.rootOf(agent)
    if (agent.id !== root.id) return
    const state = this.stateOf(root.session)
    if (!state.active) return

    if (parsed.status === 'running') {
      this.coordinatorRunning.add(root.id)
      const guard = this.coordinatorGuards.get(root.id)
      if (guard?.timer !== undefined) {
        clearTimeout(guard.timer)
        guard.timer = undefined
      }
      return
    }

    // Coordinator finished a turn: mark any turn-triggering direct board deliveries as read
    // so already-delivered `@coordinator` updates do not falsely trigger stall warnings/nudges.
    if (this.coordinatorRunning.delete(root.id)) {
      const directDelivered = this.deliveredDirectSeqs.get(root.id)
      if (directDelivered && directDelivered.size > 0) {
        let maxDelivered = 0
        for (const seq of directDelivered) {
          if (seq > maxDelivered) maxDelivered = seq
        }
        directDelivered.clear()
        if (maxDelivered > 0) {
          this.recordMemberRead(root, COORDINATOR_NAME, maxDelivered)
        }
      }
    }

    const guard = this.coordinatorGuards.get(root.id)
    if (!guard || !guard.goalActive) return

    this.scheduleCoordinatorGuard(root, guard)
  }

  private scheduleCoordinatorGuard(root: DshAgent, guard: CoordinatorGuardState): void {
    if (guard.timer !== undefined) {
      clearTimeout(guard.timer)
      guard.timer = undefined
    }
    const delayMs = Math.max(0, this.coordinatorGuardDelayMs)
    guard.timer = setTimeout(() => {
      guard.timer = undefined
      this.evaluateCoordinatorGuard(root.id)
    }, delayMs)
  }

  private evaluateCoordinatorGuard(rootId: string): void {
    const root = this.ctx.agents.get(rootId)
    if (!root || root.status === 'running' || typeof root.steer !== 'function') return

    const guard = this.coordinatorGuards.get(rootId)
    if (!guard || !guard.goalActive) return

    const state = this.stateOf(root.session)
    if (!state.active) {
      this.clearCoordinatorGuard(rootId)
      return
    }

    const lastNonSystem = [...state.posts].reverse().find(p => p.kind === 'message' || p.kind === 'brief')
    if (
      lastNonSystem
      && lastNonSystem.seq > guard.goalStartSeq
      && lastNonSystem.author === COORDINATOR_NAME
      && lastNonSystem.kind === 'message'
      && isCoordinatorDonePost(lastNonSystem.content)
    ) {
      this.clearCoordinatorGuard(rootId)
      return
    }

    // If coordinator is currently blocked in `swarm_wait`, do not nudge.
    const rootWaiters = this.waiters.get(rootId)
    if (rootWaiters && [...rootWaiters].some(w => w.memberName === COORDINATOR_NAME)) {
      return
    }

    const liveMembers = state.members.filter(m => !m.killed)
    const liveWorkers = liveMembers.filter(m => m.role === 'worker')
    const workingWorkers = liveWorkers.filter(m => this.computeMemberState(m) === 'working')
    if (workingWorkers.length > 0) return

    // If 0 live workers remain and we are NOT awaiting the initial kickoff spawn (i.e. workers
    // were already spawned and subsequently all killed), treat the swarm round as finished and
    // disarm cleanly instead of nudging the coordinator into a post-swarm respawn loop.
    if (liveWorkers.length === 0 && !guard.awaitingInitialSpawn) {
      this.clearCoordinatorGuard(rootId)
      return
    }

    if (guard.nudgesSent >= this.maxCoordinatorNudges) {
      this.clearCoordinatorGuard(rootId)
      return
    }
    guard.nudgesSent += 1

    const failedWorkers = liveWorkers.filter(m => m.phase === 'failed')
    const coordRecord = liveMembers.find(m => m.name === COORDINATOR_NAME)
    const coordLastRead = coordRecord?.lastReadSeq ?? 0
    const activeNames = liveMembers.map(m => m.name)
    const unreadCoordMentions = state.posts.filter(p =>
      p.seq > coordLastRead
      && p.author !== COORDINATOR_NAME
      && (p.kind === 'message' || p.kind === 'brief')
      && resolveDispatchTargets(p.mentions, p.author, activeNames).includes(COORDINATOR_NAME),
    )

    let nudgeText: string
    if (liveWorkers.length === 0) {
      nudgeText = [
        '[Swarm Continuation Guard] You ended your turn with 0 live workers and no `[done]` post on the board. Because no worker is running, nothing will wake you up and the swarm is stalled.',
        'Do NOT just describe a plan — take action right now:',
        '- Call `swarm({ action: "add", name, brief, workspace: "share"|"inherit" })` to spawn worker(s) in this turn; OR',
        '- If the user\'s goal is already complete, post `[done] <summary>` (no `@`) via `swarm_post` and give your final summary.',
        '(Only stop without acting if you are genuinely blocked waiting for an explicit user answer.)',
      ].join('\n')
    } else if (failedWorkers.length > 0) {
      const failedNames = failedWorkers.map(m => `@${m.name}`).join(', ')
      nudgeText = `[Swarm Continuation Guard] You ended your turn with 0 working workers while ${failedNames} failed. Recover via \`swarm({ action: "resume" | "replace" | "kill", name })\` now so the swarm does not stall.`
    } else if (unreadCoordMentions.length > 0) {
      const seqList = unreadCoordMentions.map(p => `#${p.seq} (@${p.author})`).join(', ')
      nudgeText = `[Swarm Continuation Guard] You ended your turn with 0 working workers and unread mention(s) for \`@coordinator\` (${seqList}). Call \`swarm_read({ since: ${coordLastRead} })\`, process the updates, and dispatch next steps or post \`[done] <summary>\`.`
    } else if (liveWorkers.every(m => m.doneSeq !== undefined)) {
      nudgeText = [
        '[Swarm Continuation Guard] All live workers have reported `[done]` and none are currently running, but no coordinator `[done]` post is on the board.',
        '- If the user\'s goal is complete: merge/verify any isolated branches, `kill` finished workers if no longer needed, and post `[done] <summary>` (no `@`) via `swarm_post`.',
        '- If follow-up work is still needed: wake a worker via `swarm_post` with `@<name>` or spawn new worker(s) with `swarm({ action: "add", ... })`.',
        '(Only stop without acting if you are genuinely blocked waiting for an explicit user answer.)',
      ].join('\n')
    } else {
      nudgeText = [
        '[Swarm Continuation Guard] You ended your turn with 0 working workers and no `[done]` post on the board. Nothing will wake you up automatically.',
        '- If work remains: wake an idle worker via `swarm_post` with `@<name>`, or spawn new worker(s) with `swarm({ action: "add", ... })`.',
        '- If all work is done: merge/verify any isolated branches, `kill` finished workers if appropriate, and post `[done] <summary>` (no `@`) via `swarm_post`.',
        '(Only stop without acting if you are genuinely blocked waiting for an explicit user answer.)',
      ].join('\n')
    }

    root.steer({
      id: `swarm-coord-guard-${Date.now()}-${randomBytes(3).toString('hex')}`,
      role: 'user',
      content: [{ type: 'text', text: nudgeText }],
      source: { kind: 'user' },
    })
  }

  private resetCoordinatorNudgeBudget(rootId: string): void {
    const guard = this.coordinatorGuards.get(rootId)
    if (!guard) return
    guard.nudgesSent = 0
  }

  private clearCoordinatorGuard(rootId: string): void {
    const guard = this.coordinatorGuards.get(rootId)
    if (!guard) return
    if (guard.timer !== undefined) {
      clearTimeout(guard.timer)
      guard.timer = undefined
    }
    this.coordinatorGuards.delete(rootId)
  }

  private clearAllCoordinatorGuards(): void {
    for (const guard of this.coordinatorGuards.values()) {
      if (guard.timer !== undefined) {
        clearTimeout(guard.timer)
        guard.timer = undefined
      }
    }
    this.coordinatorGuards.clear()
  }
}
