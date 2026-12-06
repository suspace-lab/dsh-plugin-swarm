/**
 * Core Swarm orchestration service for DeepSeek Harness.
 *
 * Implements Antigravity-style shared message board + @mention dispatch,
 * roster lifecycle (working / waiting / stopped / killed), hierarchical
 * permissions, hot model switching, and git worktree/clone workspace isolation
 * directly on top of DSH's native `ctx.subagents` and `ctx.sessionProjections`.
 */

import { randomBytes } from 'node:crypto'
import {
  COORDINATOR_NAME,
  expandRosterNames,
  extractMentions,
  resolveDispatchTargets,
} from '../shared/names.ts'
import type {
  DshAgent,
  DshContentBlock,
  DshHostContext,
  DshProjectionHandle,
  DshSession,
  DshSubagentActivation,
  DshSubagentRunEndInfo,
  SwarmBoardPost,
  SwarmMemberRecord,
  SwarmMemberState,
  SwarmMemberView,
  SwarmModelOption,
  SwarmModelRef,
  SwarmPluginConfig,
  SwarmPostKind,
  SwarmStateSnapshot,
  SwarmView,
  SwarmWorkspaceMode,
} from '../shared/types.ts'
import {
  createSwarmProjectionDefinition,
  emptySwarmState,
  SWARM_EVENT_ACTIVATE,
  SWARM_EVENT_MEMBER_ADDED,
  SWARM_EVENT_MEMBER_KILLED,
  SWARM_EVENT_MEMBER_MODEL,
  SWARM_EVENT_POST,
  SWARM_EVENT_TITLE,
} from './projection.ts'
import { cleanupWorkerWorkspace, provisionWorkerWorkspace } from './workspace.ts'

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

export class SwarmService {
  readonly maxLiveWorkers: number
  readonly enableWorkspaces: boolean
  readonly defaultSpawnProvider: string
  readonly defaultForkProvider: string
  readonly maxBoardPosts: number

