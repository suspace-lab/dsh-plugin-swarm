/**
 * Shared Swarm domain types and structural DSH host/client interfaces.
 * Zero runtime dependency on unpublished internal @deepseek-ai/dsh-* packages.
 */

export type SwarmMemberState = 'working' | 'waiting' | 'stopped' | 'killed'

export type SwarmMemberPhase = 'starting' | 'running' | 'idle' | 'failed' | 'killed'

export type SwarmKillFilter = 'done' | 'failed' | 'stopped'

export type SwarmWakeMode = 'mentions' | 'anything' | 'working'

export type SwarmWorkspaceMode = 'inherit' | 'share' | 'branch'

export interface SwarmModelRef {
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: string
}

export interface SwarmModelOption {
  readonly provider: string
  readonly providerName: string
  readonly id: string
  readonly name: string
  readonly description?: string
  readonly display: string
  /** Advertised reasoning effort levels for this model, if declared by the provider. */
  readonly reasoningEfforts?: readonly string[]
  /** Provider-advertised default reasoning effort for this model, if any. */
  readonly defaultReasoningEffort?: string
}

export interface SwarmMemberRecord {
  /** Roster name (`coordinator` or validated worker name). */
  readonly name: string
  /** Durable DSH SessionId backing this member. */
  readonly sessionId: string
  /** Role: coordinator (root session) or worker (managed subagent). */
  readonly role: 'coordinator' | 'worker'
  /** Roster name of the member that spawned this worker (`coordinator` or a parent worker). */
  readonly spawnedBy?: string
  /** Subagent backend provider used to create this worker (e.g. `spawn`, `fork`, `codex`, `claude-code`). */
  readonly backend: string
  /** Selected LLM route (provider + model). */
  readonly model?: SwarmModelRef
  /** Workspace isolation mode. */
  readonly workspaceMode: SwarmWorkspaceMode
  /** Absolute working directory for this member. */
  readonly workspacePath: string
  /** Git branch created for `share` or `branch` workspaces, if applicable. */
  readonly gitBranch?: string
  /** Original assignment brief. */
  readonly brief?: string
  /** Fork source member name if created via `fork`. */
  readonly forkedFrom?: string
  /** Durable status: `killed` is permanent; live `working`/`waiting`/`stopped` is computed from DSH agent registry. */
  readonly killed: boolean
  readonly createdAt: number
  readonly killedAt?: number
  /** Highest board sequence number this member has read or been briefed up to. */
  readonly lastReadSeq?: number
  /** Highest board sequence number for which park-guard already nudged this member. */
  readonly lastNudgedSeq?: number
  /** Board sequence number this member is currently parked on via `swarm_wait`. */
  readonly waitSince?: number
  /** Current wake mode (`mentions`, `anything`, or `working`). */
  readonly wakeMode?: SwarmWakeMode
  /** Durable lifecycle phase distinguishing normal idle/stopped from runtime failures. */
  readonly phase?: SwarmMemberPhase
  /** Stop reason from the most recent turn or activation settlement. */
  readonly lastStopReason?: string
  /** Most recent runtime or wake error message, cleared once the member runs cleanly again. */
  readonly lastError?: string
  /** Consecutive runtime/wake failure count (reset on healthy completion or resume). */
  readonly failureCount?: number
  /** Board `#seq` of this worker's `[done]` completion post, cleared if assigned new work. */
  readonly doneSeq?: number
  /** Replacement worker name when retired via `replace`. */
  readonly replacedBy?: string
  /** True when this worker's isolated workspace ownership was transferred to a replacement worker. */
  readonly workspaceTransferred?: boolean
  /** True when this worker runs in isolated (blind / zero-context) mode with no access to prior board history or peer roster. */
  readonly isolated?: boolean
  /** True when this worker is restricted to read-only operations (host tool guard + read-only sandbox mode). */
  readonly readOnly?: boolean
  /** Board `#seq` of this worker's initial assignment brief. */
  readonly spawnSeq?: number
}

export interface SwarmMemberView extends Omit<SwarmMemberRecord, 'killed'> {
  /** Live computed lifecycle state. */
  readonly state: SwarmMemberState
  /** Human-readable model label (`provider/model` or `default`). */
  readonly modelLabel: string
  /** Active reasoning effort level, if explicitly configured on this member. */
  readonly reasoningEffort?: string
  /** Count of unread posts after `lastReadSeq`. */
  readonly unread: number
  /** Total posts authored by this member. */
  readonly postCount: number
  /** Sequence number of this member's latest post, if any. */
  readonly lastPostSeq?: number
}

