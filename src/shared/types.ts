/**
 * Shared Swarm domain types and structural DSH host/client interfaces.
 * Zero runtime dependency on unpublished internal @deepseek-ai/dsh-* packages.
 */

export type SwarmMemberState = 'working' | 'waiting' | 'stopped' | 'killed'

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
}

export interface SwarmMemberView extends Omit<SwarmMemberRecord, 'killed'> {
  /** Live computed lifecycle state. */
  readonly state: SwarmMemberState
  /** Human-readable model label (`provider/model` or `default`). */
  readonly modelLabel: string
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
  readonly members: readonly SwarmMemberView[]
  readonly posts: readonly SwarmBoardPost[]
  readonly availableModels?: readonly SwarmModelOption[]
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
  /** Maximum board messages retained in the session projection. Defaults to 300. */
  readonly maxBoardPosts?: number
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
      readonly workspace?: SwarmWorkspaceMode
      readonly fork?: string
      readonly n?: number
      readonly tasks?: readonly string[]
      readonly provider?: string
    }
  | { readonly sessionId: string; readonly action: 'model'; readonly name?: string; readonly model: string; readonly reason?: string }
  | { readonly sessionId: string; readonly action: 'kill'; readonly name: string }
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

export interface DshSessionEvent {
  readonly seq: number
  readonly time?: number
  readonly type: string
  readonly data: unknown
}

export interface DshSession {
  readonly id: string
  readonly header: {
    readonly id: string
    readonly cwd?: string
    readonly origin?: string
  }
  append(type: string, data: unknown): void
  readEvents?(): Promise<readonly DshSessionEvent[]>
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

export interface DshProjectionHandle<S> {
  stateOf(session: DshSession): S
}

export interface DshSessionProjections {
  register<S, V = S>(definition: {
    readonly key: string
    readonly stateVersion: number
    readonly stateSchema: unknown
    readonly init: (header: { readonly id: string }, inheritedEventCount: number) => S
    readonly apply: (state: S, event: DshSessionEvent) => S
    readonly wire?: {
      readonly viewSchema: unknown
      readonly view: (state: S) => V
    }
  }): Promise<DshProjectionHandle<S>>
}

export interface DshToolRunContext {
  readonly agent?: DshAgent
  readonly signal: AbortSignal
}

export interface DshToolDefinition {
  readonly name: string
  readonly description: string
  readonly parameters: Record<string, unknown>
  readonly environment?: 'independent' | 'workspace'
  readonly output: {
    readonly schema: Record<string, unknown>
    render(args: unknown, value: unknown): DshContentBlock[]
  }
  execute(args: unknown, exec: DshToolRunContext): Promise<unknown>
}

export interface DshLlmRuntime {
  listProviders(): readonly { readonly id: string; readonly name: string }[]
  listModels(provider: string): Promise<readonly { readonly id: string; readonly name: string; readonly description?: string }[]>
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
  readonly handler: (ctx: {
    readonly agent: DshAgent
    readonly rawInput: string
    readonly attachments: readonly DshContentBlock[]
  }) => Promise<{ readonly kind: 'success' | 'error'; readonly text: string }> | { readonly kind: 'success' | 'error'; readonly text: string }
}

export interface DshHostContext {
  readonly agents: {
    get(id: string): DshAgent | undefined
    list(): DshAgent[]
  }
  readonly sessions: {
    flush(session: DshSession): Promise<void>
  }
  readonly sessionProjections: DshSessionProjections
  readonly subagents: DshSubagentRuntime
  readonly tools: {
    register(tool: DshToolDefinition): () => void
  }
  readonly systemPrompt: {
    section(spec: {
      readonly name: string
      readonly order: number
      readonly retirement?: string
      readonly text: (ctx: { readonly agent?: DshAgent }) => string
    }): () => void
    getSectionOrder?(key: string): number
  }
  readonly workingDirectory?: {
    get(session: DshSession): string
  }
  readonly llm?: DshLlmRuntime
  readonly commands?: {
    register(command: DshCommandRegistration): () => void
  }
  readonly connection?: DshConnection
  get<T = unknown>(name: string): T | undefined
  on(event: string, listener: (...args: any[]) => unknown, options?: { global?: boolean }): () => void
  effect(callback: () => (() => void | Promise<void>) | void, label?: string): () => void
  inject(services: readonly string[], callback: (ctx: DshHostContext) => void): () => void
  provide?(name: string, value: unknown): void
}
