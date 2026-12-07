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
import {
  COORDINATOR_NAME,
  expandRosterNames,
  extractMentions,
  resolveDispatchTargets,
  resolveGroupTargets,
} from '../shared/names.ts'
import type {
  DshAgent,
  DshContentBlock,
  DshHostContext,
  DshSession,
  DshSubagentActivation,
  DshSubagentRunEndInfo,
  SwarmBoardPost,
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
import { patchMember, upsertMember, withPost } from './state.ts'
import { SwarmStore } from './store.ts'
import {
  cleanupOrphanWorkspaces,
  cleanupWorkerWorkspace,
  provisionWorkerWorkspace,
  type OrphanWorkspaceCleanupResult,
} from './workspace.ts'

export interface SwarmAddParams {
  readonly name: string
  readonly brief: string
  readonly model?: string
  readonly workspace?: SwarmWorkspaceMode
  readonly fork?: string
  readonly n?: number
  readonly tasks?: readonly string[]
  /** Optional explicit DSH subagent backend provider (e.g. `spawn`, `fork`, `codex`, `claude-code`). */
  readonly provider?: string
}

export interface SwarmModelSwitchParams {
  readonly name?: string
  readonly model: string
  readonly reason?: string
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
  readonly signal: AbortSignal
}

export interface SwarmWaitResult {
  readonly woken: boolean
  readonly immediate: boolean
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

export class SwarmService {
  readonly maxLiveWorkers: number
  readonly enableWorkspaces: boolean
  readonly defaultSpawnProvider: string
  readonly defaultForkProvider: string
  readonly maxBoardPosts: number
  readonly rateLimitPerMinute: number

  /** Durable board/roster state (storage domain, memory fallback). */
  private readonly store: SwarmStore
  /** Live child activations keyed by child sessionId (used for clean teardown on kill). */
  private readonly activations = new Map<string, DshSubagentActivation>()
  /** Tracks worker sessionIds that explicitly posted during their current turn to avoid duplicate auto-mirrors. */
  private readonly postedInCurrentTurn = new Set<string>()
  /** Tracks board seqs directly delivered to idle members via `sendMessage` for park-guard accounting. */
  private readonly deliveredDirectSeqs = new Map<string, Set<number>>()
  /** Active `swarm_wait` waiters keyed by root sessionId. */
  private readonly waiters = new Map<string, Set<BoardWaiter>>()
  /** Sliding-window timestamps per `${rootId}:${author}` for per-member board rate limiting. */
  private readonly postRateWindows = new Map<string, number[]>()
  /** Optional workspace base directory override (used in tests). */
  workspaceRootDir?: string

  constructor(
    private readonly ctx: DshHostContext,
    config: SwarmPluginConfig = {},
  ) {
    this.maxLiveWorkers = Math.max(1, config.maxLiveWorkers ?? 10)
    this.enableWorkspaces = config.enableWorkspaces !== false
    this.defaultSpawnProvider = config.defaultSpawnProvider ?? 'spawn'
    this.defaultForkProvider = config.defaultForkProvider ?? 'fork'
    this.maxBoardPosts = Math.max(20, config.maxBoardPosts ?? 300)
    this.rateLimitPerMinute = Math.max(0, config.rateLimitPerMinute ?? 30)
    this.store = new SwarmStore(this.maxLiveWorkers)
  }

  async init(): Promise<void> {
    await this.store.open(this.ctx)
    this.ctx.effect(() => () => {
      this.rejectAllWaiters('Swarm plugin unloaded.')
      return this.store.close()
    }, 'dsh-plugin-swarm: store & waiters')

    // When a swarm worker finishes a turn without calling `swarm_post`, automatically
    // mirror its final assistant text to the shared board and route any @mentions.
    this.ctx.on('subagent/end', (info: DshSubagentRunEndInfo) => {
      void this.handleSubagentEnd(info).catch(() => undefined)
    })

    // Clear the per-turn posted marker whenever a child starts a new activation.
    this.ctx.on('subagent/start', (info: { readonly id: string }) => {
      this.postedInCurrentTurn.delete(info.id)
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

  /** Check whether a swarm is active on the caller's root session. */
  isActive(caller: DshAgent): boolean {
    const root = this.rootOf(caller)
    return this.stateOf(root.session).active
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
    const head = state.posts.length > 0 ? state.posts[state.posts.length - 1]!.seq : 0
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
    const mentionsOnly = params.mentionsOnly !== false
    const since = Math.max(0, Math.floor(params.since))
    const state = this.stateOf(root.session)
    const selfRecord = state.members.find(m => m.name === callerName)

    if (selfRecord?.killed) {
      throw new Error(`Member "@${callerName}" has been killed and cannot wait on the board.`)
    }

    const activeNames = state.members.filter(m => !m.killed).map(m => m.name)
    const head = state.posts.length > 0 ? state.posts[state.posts.length - 1]!.seq : 0
    const postsAfter = state.posts.filter(p => p.seq > since)

    // `wait_check`: if a matching post already arrived after `since`, wake immediately to prevent lost wakeup.
    const alreadyMatching = postsAfter.some(p => this.postMatchesWaiter(p, callerName, mentionsOnly, activeNames))
    if (alreadyMatching) {
      this.recordMemberRead(root, callerName, head)
      this.recordMemberWait(root, callerName, 'working', since)
      return {
        woken: true,
        immediate: true,
        head,
        since,
        posts: postsAfter,
      }
    }

    params.signal.throwIfAborted()

    const wakeMode: SwarmWakeMode = mentionsOnly ? 'mentions' : 'anything'
    this.recordMemberWait(root, callerName, wakeMode, since)

    return new Promise<SwarmWaitResult>((resolve, reject) => {
      let bucket = this.waiters.get(root.id)
      if (!bucket) {
        bucket = new Set()
        this.waiters.set(root.id, bucket)
      }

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
          params.signal.removeEventListener('abort', onAbort)
          bucket?.delete(waiter)
          if (bucket && bucket.size === 0) {
            this.waiters.delete(root.id)
          }
        },
      }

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
            lastReadSeq: state.posts.length > 0 ? state.posts[state.posts.length - 1]!.seq : 0,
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
    return this.activate(root, trimmed)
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
            results.push({
              provider: provider.id,
              providerName: provider.name,
              id: model.id,
              name: model.name,
              ...(model.description ? { description: model.description } : {}),
              display: key,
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
      throw new Error(
        `Swarm worker limit reached (${liveWorkers.length}/${state.maxLiveWorkers} live). `
        + `Cannot add ${workerNames.length} worker(s); kill finished workers first.`,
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

    const workspaceMode: SwarmWorkspaceMode = params.workspace ?? 'inherit'
    if (workspaceMode !== 'inherit' && !this.enableWorkspaces) {
      throw new Error(`Workspace mode "${workspaceMode}" is disabled by plugin configuration.`)
    }

    // Resolve model selection (default: inherit caller's current model).
    const resolvedModel = params.model
      ? await this.resolveModelSpec(caller, params.model)
      : this.modelRefOf(caller)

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
      const post = this.appendBoardPost(root, {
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
        recentPosts: this.stateOf(root.session).posts.slice(-12),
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
          ...(resolvedModel ? {
            agentOptions: {
              provider: resolvedModel.provider,
              model: resolvedModel.model,
              ...(resolvedModel.reasoningEffort ? { reasoningEffort: resolvedModel.reasoningEffort } : {}),
            },
          } : {}),
          maxDepth: 4,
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

      this.activations.set(activation.childId, activation)
      this.watchActivation(activation)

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
        killed: false,
        createdAt: Date.now(),
        lastReadSeq: post.seq,
        lastNudgedSeq: 0,
        wakeMode: 'working',
      }
      this.updateState(root, current => ({ ...current, active: true, members: upsertMember(current.members, record) }))
      spawnedRecords.push(record)
    }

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
    const post = this.appendBoardPost(root, {
      author: authorName,
      authorRole,
      content: trimmed,
      mentions,
      kind: options.kind ?? 'message',
    })

    // Wake any members currently blocked in `swarm_wait`.
    const wokenByWait = this.notifyWaiters(root, post)

    const dispatchTargets = resolveDispatchTargets(mentions, authorName, activeNames)
    const delivered: string[] = [...wokenByWait]
    const deliveredSet = new Set<string>(wokenByWait)
    const senderAgent = isUser ? root : caller

    for (const targetName of dispatchTargets) {
      if (deliveredSet.has(targetName)) continue
      const target = activeMembers.find(m => m.name === targetName)
      if (!target) continue

      const targetState = this.computeMemberState(target)
      const notificationText =
        `[Swarm Board #${post.seq}] @${authorName} posted:\n\n`
        + `${trimmed}\n\n`
        + `(You were @mentioned as @${targetName}. Respond on the shared board using \`swarm_post\` and @mention whoever should act next.)`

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
          if (targetState !== 'working') {
            this.recordDirectDelivery(target.sessionId, post.seq)
          }
        }
      } catch (err) {
        // Record delivery warning without losing the board post.
        this.appendBoardPost(root, {
          author: 'system',
          authorRole: 'system',
          content: `Could not wake @${targetName}: ${err instanceof Error ? err.message : String(err)}`,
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

    const nextModel = await this.resolveModelSpec(caller, params.model)
    const targetAgent = this.ctx.agents.get(target.sessionId)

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
      throw new Error(
        `Worker "${targetName}" is stopped and this DSH runtime does not expose cold subagent model selection. `
        + `Wake @${targetName} first or upgrade DSH to >=0.2.3.`,
      )
    }

    this.updateState(root, current => ({
      ...current,
      members: patchMember(current.members, targetName, member => ({ ...member, model: nextModel })),
    }))
    const modelLabel = `${nextModel.provider}/${nextModel.model}`
    const reasonSuffix = params.reason ? ` (${params.reason})` : ''
    this.appendBoardPost(root, {
      author: 'system',
      authorRole: 'system',
      content: `Switched @${targetName} to model \`${modelLabel}\`${reasonSuffix}.`,
      mentions: [targetName],
      kind: 'model-switch',
    })

    // Notify the worker about the model switch so it can resume any unfinished work.
    if (target.role === 'worker' && targetName !== callerName) {
      try {
        await this.ctx.subagents.sendMessage(
          isUser ? root : caller,
          target.sessionId,
          [{
            type: 'text',
            text: `[Swarm System] Your model has been switched to ${modelLabel}${reasonSuffix}. `
              + 'Your conversation history is intact; resume any unfinished work and report on the board via `swarm_post`.',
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
   * Permanently kill a worker (or a numbered shard group `<name>-1..k`) and delete its
   * provisioned `share`/`branch` workspace. Killing a worker does NOT kill helpers it added.
   */
  async killWorker(
    caller: DshAgent,
    name: string,
    isUser = false,
  ): Promise<{
    readonly killed: string
    readonly killedNames: readonly string[]
    readonly cleanedWorkspace: boolean
    readonly view: SwarmView
  }> {
    const root = this.rootOf(caller)
    const state = this.stateOf(root.session)
    const targetName = name.trim()

    if (targetName === COORDINATOR_NAME) {
      throw new Error('Cannot kill the coordinator.')
    }

    const exact = state.members.find(m => m.name === targetName)
    let targets: SwarmMemberRecord[]
    if (exact) {
      if (exact.killed) {
        return { killed: targetName, killedNames: [], cleanedWorkspace: false, view: await this.getView(root) }
      }
      targets = [exact]
    } else {
      const liveNames = state.members.filter(m => !m.killed && m.role === 'worker').map(m => m.name)
      const groupNames = resolveGroupTargets(targetName, liveNames)
      if (groupNames.length === 0) {
        throw new Error(`No swarm worker named "${targetName}".`)
      }
      targets = groupNames
        .map(n => state.members.find(m => m.name === n && !m.killed))
        .filter((m): m is SwarmMemberRecord => m !== undefined)
    }

    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller)
    for (const target of targets) {
      if (!isUser && callerName !== COORDINATOR_NAME && target.spawnedBy !== callerName) {
        throw new Error(`Permission denied: @${callerName} may only kill helpers it added (cannot kill @${target.name}).`)
      }
    }

    const authority = isUser
      ? ({ kind: 'user' } as const)
      : ({ kind: 'ancestor', agent: callerName === COORDINATOR_NAME ? root : caller } as const)

    const killedNames: string[] = []
    let hadIsolatedWorkspace = false
    let allWorkspacesCleaned = true

    for (const target of targets) {
      // 1. Cancel any active `swarm_wait` waiters for this worker.
      this.rejectWaitersForMember(root.id, target.name, `Worker @${target.name} was killed while waiting.`)

      // 2. Interrupt and dispose live subagent activation.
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

      // 3. Clean up isolated workspace (`share` worktree or `branch` clone); never touch `inherit`.
      let cleanedThis = false
      if (target.workspaceMode !== 'inherit') {
        hadIsolatedWorkspace = true
        cleanedThis = await cleanupWorkerWorkspace({
          mode: target.workspaceMode,
          workspacePath: target.workspacePath,
          baseCwd: this.cwdOf(root),
        })
        if (!cleanedThis) allWorkspacesCleaned = false
      }

      // 4. Persist permanent killed tombstone & announce on board.
      this.updateState(root, current => ({
        ...current,
        members: patchMember(current.members, target.name, member => ({
          ...member,
          killed: true,
          killedAt: Date.now(),
          wakeMode: 'working',
        })),
      }))
      this.appendBoardPost(root, {
        author: 'system',
        authorRole: 'system',
        content: `Worker @${target.name} was permanently killed by @${isUser ? 'user' : callerName}`
          + (target.workspaceMode !== 'inherit'
            ? (cleanedThis ? ' (isolated workspace removed).' : ' (warning: isolated workspace could not be fully removed).')
            : '.'),
        mentions: [],
        kind: 'kill',
      })
      killedNames.push(target.name)
    }


    const cleanedWorkspace = hadIsolatedWorkspace && allWorkspacesCleaned
    return {
      killed: killedNames.join(', '),
      killedNames,
      cleanedWorkspace,
      view: await this.getView(root),
    }
  }

  /** Sweep orphaned worktrees/clones for this session that no longer belong to any live worker. */
  async cleanupOrphanWorkspaces(root: DshAgent): Promise<OrphanWorkspaceCleanupResult> {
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
      ...(this.workspaceRootDir ? { workspaceRootDir: this.workspaceRootDir } : {}),
    })
  }

  /** Softly interrupt a working member's current turn without killing it. */
  async interruptWorker(root: DshAgent, name: string): Promise<SwarmView> {
    const state = this.stateOf(root.session)
    const target = state.members.find(m => m.name === name && !m.killed)
    if (!target) throw new Error(`No active member named "${name}".`)
    if (target.role === 'coordinator') {
      root.cancel?.('user', { keepInbox: true })
    } else {
      this.ctx.subagents.interrupt(target.sessionId, { kind: 'user' })
    }
    return this.getView(root)
  }

  /** Build the dynamic Swarm system-prompt section for coordinator or worker agents. */
  buildPromptSection(agent: DshAgent | undefined): string {
    if (!agent) return ''
    const root = this.rootOf(agent)
    const state = this.stateOf(root.session)

    if (!state.active) {
      // Only advertise the swarm tool lightly to the root agent when inactive.
      if (agent.id !== root.id) return ''
      return [
        'Swarm orchestration (`swarm`, `swarm_post`, `swarm_read`, `swarm_wait`) is installed.',
        'ONLY call `swarm` when the user explicitly invokes `/swarm` or asks you to spin up a multi-agent swarm. Never start or inspect a swarm on your own.',
      ].join('\n')
    }

    const selfName = this.rosterNameOf(agent)
    const selfRecord = state.members.find(m => m.name === selfName)
    const activeMembers = state.members.filter(m => !m.killed)
    const head = state.posts.length > 0 ? state.posts[state.posts.length - 1]!.seq : 0
    const selfReadSeq = selfRecord?.lastReadSeq ?? 0
    const selfUnread = state.posts.filter(p => p.seq > selfReadSeq).length

    const rosterLines = activeMembers.map(m => {
      const liveState = this.computeMemberState(m)
      const modelStr = m.model ? `${m.model.provider}/${m.model.model}` : 'default'
      const wsInfo = m.workspaceMode === 'inherit' ? 'inherit' : `${m.workspaceMode}:${m.gitBranch ?? m.workspacePath}`
      const unreadCount = state.posts.filter(p => p.seq > (m.lastReadSeq ?? 0)).length
      const parkHint = m.waitSince !== undefined && m.wakeMode && m.wakeMode !== 'working'
        ? `, parked=${m.wakeMode}@#${m.waitSince}`
        : ''
      return `- @${m.name} (${m.role}, ${liveState}, model=${modelStr}, workspace=${wsInfo}, unread=${unreadCount}${parkHint})`
    })

    const recentBoard = state.posts.slice(-8).map(p => `[#${p.seq}] @${p.author}: ${p.content.slice(0, 280)}`)

    const isCoordinator = selfName === COORDINATOR_NAME
    const rolePlaybook = isCoordinator
      ? [
          '### Coordinator Playbook',
          '- **Do not do the technical work**: coding, investigations, builds/tests, and review fixes go to workers. Read what comes back, judge it, and decide next steps. Keep your own turns short so you stay free to respond to the user (quick read-only lookups to answer the user are fine).',
          '- **Shape the swarm**: split into non-colliding pieces (never two authors in the same file), stay lean, name workers for their job (`parser`, `verifier`, `docs` — never `agent-1`), and aim for ~1 verifier (`workspace: "inherit"`, reports bugs to the author without editing) per 2–4 authors (`workspace: "share"`).',
          '- **Briefs are public and complete**: a fresh worker has not seen this conversation unless `fork` is used. State what it owns, what it must not touch, and what done looks like; instruct workers to begin their final completion post with `[done]` after the `@mention` (e.g. `@coordinator [done] <summary>`).',
          '- **Workspaces & landing**: `workspace: "share"` creates a git worktree starting from `HEAD` (uncommitted changes in the parent working tree are not copied); `"branch"` creates an isolated clone. Have authors commit their changes and always land/merge before `kill` (push to a remote only if the user asks).',
          '- **Model & lifecycle discipline**: leave `model` unset on `add` to use your own model unless the user asks for another. Use `swarm({ action: "model", name, model, reason })` to switch a waiting worker rather than `kill` + `add`; never use `kill` as a pause (`waiting` costs nothing). Killing a worker does NOT kill helpers it added; live worker cap is ' + state.maxLiveWorkers + ' and killed names cannot be reused.',
          '- **Loop & wrap-up**: check `swarm({ action: "status" })`, hand work to `waiting` workers by `@name`, block with `swarm_wait({ since })`, then `swarm_read({ since })` and judge. If every worker is `waiting` and the goal is not done, the swarm is waiting on you. Before reporting the finished job to the user, post one line `[done] <summary>` (with no `@`) on the board.',
        ]
      : [
          '### Worker Playbook',
          '- **Stay in your lane**: own only what your brief assigned and do not touch files owned by other workers. If you are a verifier, report findings directly to the author by `@name` instead of editing their files.',
          '- **Peer-to-peer handoffs & `[done]`**: `@<name>` is a wakeup doorbell, never a CC. On peer handoffs (`author <-> verifier`), `@mention` only the peer(s) who act next; tag `@' + (selfRecord?.spawnedBy ?? COORDINATOR_NAME) + '` when your final deliverable is ready, on a blocker/decision, or when no next peer exists. Begin your final completion post with `[done]` after the `@mention` (e.g. `@' + (selfRecord?.spawnedBy ?? COORDINATOR_NAME) + ' [done] <summary>`).',
          '- **Workspace & helpers**: if you are in a `share`/`branch` workspace, commit your changes there before reporting done (push to a remote only if asked). You may spawn helpers with `swarm({ action: "add", ... })` and manage (`model`/`kill`) only helpers you added; leave other members to `@coordinator`.',
        ]

    const lines = [
      `## Active Swarm: "${state.title}"`,
      `Your roster name is \`@${selfName}\` (role: ${isCoordinator ? 'coordinator' : 'worker'}).`,
      `Board head: #${head} (your last_read_seq: #${selfReadSeq}, unread: ${selfUnread}).`,
      ...(selfRecord?.spawnedBy ? [`You were spawned by \`@${selfRecord.spawnedBy}\`. Report back to \`@${selfRecord.spawnedBy}\` on the board when done.`] : []),
      ...(selfRecord?.workspaceMode && selfRecord.workspaceMode !== 'inherit'
        ? [`Your isolated workspace (${selfRecord.workspaceMode}) is at \`${selfRecord.workspacePath}\` on branch \`${selfRecord.gitBranch ?? 'HEAD'}\`.`]
        : []),
      '',
      '### Swarm Roster',
      ...rosterLines,
      '',
      ...rolePlaybook,
      '',
      '### Shared Message Board Rules',
      '- Use `swarm_post` to post progress, questions, or results to the public shared board.',
      '- `@<name>` is a wakeup doorbell (never a CC). Supports exact names, shard group prefixes (`@coder` wakes `coder-1..k`), and `@all` (only for genuine swarm-wide rules/decisions, not routine status).',
      '- Refer to earlier board posts by `#seq` (e.g. `#4`) — never copy-paste or summarize another member\'s report into a new post.',
      '- Use `swarm_read({ since, limit, seqs })` to read full append-only board history from any `#seq` (`since: 0` reads from the beginning).',
      '- Use `swarm_wait({ since, mentions_only })` to block for the next relevant post instead of polling `swarm({ action: "status" })` in a loop (pass the highest `#seq` you have actually seen, not the board head).',
      '- Use `swarm` with `action: "status" | "models" | "add" | "model" | "kill" | "title"` for lifecycle management (`kill` also accepts a group prefix like `coder`).',
    ]

    if (recentBoard.length > 0) {
      lines.push('', '### Recent Board Activity', ...recentBoard)
    }

    return lines.join('\n')
  }

  // ---- Internal helpers ----

  private async buildFullView(root: DshAgent, includeModels: boolean): Promise<SwarmView> {
    const state = this.stateOf(root.session)
    const head = state.posts.length > 0 ? state.posts[state.posts.length - 1]!.seq : 0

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
      const currentModel = live?.model?.current() ?? member.model ?? this.modelRefOf(live)
      const modelLabel = currentModel ? `${currentModel.provider}/${currentModel.model}` : 'default'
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
        createdAt: member.createdAt,
        ...(member.killedAt !== undefined ? { killedAt: member.killedAt } : {}),
        ...(member.lastReadSeq !== undefined ? { lastReadSeq: member.lastReadSeq } : {}),
        ...(member.lastNudgedSeq !== undefined ? { lastNudgedSeq: member.lastNudgedSeq } : {}),
        ...(member.waitSince !== undefined ? { waitSince: member.waitSince } : {}),
        ...(member.wakeMode ? { wakeMode: member.wakeMode } : {}),
        state: this.computeMemberState(member),
        modelLabel,
        unread,
        postCount: stats?.count ?? 0,
        ...(stats ? { lastPostSeq: stats.lastSeq } : {}),
      }
    })

    const liveWorkers = state.members.filter(m => m.role === 'worker' && !m.killed).length
    const stallWarning = this.computeStallWarning(state, members)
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
      .map(m => `${m.name}:${m.state}:${m.modelLabel}:${m.lastReadSeq ?? 0}:${m.waitSince ?? ''}:${m.wakeMode ?? ''}`)
      .join('|')
    const raw = `${state.active ? 1 : 0}|${state.title}|${state.maxLiveWorkers}|${head}|${state.posts.length}|${stallWarning ?? ''}|${memberSig}`
    return createHash('sha256').update(raw).digest('hex').slice(0, 32)
  }

  /** Lightweight stall detector (cheap monitor equivalent without an extra LLM worker). */
  private computeStallWarning(
    state: SwarmStateSnapshot,
    members: readonly SwarmMemberView[],
  ): string | undefined {
    if (!state.active || state.posts.length === 0) return undefined
    const liveMembers = members.filter(m => m.state !== 'killed')
    const liveWorkers = liveMembers.filter(m => m.role === 'worker')
    if (liveWorkers.length === 0) return undefined
    if (liveMembers.some(m => m.state === 'working')) return undefined

    const lastNonSystem = [...state.posts].reverse().find(p => p.kind === 'message' || p.kind === 'brief')
    if (!lastNonSystem) return undefined
    if (lastNonSystem.author === COORDINATOR_NAME && /^\s*\[done\]/i.test(lastNonSystem.content)) {
      return undefined
    }

    const activeNames = liveMembers.map(m => m.name)
    for (const member of liveMembers) {
      const lastRead = member.lastReadSeq ?? 0
      const unreadMention = [...state.posts].reverse().find(p =>
        p.seq > lastRead
        && p.author !== member.name
        && (p.kind === 'message' || p.kind === 'brief')
        && resolveDispatchTargets(p.mentions, p.author, activeNames).includes(member.name),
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
  ): boolean {
    if (post.author === memberName) return false
    if (post.kind === 'system' || post.kind === 'kill' || post.kind === 'model-switch') return false
    if (!mentionsOnly) return true
    return resolveDispatchTargets(post.mentions, post.author, activeMemberNames).includes(memberName)
  }

  private notifyWaiters(root: DshAgent, post: SwarmBoardPost): Set<string> {
    const bucket = this.waiters.get(root.id)
    const woken = new Set<string>()
    if (!bucket || bucket.size === 0) return woken

    const state = this.stateOf(root.session)
    const activeNames = state.members.filter(m => !m.killed).map(m => m.name)
    const head = state.posts.length > 0 ? state.posts[state.posts.length - 1]!.seq : post.seq

    for (const waiter of [...bucket]) {
      if (post.seq <= waiter.since) continue
      if (!this.postMatchesWaiter(post, waiter.memberName, waiter.mentionsOnly, activeNames)) continue

      waiter.cleanup()
      woken.add(waiter.memberName)
      this.recordMemberRead(root, waiter.memberName, head)
      this.recordMemberWait(root, waiter.memberName, 'working')
      const posts = state.posts.filter(p => p.seq > waiter.since)
      waiter.resolve({
        woken: true,
        immediate: false,
        head,
        since: waiter.since,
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
      throw new Error(
        `Board rate limit exceeded for @${authorName} (${this.rateLimitPerMinute} posts/min). `
        + 'Wait briefly or batch your updates into a single `swarm_post`.',
      )
    }
    recent.push(now)
    this.postRateWindows.set(key, recent)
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
    const state = this.stateOf(root.session)
    const post: SwarmBoardPost = {
      id: `post-${state.nextPostSeq}-${randomBytes(3).toString('hex')}`,
      seq: state.nextPostSeq,
      author: input.author,
      authorRole: input.authorRole,
      content: input.content,
      mentions: [...input.mentions],
      kind: input.kind,
      timestamp: Date.now(),
    }
    this.updateState(root, current => withPost(current, post))
    return post
  }

  private cwdOf(agent: DshAgent): string {
    const wd = this.ctx.get<DshHostContext['workingDirectory']>('workingDirectory')
    return wd?.get(agent.session) ?? agent.session.header.cwd ?? process.cwd()
  }

  private modelRefOf(agent: DshAgent | undefined): SwarmModelRef | undefined {
    if (!agent) return undefined
    const cur = agent.model?.current()
    if (cur?.provider && cur.model) {
      return {
        provider: cur.provider,
        model: cur.model,
        ...(cur.reasoningEffort ? { reasoningEffort: cur.reasoningEffort } : {}),
      }
    }
    if (agent.options?.provider && agent.options.model) {
      return {
        provider: agent.options.provider,
        model: agent.options.model,
        ...(agent.options.reasoningEffort ? { reasoningEffort: agent.options.reasoningEffort } : {}),
      }
    }
    return undefined
  }

  /** Resolve `provider/model`, raw model id, or display name against available models. */
  private async resolveModelSpec(caller: DshAgent, raw: string): Promise<SwarmModelRef> {
    const spec = raw.trim()
    if (!spec) throw new Error('Model specifier must not be empty.')
    const catalog = await this.listModels(caller, true)
    const lower = spec.toLowerCase()

    // 1. Exact `provider/model`
    const byDisplay = catalog.find(m => m.display.toLowerCase() === lower)
    if (byDisplay) return { provider: byDisplay.provider, model: byDisplay.id }

    // 2. Exact model id or display name
    const byId = catalog.find(m => m.id.toLowerCase() === lower || m.name.toLowerCase() === lower)
    if (byId) return { provider: byId.provider, model: byId.id }

    // 3. Explicit `provider/model` even if provider catalog didn't enumerate it
    const slash = spec.indexOf('/')
    if (slash > 0 && slash < spec.length - 1) {
      return { provider: spec.slice(0, slash), model: spec.slice(slash + 1) }
    }

    // 4. Fallback: use caller's current provider + raw model string
    const current = this.modelRefOf(caller)
    if (current) {
      return { provider: current.provider, model: spec }
    }

    throw new Error(`Unknown model "${spec}". Run \`swarm({ action: "models", all: true })\` to list available models.`)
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
    readonly recentPosts: readonly SwarmBoardPost[]
    readonly coldForkContext?: {
      readonly sourceName: string
      readonly sourceState: 'killed' | 'stopped'
      readonly sourceBrief?: string
      readonly sourcePosts: readonly SwarmBoardPost[]
    }
  }): string {
    const lines = [
      `You are worker \`@${info.workerName}\` in Swarm "${info.title}".`,
      `Spawned by: \`@${info.spawnedBy}\`.`,
      `Workspace (${info.workspaceMode}): \`${info.workspacePath}\`${info.gitBranch ? ` (branch: \`${info.gitBranch}\`)` : ''}.`,
      '',
      `### Assignment (Board #${info.boardSeq})`,
      info.assignment,
      '',
      '### Collaboration Protocol',
      `- Post updates, questions, and final deliverables to the shared board using \`swarm_post\`.`,
      `- \`@<name>\` is a wakeup doorbell, never a CC: on peer-to-peer handoffs, \`@mention\` only the peer(s) who act next; tag \`@${info.spawnedBy}\` when your final deliverable is ready, on a blocker/decision, or when no next peer exists.`,
      `- Start your final completion post with \`[done]\` right after the \`@mention\` (e.g. \`@${info.spawnedBy} [done] <summary>\`) so the board distinguishes finished tasks from interim updates.`,
      `- Reference earlier board posts by \`#seq\` (e.g. \`#${info.boardSeq}\`) rather than repeating them; use \`swarm_read({ since })\` to read missed posts and \`swarm_wait({ since })\` to wait for the next mention instead of polling.`,
      ...(info.workspaceMode !== 'inherit'
        ? [`- Commit your changes in this isolated workspace (\`${info.workspacePath}\`) before reporting done; push to a remote only if explicitly asked.`]
        : []),
      `- You can inspect teammates with \`swarm({ action: "status" })\` or spawn helpers for sub-tasks with \`swarm({ action: "add", ... })\` (you may manage only helpers you added).`,
    ]
    if (info.coldForkContext) {
      const cf = info.coldForkContext
      lines.push(
        '',
        `### Handover Context (Forked from \`@${cf.sourceName}\`, currently ${cf.sourceState})`,
        `\`@${cf.sourceName}\` is no longer loaded in memory, so its prior work is handed over from the shared board record below (use \`swarm_read({ since: 0 })\` if you need earlier posts).`,
      )
      if (cf.sourceBrief) {
        lines.push(`Previous brief: ${cf.sourceBrief.slice(0, 600)}`)
      }
      if (cf.sourcePosts.length > 0) {
        lines.push(
          ...cf.sourcePosts.map(p => `[#${p.seq}] @${p.author}: ${p.content.slice(0, 320)}`),
        )
      }
    }
    if (info.recentPosts.length > 1) {
      lines.push(
        '',
        '### Recent Shared Board Context',
        ...info.recentPosts.slice(0, -1).map(p => `[#${p.seq}] @${p.author}: ${p.content.slice(0, 300)}`),
      )
    }
    return lines.join('\n')
  }

  private watchActivation(activation: DshSubagentActivation): void {
    void activation.result.then(() => {
      // Keep activation registered until killed or disposed; nothing extra needed here.
    }, () => {
      // Swallow unhandled rejection from caller-delivered activation.
    })
  }

  /**
   * Auto-mirror a swarm worker's final assistant output onto the shared board
   * if the worker ended its turn without explicitly calling `swarm_post`,
   * then run lightweight park-guard compensation for any unread `@mentions`.
   */
  private async handleSubagentEnd(info: DshSubagentRunEndInfo): Promise<void> {
    const didPostExplicitly = this.postedInCurrentTurn.has(info.id)
    if (didPostExplicitly) {
      this.postedInCurrentTurn.delete(info.id)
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

      let didRespond = didPostExplicitly

      if (!didPostExplicitly && text) {
        const activeMembers = state.members.filter(m => !m.killed)
        const activeNames = new Set(activeMembers.map(m => m.name))
        const mentions = extractMentions(text, activeNames)
        const fallbackMention = mentions.length > 0 ? mentions : (member.spawnedBy ? [member.spawnedBy] : [COORDINATOR_NAME])
        const content = mentions.length > 0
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

        // Wake any members currently blocked in `swarm_wait`.
        const wokenByWait = this.notifyWaiters(agent, post)

        // Route @mentions in the mirrored reply to wake the target (e.g. coordinator or parent worker).
        const targets = resolveDispatchTargets(
          fallbackMention,
          member.name,
          activeMembers.map(m => m.name),
        )
        const workerAgent = this.ctx.agents.get(member.sessionId) ?? agent
        for (const targetName of targets) {
          if (wokenByWait.has(targetName)) continue
          const target = activeMembers.find(m => m.name === targetName)
          if (!target) continue
          const targetState = this.computeMemberState(target)
          try {
            await this.ctx.subagents.sendMessage(
              workerAgent,
              target.sessionId,
              [{
                type: 'text',
                text: `[Swarm Board #${post.seq}] @${member.name} reported:\n\n${content}`,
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
      // (e.g. arrived while working, failed initial wake, or ended silently without responding),
      // send a single compensation nudge tracked by `lastNudgedSeq` to prevent repeat nudges.
      const latestState = this.stateOf(agent.session)
      const latestMember = latestState.members.find(m => m.name === member.name && !m.killed)
      if (!latestMember) return

      const lastRead = latestMember.lastReadSeq ?? 0
      const lastNudged = latestMember.lastNudgedSeq ?? 0
      const activeNames = latestState.members.filter(m => !m.killed).map(m => m.name)
      const unreadMentions = latestState.posts.filter(p =>
        p.seq > lastRead
        && p.seq > lastNudged
        && p.author !== member.name
        && (p.kind === 'message' || p.kind === 'brief')
        && resolveDispatchTargets(p.mentions, p.author, activeNames).includes(member.name),
      )

      if (unreadMentions.length > 0) {
        const newestUnread = unreadMentions[unreadMentions.length - 1]!
        this.recordMemberNudged(agent, member.name, newestUnread.seq)

        const seqList = unreadMentions.map(p => `#${p.seq} (@${p.author})`).join(', ')
        const preview = unreadMentions
          .slice(-3)
          .map(p => `[#${p.seq}] @${p.author}: ${p.content.slice(0, 240)}`)
          .join('\n')

        try {
          await this.ctx.subagents.sendMessage(
            agent,
            latestMember.sessionId,
            [{
              type: 'text',
              text: `[Swarm Park Guard] You ended your turn with unread board message(s) mentioning you: ${seqList}.\n\n`
                + `${preview}\n\n`
                + `Read full context with \`swarm_read({ since: ${lastRead} })\` and reply via \`swarm_post\` if action is needed.`,
            }],
            { signal: new AbortController().signal },
          )
        } catch {
          // Best-effort compensation nudge.
        }
      }

      return
    }
  }
}