export type SwarmPostKind = 'message' | 'brief' | 'system' | 'model-switch' | 'kill'

export interface SwarmBoardPost {
  readonly id: string
  readonly seq: number
  readonly author: string
  readonly authorRole: 'user' | 'coordinator' | 'worker' | 'system'
  readonly content: string
  readonly mentions: readonly string[]
  readonly kind: SwarmPostKind
  readonly timestamp: number
}

export interface SwarmStateSnapshot {
  readonly active: boolean
  readonly title: string
  readonly maxLiveWorkers: number
  readonly members: readonly SwarmMemberRecord[]
  readonly posts: readonly SwarmBoardPost[]
  readonly nextPostSeq: number
}

export interface SwarmView {
  readonly sessionId: string
  readonly active: boolean
  readonly title: string
  readonly maxLiveWorkers: number
  readonly liveWorkers: number
  /** Highest board sequence number currently on the board (0 when empty). */
  readonly head: number
  /** Total posts stored in the full append-only board history. */
  readonly totalPosts: number
  /** Stable digest for conditional/incremental polling. */
  readonly etag?: string
  /** True when `posts` contains only incremental posts appended after `since`. */
  readonly delta?: boolean
  /** The `since` sequence number used to produce a delta response. */
  readonly since?: number
  /** Offset of `posts[0]` within the full board history when windowed via `tail`. */
  readonly postsOffset?: number
  /** Lightweight stall hint when live workers are all idle with unresolved board activity. */
  readonly stallWarning?: string
  /** False when the plugin fell back to in-memory storage or encountered a persistence error. */
  readonly durable?: boolean
  /** Most recent storage persistence error, if any. */
  readonly persistenceError?: string
  readonly members: readonly SwarmMemberView[]
  readonly posts: readonly SwarmBoardPost[]
  readonly availableModels?: readonly SwarmModelOption[]
}

export interface SwarmUnchangedView {
  readonly sessionId: string
  readonly unchanged: true
  readonly etag: string
}

export type SwarmStatePayload = SwarmView | SwarmUnchangedView

export interface SwarmMessagesPage {
  readonly sessionId: string
  readonly totalPosts: number
  readonly offset: number
  readonly beforeSeq?: number
  readonly posts: readonly SwarmBoardPost[]
}

export interface SwarmPluginConfig {
  /** Maximum concurrently live (non-killed) workers per swarm. Defaults to 10. */
  readonly maxLiveWorkers?: number
  /** Whether to expose git worktree (`share`) and isolated clone (`branch`) workspace modes. Defaults to true. */
  readonly enableWorkspaces?: boolean
  /** Default subagent backend provider for fresh workers. Defaults to `spawn`. */
  readonly defaultSpawnProvider?: string
  /** Default subagent backend provider for forked workers. Defaults to `fork`. */
  readonly defaultForkProvider?: string
  /** Maximum board messages retained in the board snapshot (oldest trimmed when exceeded). Defaults to 300. */
  readonly maxBoardPosts?: number
  /** Maximum board posts per non-user member per 60 seconds (0 disables rate limiting). Defaults to 30. */
  readonly rateLimitPerMinute?: number
  /** Optional subagent nesting depth override (defaults to host/user Settings policy when omitted). */
  readonly maxDepth?: number
  /** Optional base directory for isolated worker workspaces (`share`/`branch`). Defaults to `<repo>/.agents/swarm-worktrees` inside the repository so workers stay within DSH's default `workspace-write` sandbox; relative paths resolve from the repo root. */
  readonly workspaceRootDir?: string
}