  private projection: DshProjectionHandle<SwarmStateSnapshot> | undefined
  /** Live child activations keyed by child sessionId (used for clean teardown on kill). */
  private readonly activations = new Map<string, DshSubagentActivation>()
  /** Tracks worker sessionIds that explicitly posted during their current turn to avoid duplicate auto-mirrors. */
  private readonly postedInCurrentTurn = new Set<string>()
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
  }

  async init(): Promise<void> {
    this.projection = await this.ctx.sessionProjections.register(
      createSwarmProjectionDefinition(this.maxLiveWorkers, this.maxBoardPosts),
    )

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

  /** Read durable Swarm state for a root session. */
  stateOf(rootSession: DshSession): SwarmStateSnapshot {
    if (!this.projection) return emptySwarmState(this.maxLiveWorkers)
    return this.projection.stateOf(rootSession)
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
    const state = this.stateOf(root.session)
    const members: SwarmMemberView[] = state.members.map(member => {
      const live = this.ctx.agents.get(member.sessionId)
      const currentModel = live?.model?.current() ?? member.model ?? this.modelRefOf(live)
      const modelLabel = currentModel ? `${currentModel.provider}/${currentModel.model}` : 'default'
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
        state: this.computeMemberState(member),
        modelLabel,
      }
    })

    const liveWorkers = state.members.filter(m => m.role === 'worker' && !m.killed).length
    const availableModels = includeModels ? await this.listModels(root, true) : undefined

    return {
      sessionId: root.id,
      active: state.active,
      title: state.title,
      maxLiveWorkers: state.maxLiveWorkers,
      liveWorkers,
      members,
      posts: state.posts,
      ...(availableModels ? { availableModels } : {}),
    }
  }

  /** Activate Swarm on a root session and ensure `coordinator` is on the roster. */
  async activate(root: DshAgent, title?: string): Promise<SwarmView> {
    const state = this.stateOf(root.session)
    if (!state.active || (title && title.trim() && title.trim() !== state.title)) {
      root.session.append(SWARM_EVENT_ACTIVATE, {
        ...(title && title.trim() ? { title: title.trim() } : {}),
        maxLiveWorkers: this.maxLiveWorkers,
      })
    }
    const afterActivate = this.stateOf(root.session)
    if (!afterActivate.members.some(m => m.name === COORDINATOR_NAME)) {
      const cwd = this.cwdOf(root)
      const model = this.modelRefOf(root)
      const coordRecord: SwarmMemberRecord = {
        name: COORDINATOR_NAME,
        sessionId: root.id,
        role: 'coordinator',
        backend: 'root',
        ...(model ? { model } : {}),
        workspaceMode: 'inherit',
        workspacePath: cwd,
        killed: false,
        createdAt: Date.now(),
      }
      root.session.append(SWARM_EVENT_MEMBER_ADDED, { member: coordRecord })
    }
    await this.ctx.sessions.flush(root.session)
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
    await this.activate(root, trimmed)
    root.session.append(SWARM_EVENT_TITLE, { title: trimmed })
    await this.ctx.sessions.flush(root.session)
    return this.getView(root)
  }

  /** List available models across all registered DSH LLM providers. */
  async listModels(caller: DshAgent, all = false): Promise<SwarmModelOption[]> {
    const llm = this.ctx.llm ?? this.ctx.get<DshHostContext['llm']>('llm')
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
    const liveWorkers = state.members.filter(m => m.role === 'worker' && !m.killed)
    if (liveWorkers.length + workerNames.length > state.maxLiveWorkers) {
      throw new Error(
        `Swarm worker limit reached (${liveWorkers.length}/${state.maxLiveWorkers} live). `
        + `Cannot add ${workerNames.length} worker(s); kill finished workers first.`,
      )
    }

    for (const workerName of workerNames) {
      const existing = state.members.find(m => m.name === workerName && !m.killed)
      if (existing) {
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

    // Resolve spawn parent & backend provider (supports `fork` from coordinator or another live member).
    let spawnParent: DshAgent = caller
    let backend = params.provider ?? this.defaultSpawnProvider
    let forkedFrom: string | undefined

    if (params.fork) {
      const forkTargetName = params.fork.trim()
      const forkMember = state.members.find(m => m.name === forkTargetName && !m.killed)
      if (!forkMember) {
        throw new Error(`Cannot fork from "${forkTargetName}": no active member with that name exists.`)
      }
      const forkAgent = this.ctx.agents.get(forkMember.sessionId)
      if (!forkAgent) {
        throw new Error(`Cannot fork from "${forkTargetName}": that member is currently stopped (not loaded in memory).`)
      }
      spawnParent = forkAgent
      backend = params.provider ?? this.defaultForkProvider
      forkedFrom = forkTargetName
    }

    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller)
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
      }
      root.session.append(SWARM_EVENT_MEMBER_ADDED, { member: record })
      spawnedRecords.push(record)
    }

    await this.ctx.sessions.flush(root.session)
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
    await this.ctx.sessions.flush(root.session)

    const dispatchTargets = resolveDispatchTargets(mentions, authorName, activeNames)
    const delivered: string[] = []
    const senderAgent = isUser ? root : caller

    for (const targetName of dispatchTargets) {
      const target = activeMembers.find(m => m.name === targetName)
      if (!target) continue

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
          }
        } else {
          await this.ctx.subagents.sendMessage(
            senderAgent,
            target.sessionId,
            [{ type: 'text', text: notificationText }],
            { signal },
          )
          delivered.push(targetName)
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

    await this.ctx.sessions.flush(root.session)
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

    root.session.append(SWARM_EVENT_MEMBER_MODEL, { name: targetName, model: nextModel })
    const modelLabel = `${nextModel.provider}/${nextModel.model}`
    const reasonSuffix = params.reason ? ` (${params.reason})` : ''
    this.appendBoardPost(root, {
      author: 'system',
      authorRole: 'system',
      content: `Switched @${targetName} to model \`${modelLabel}\`${reasonSuffix}.`,
      mentions: [targetName],
      kind: 'model-switch',
    })
    await this.ctx.sessions.flush(root.session)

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
   * Permanently kill a worker and delete its provisioned `share`/`branch` workspace.
   * Killing a worker does NOT kill helpers it added.
   */
  async killWorker(
    caller: DshAgent,
    name: string,
    isUser = false,
  ): Promise<{ readonly killed: string; readonly cleanedWorkspace: boolean; readonly view: SwarmView }> {
    const root = this.rootOf(caller)
    const state = this.stateOf(root.session)
    const targetName = name.trim()

    if (targetName === COORDINATOR_NAME) {
      throw new Error('Cannot kill the coordinator.')
    }

    const target = state.members.find(m => m.name === targetName)
    if (!target) {
      throw new Error(`No swarm worker named "${targetName}".`)
    }
    if (target.killed) {
      return { killed: targetName, cleanedWorkspace: false, view: await this.getView(root) }
    }

    const callerName = isUser ? COORDINATOR_NAME : this.rosterNameOf(caller)
    if (!isUser && callerName !== COORDINATOR_NAME && target.spawnedBy !== callerName) {
      throw new Error(`Permission denied: @${callerName} may only kill helpers it added.`)
    }

    // 1. Interrupt and dispose live subagent activation.
    const authority = isUser
      ? ({ kind: 'user' } as const)
      : ({ kind: 'ancestor', agent: callerName === COORDINATOR_NAME ? root : caller } as const)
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

    // 2. Clean up isolated workspace (`share` worktree or `branch` clone); never touch `inherit`.
    let cleanedWorkspace = false
    if (target.workspaceMode !== 'inherit') {
      await cleanupWorkerWorkspace({
        mode: target.workspaceMode,
        workspacePath: target.workspacePath,
        baseCwd: this.cwdOf(root),
      })
      cleanedWorkspace = true
    }

    // 3. Persist permanent killed tombstone & announce on board.
    root.session.append(SWARM_EVENT_MEMBER_KILLED, { name: targetName, killedAt: Date.now() })
    this.appendBoardPost(root, {
      author: 'system',
      authorRole: 'system',
      content: `Worker @${targetName} was permanently killed by @${isUser ? 'user' : callerName}`
        + (cleanedWorkspace ? ' (isolated workspace removed).' : '.'),
      mentions: [],
      kind: 'kill',
    })
    await this.ctx.sessions.flush(root.session)

    return { killed: targetName, cleanedWorkspace, view: await this.getView(root) }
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
        'Swarm orchestration (`swarm` and `swarm_post` tools) is installed.',
        'Only start or use a swarm when the user explicitly invokes `/swarm` or asks you to spin up a multi-agent swarm.',
      ].join('\n')
    }

    const selfName = this.rosterNameOf(agent)
    const selfRecord = state.members.find(m => m.name === selfName)
    const activeMembers = state.members.filter(m => !m.killed)
    const rosterLines = activeMembers.map(m => {
      const liveState = this.computeMemberState(m)
      const modelStr = m.model ? `${m.model.provider}/${m.model.model}` : 'default'
      const wsInfo = m.workspaceMode === 'inherit' ? 'inherit' : `${m.workspaceMode}:${m.gitBranch ?? m.workspacePath}`
      return `- @${m.name} (${m.role}, ${liveState}, model=${modelStr}, workspace=${wsInfo})`
    })

    const recentBoard = state.posts.slice(-8).map(p => `[#${p.seq}] @${p.author}: ${p.content.slice(0, 280)}`)

    const lines = [
      `## Active Swarm: "${state.title}"`,
      `Your roster name is \`@${selfName}\` (role: ${selfName === COORDINATOR_NAME ? 'coordinator' : 'worker'}).`,
      ...(selfRecord?.spawnedBy ? [`You were spawned by \`@${selfRecord.spawnedBy}\`. Report back to \`@${selfRecord.spawnedBy}\` on the board when done.`] : []),
      ...(selfRecord?.workspaceMode && selfRecord.workspaceMode !== 'inherit'
        ? [`Your isolated workspace (${selfRecord.workspaceMode}) is at \`${selfRecord.workspacePath}\` on branch \`${selfRecord.gitBranch ?? 'HEAD'}\`.`]
        : []),
      '',
      '### Swarm Roster',
      ...rosterLines,
      '',
      '### Shared Message Board Rules',
      '- Use `swarm_post` to post progress, questions, or results to the public shared board.',
      '- Include `@<name>` (e.g. `@coordinator`, `@worker-name`, or `@all`) in your post to wake/steer those members.',
      '- Use `swarm` with `action: "status" | "models" | "add" | "model" | "kill" | "title"` to manage workers.',
      '- Workers may add helpers (`action: "add"`) and manage only helpers they added; `coordinator` manages everyone.',
      '- Live worker cap is ' + state.maxLiveWorkers + ' (waiting/stopped workers still count until killed). Always land/merge work before `kill`, because `kill` permanently deletes the worker and its isolated workspace.',
    ]

    if (recentBoard.length > 0) {
      lines.push('', '### Recent Board Activity', ...recentBoard)
    }

    return lines.join('\n')
  }

  // ---- Internal helpers ----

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
    root.session.append(SWARM_EVENT_POST, { post })
    return post
  }

  private cwdOf(agent: DshAgent): string {
    const wd = this.ctx.workingDirectory ?? this.ctx.get<DshHostContext['workingDirectory']>('workingDirectory')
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
      `- Always \`@${info.spawnedBy}\` (or other relevant members) when you need someone to review, merge, or act next.`,
      `- You can inspect teammates with \`swarm({ action: "status" })\` or spawn helpers with \`swarm({ action: "add", ... })\`.`,
    ]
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
   * if the worker ended its turn without explicitly calling `swarm_post`.
   */
  private async handleSubagentEnd(info: DshSubagentRunEndInfo): Promise<void> {
    if (this.postedInCurrentTurn.has(info.id)) {
      this.postedInCurrentTurn.delete(info.id)
      return
    }
    const text = (info.lastAssistantMessage ?? [])
      .filter((b): b is DshContentBlock => b.type === 'text' && typeof b.text === 'string')
      .map(b => b.text)
      .join('\n')
      .trim()
    if (!text) return

    // Find which live root session owns this worker.
    for (const agent of this.ctx.agents.list()) {
      const state = this.stateOf(agent.session)
      if (!state.active) continue
      const member = state.members.find(m => m.sessionId === info.id && !m.killed)
      if (!member) continue

      const activeNames = new Set(state.members.filter(m => !m.killed).map(m => m.name))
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
      await this.ctx.sessions.flush(agent.session)

      // Route @mentions in the mirrored reply to wake the target (e.g. coordinator or parent worker).
      const targets = resolveDispatchTargets(
        fallbackMention,
        member.name,
        state.members.filter(m => !m.killed).map(m => m.name),
      )
      const workerAgent = this.ctx.agents.get(member.sessionId) ?? agent
      for (const targetName of targets) {
        const target = state.members.find(m => m.name === targetName && !m.killed)
        if (!target) continue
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
        } catch {
          // Best-effort delivery.
        }
      }
      return
    }
  }
}