/** HTTP API request/response payloads for Desktop & WebUI client <-> host communication. */
export type SwarmHttpActionRequest =
  | { readonly sessionId: string; readonly action: 'enable'; readonly title?: string }
  | { readonly sessionId: string; readonly action: 'title'; readonly title: string }
  | { readonly sessionId: string; readonly action: 'post'; readonly content: string }
  | {
      readonly sessionId: string
      readonly action: 'add'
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
      readonly provider?: string
    }
  | {
      readonly sessionId: string
      readonly action: 'model'
      readonly name?: string
      readonly model?: string
      readonly reasoningEffort?: string
      readonly reason?: string
    }
  | {
      readonly sessionId: string
      readonly action: 'resume'
      readonly name: string
      readonly message?: string
      readonly model?: string
      readonly reasoningEffort?: string
    }
  | {
      readonly sessionId: string
      readonly action: 'replace'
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
  | {
      readonly sessionId: string
      readonly action: 'kill'
      readonly name?: string
      readonly names?: readonly string[]
      readonly filter?: SwarmKillFilter
      readonly force?: boolean
    }
  | { readonly sessionId: string; readonly action: 'interrupt'; readonly name: string }

export interface SwarmHttpErrorResponse {
  readonly ok: false
  readonly error: string
}

export interface SwarmHttpSuccessResponse<T = SwarmView> {
  readonly ok: true
  readonly data: T
}

export type SwarmHttpResponse<T = SwarmView> = SwarmHttpSuccessResponse<T> | SwarmHttpErrorResponse

/**
 * Minimal structural interfaces matching DeepSeek Harness 0.2.2-rc.x and 0.2.3-alpha.x Host APIs.
 */

export interface DshContentBlock {
  readonly type: 'text'
  readonly text: string
}

export interface DshSession {
  readonly id: string
  readonly header: {
    readonly id: string
    readonly cwd?: string
    readonly origin?: string
  }
  readEvents?(): Promise<readonly unknown[]>
}

export interface DshAgentModel {
  current(): Readonly<{ provider: string; model: string; reasoningEffort?: string }> | undefined
  select(selection: Readonly<{ provider: string; model: string; reasoningEffort?: string }>): void
}

export interface DshAgent {
  readonly id: string
  readonly status: 'idle' | 'running'
  readonly options: {
    readonly provider?: string
    readonly model?: string
    readonly reasoningEffort?: string
    readonly maxTokens?: number
  }
  readonly session: DshSession
  readonly model?: DshAgentModel
  steer?(message: unknown): void
  cancel?(cause: string, options?: { keepInbox?: boolean }): void
}

export interface DshSubagentActivationSpec {
  readonly provider: string
  readonly label: string
  readonly name?: string
  readonly cwd?: string
  readonly prompt: DshContentBlock[]
  readonly parent: DshAgent
  readonly signal: AbortSignal
  readonly delivery: 'parent' | 'caller'
  readonly agentOptions?: {
    readonly provider?: string
    readonly model?: string
    readonly reasoningEffort?: string
  }
  readonly maxDepth?: number
}

export interface DshSubagentActivation {
  readonly childId: string
  readonly name: string
  readonly messageId?: string
  readonly result: Promise<{
    readonly stopReason: string
    readonly output?: readonly DshContentBlock[]
    readonly diagnostic?: string
  }>
  dispose(): Promise<void>
}

export interface DshSubagentRunEndInfo {
  readonly runId: string
  readonly provider: string
  readonly parentSessionId: string
  readonly id: string
  readonly local: boolean
  readonly stopReason: string
  readonly diagnostic?: string
  readonly lastAssistantMessage?: readonly DshContentBlock[]
}

export interface DshSubagentRuntime {
  readonly maxActiveSubagents?: number
  startActivation(spec: DshSubagentActivationSpec): Promise<DshSubagentActivation>
  rootOf(caller: DshAgent): DshAgent
  namesOf(agent: DshAgent): { readonly self: string; readonly parent?: string }
  sendMessage(
    sender: DshAgent,
    targetId: string,
    content: DshContentBlock[],
    options: { readonly signal: AbortSignal },
  ): Promise<string>
  interrupt(targetSessionId: string, authority: { readonly kind: 'user' } | { readonly kind: 'ancestor'; readonly agent: DshAgent }): void
  selectModel?(
    childId: string,
    selection: Readonly<{ provider: string; model: string; reasoningEffort?: string }>,
    authority: { readonly kind: 'user' } | { readonly kind: 'ancestor'; readonly agent: DshAgent },
    signal: AbortSignal,
  ): Promise<{ readonly provider: string; readonly model: string; readonly reasoningEffort?: string }>
  getProvider?(name: string): { readonly name: string; readonly capabilities?: Record<string, boolean> } | undefined
}

export interface DshToolRunContext {
  readonly agent?: DshAgent
  readonly signal: AbortSignal
}

export interface DshToolDefinition {
  readonly name: string
  readonly description: string
  readonly parameters: Record<string, unknown>
  readonly output: {
    readonly schema: Record<string, unknown>
    render(args: unknown, value: unknown): DshContentBlock[]
  }
  readonly timeoutMs?: number
  isConcurrencySafe?(args: unknown): boolean
  execute(args: unknown, exec: DshToolRunContext): Promise<unknown>
}

export interface DshToolRegistrationOptions {
  readonly when?: (context: { readonly agent?: DshAgent }) => boolean | Promise<boolean>
}

export interface DshLlmModelEntry {
  readonly id: string
  readonly name: string
  readonly description?: string
  readonly reasoning?: {
    readonly efforts?: readonly string[]
    readonly defaultEffort?: string
  }
  readonly reasoningEfforts?: readonly string[] | Readonly<Record<string, unknown>> | false
  readonly defaultReasoningEffort?: string
}

export interface DshLlmRuntime {
  listProviders(): readonly { readonly id: string; readonly name: string }[]
  listModels(provider: string): Promise<readonly DshLlmModelEntry[]>
  isModelInCatalog?(provider: string, model: string): Promise<boolean>
}

export interface DshConnection {
  readonly fetch: {
    register(route: {
      readonly path: string
      readonly methods: readonly string[]
      readonly requestBody: 'buffered' | 'stream'
      readonly fetch: (request: Request) => Promise<Response>
    }): () => Promise<void> | void
  }
}

export interface DshCommandRegistration {
  readonly definitionId?: string
  readonly name: string
  readonly description: string
  readonly input?: { readonly hint?: string; readonly attachments?: boolean }
  readonly recordInput?: boolean
  readonly handler: (ctx: {
    readonly agent: DshAgent
    readonly rawInput: string
    readonly attachments: readonly DshContentBlock[]
  }) => Promise<{ readonly kind: 'success' | 'error'; readonly text: string }> | { readonly kind: 'success' | 'error'; readonly text: string }
}

export interface DshLogger {
  info?(...args: unknown[]): void
  warn?(...args: unknown[]): void
  error?(...args: unknown[]): void
}

export interface DshToolExecution {
  readonly name: string
  readonly agent?: DshAgent
  readonly arguments?: unknown
  readonly args?: unknown
  readonly definition?: {
    readonly kind?: string
  }
}

export interface DshSandboxPolicy {
  registerWritableRoot?(session: DshSession, root: string): void
  setSandboxMode?(session: DshSession, mode: 'read-only' | 'workspace-write' | 'danger-full-access'): void | Promise<void>
}

export interface DshHostContext {
  readonly agents: {
    get(id: string): DshAgent | undefined
    list(): DshAgent[]
  }
  readonly sessions: {
    flush(session: DshSession): Promise<void>
  }
  readonly subagents: DshSubagentRuntime
  readonly tools: {
    register(tool: DshToolDefinition, options?: DshToolRegistrationOptions): () => void
    guard?(guard: (execution: Readonly<DshToolExecution>) => string | undefined): () => void
  }
  readonly systemPrompt: {
    section(spec: {
      readonly name: string
      readonly order: number
      readonly interpolate?: boolean
      readonly text: (ctx: { readonly agent?: DshAgent }) => string
    }): () => void
    context?(spec: {
      readonly name: string
      readonly order: number
      readonly interpolate?: boolean
      readonly required?: boolean
      readonly text: (ctx: { readonly agent?: DshAgent }) => string
    }): () => void
    getSectionOrder?(key: string): number
    getContextOrder?(key: string): number
  }
  readonly workingDirectory?: {
    get(session: DshSession): string
  }
  readonly llm?: DshLlmRuntime
  readonly commands?: {
    register(command: DshCommandRegistration): () => void
  }
  readonly connection?: DshConnection
  readonly logger?: DshLogger
  readonly sandboxPolicy?: DshSandboxPolicy
  get<T = unknown>(name: string): T | undefined
  on(event: string, listener: (...args: any[]) => unknown, options?: { global?: boolean }): () => void
  effect(callback: () => (() => void | Promise<void>) | void, label?: string): () => void
  inject(services: readonly string[], callback: (ctx: DshHostContext) => void): () => void
  provide?(name: string, value: unknown): void
}
