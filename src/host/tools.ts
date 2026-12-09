/**
 * Model-facing Swarm tools (`swarm`, `swarm_post`, `swarm_read`, `swarm_wait`)
 * and split static/dynamic system prompt registration.
 */

import { z } from 'zod'
import { isDonePost } from '../shared/names.ts'
import type {
  DshAgent,
  DshHostContext,
  DshToolDefinition,
  SwarmBoardPost,
  SwarmKillFilter,
  SwarmWorkspaceMode,
} from '../shared/types.ts'
import type { SwarmService } from './service.ts'

const MAX_MESSAGE_CHARS = 16_384
const MAX_TITLE_CHARS = 200
const MAX_BULK_POST_CHARS = 4_000
const MAX_WAIT_RETURN_POSTS = 50

/** Validation error matching DSH's `ToolArgsError` (`INVALID_ARGS`) contract without internal package imports. */
export class SwarmToolArgsError extends Error {
  readonly code = 'INVALID_ARGS'
  readonly violations: readonly string[]

  constructor(violations: readonly string[]) {
    super(`invalid arguments: ${violations.join('; ')}`)
    this.name = 'ToolArgsError'
    this.violations = violations
  }
}

function requireAgent(agent: DshAgent | undefined, toolName: string): DshAgent {
  if (!agent) {
    throw new Error(`${toolName} requires an active calling Agent.`)
  }
  return agent
}

function parseStrictArgs<T extends z.ZodTypeAny>(schema: T, rawArgs: unknown): z.infer<T> {
  if (typeof rawArgs !== 'object' || rawArgs === null || Array.isArray(rawArgs)) {
    throw new SwarmToolArgsError(['arguments must be a JSON object'])
  }
  const parsed = schema.safeParse(rawArgs)
  if (!parsed.success) {
    const violations = parsed.error.issues.map(issue => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '<root>'
      return `${path}: ${issue.message}`
    })
    throw new SwarmToolArgsError(violations)
  }
  return parsed.data
}

function formatPostContent(post: SwarmBoardPost, truncate: boolean): string {
  if (!truncate || post.content.length <= MAX_BULK_POST_CHARS) return post.content
  return `${post.content.slice(0, MAX_BULK_POST_CHARS)}... [truncated; call swarm_read({ seqs: [${post.seq}] }) for full text]`
}

export function registerSwarmTools(ctx: DshHostContext, swarm: SwarmService): void {
  const workspaceEnum: readonly SwarmWorkspaceMode[] = swarm.enableWorkspaces
    ? ['inherit', 'share', 'branch']
    : ['inherit']

  const swarmArgsSchema = z.object({
    action: z.enum(['status', 'models', 'add', 'model', 'resume', 'replace', 'kill', 'title']),
    name: z.string().min(1).max(64).optional(),
    names: z.array(z.string().min(1).max(64)).min(1).optional(),
    new_name: z.string().min(1).max(64).optional(),
    brief: z.string().min(1).max(MAX_MESSAGE_CHARS).optional(),
    message: z.string().min(1).max(MAX_MESSAGE_CHARS).optional(),
    model: z.string().min(1).max(200).optional(),
    reasoning_effort: z.string().min(1).max(64).optional(),
    workspace: swarm.enableWorkspaces
      ? z.enum(['inherit', 'share', 'branch']).optional()
      : z.enum(['inherit']).optional(),
    preserve_workspace: z.boolean().optional(),
    filter: z.enum(['done', 'failed', 'stopped']).optional(),
    force: z.boolean().optional(),
    fork: z.string().min(1).max(64).optional(),
    isolated: z.boolean().optional(),
    read_only: z.boolean().optional(),
    n: z.number().int().min(1).optional(),
    tasks: z.array(z.string().min(1).max(MAX_MESSAGE_CHARS)).min(1).optional(),
    provider: z.string().min(1).max(64).optional(),
    all: z.boolean().optional(),
    title: z.string().min(1).max(MAX_TITLE_CHARS).optional(),
    reason: z.string().min(1).max(500).optional(),
    since: z.number().int().min(0).optional(),
  }).strict()

  const swarmPostArgsSchema = z.object({
    message: z.string().min(1).max(MAX_MESSAGE_CHARS),
  }).strict()

  const swarmReadArgsSchema = z.object({
    since: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(200).optional(),
    seqs: z.array(z.number().int().min(1)).min(1).max(50).optional(),
  }).strict()

  const swarmWaitArgsSchema = z.object({
    since: z.number().int().min(0),
    mentions_only: z.boolean().optional(),
    timeout_ms: z.number().int().min(1000).max(300_000).optional(),
  }).strict()

  const swarmTool: DshToolDefinition = {
    name: 'swarm',
    description: [
      'Manage a multi-agent Swarm on a shared message board. ONLY call when the user explicitly invoked `/swarm`, asked for a multi-agent swarm, or a swarm is already active. NEVER start or inspect a swarm on your own (use `subagent` for ordinary single-task delegation).',
      'Actions: `title`, `add`, `status`, `resume`, `replace`, `kill`, `model`, `models`. Use `swarm_post`/`swarm_read`/`swarm_wait` for board messaging.',
      swarm.enableWorkspaces
        ? 'Workspaces: `"share"` (git worktree for parallel authors), `"branch"` (isolated clone), or `"inherit"` (default, readers/verifiers).'
        : 'Workspaces: isolated modes are disabled by configuration; only `"inherit"` is available.',
    ].join(' '),
    timeoutMs: 120_000,
    isConcurrencySafe(rawArgs) {
      if (typeof rawArgs !== 'object' || rawArgs === null) return false
      const action = (rawArgs as { action?: unknown }).action
      return action === 'status' || action === 'models'
    },
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'models', 'add', 'model', 'resume', 'replace', 'kill', 'title'],
          description: 'Lifecycle action to perform.',
        },
        name: {
          type: 'string',
          description: 'Worker roster name (lowercase a-z, 0-9, "-", starting with a letter; max 24 chars) for add/model/resume/replace/kill.',
        },
        names: {
          type: 'array',
          items: { type: 'string' },
          description: 'For `kill`: batch list of worker names or shard prefixes.',
        },
        new_name: {
          type: 'string',
          description: 'Optional for `replace`: explicit roster name for the replacement worker.',
        },
        brief: {
          type: 'string',
          maxLength: MAX_MESSAGE_CHARS,
          description: 'For `add` (required) or `replace` (optional): self-contained public assignment posted on the board.',
        },
        message: {
          type: 'string',
          maxLength: MAX_MESSAGE_CHARS,
          description: 'Optional recovery instruction for `resume`.',
        },
        model: {
          type: 'string',
          description: 'Optional model route (`provider/model`, model id, or display name) for add/model/resume/replace. Leave unset unless asked or recovering a model error.',
        },
        reasoning_effort: {
          type: 'string',
          description: 'Optional thinking/reasoning effort level for add/model/resume/replace (e.g. "off", "minimal", "low", "medium", "high", "xhigh", "max", or "default" to reset to provider default). Check `action: "models"` for model-declared levels.',
        },
        workspace: {
          type: 'string',
          enum: [...workspaceEnum],
          description: swarm.enableWorkspaces
            ? 'For `add`: "inherit" (default), "share" (repo-local git worktree from HEAD under `.agents/swarm-worktrees`), or "branch" (repo-local clone).'
            : 'For `add`: "inherit" only (isolated workspaces are disabled by plugin configuration).',
        },
        preserve_workspace: {
          type: 'boolean',
          description: 'For `replace`: inherit the retired worker\'s isolated workspace (default true).',
        },
        filter: {
          type: 'string',
          enum: ['done', 'failed', 'stopped'],
          description: 'For `kill`: batch-retire matching workers (skips dirty/unmerged workspaces unless `force: true`).',
        },
        force: {
          type: 'boolean',
          description: 'For `kill`: permanently discard uncommitted/unmerged changes in isolated workspaces (default false).',
        },
        fork: {
          type: 'string',
          description: 'Optional existing member name (or "coordinator") to fork history from. Cannot be combined with `isolated: true`.',
        },
        isolated: {
          type: 'boolean',
          description: 'For `add`/`replace`: run the worker in blind / zero-context isolated mode (no conversation history, no peer roster, no board history/`swarm_read`, skipped by `@all`; wake only via direct `@<name>`). Cannot be combined with `fork`.',
        },
        read_only: {
          type: 'boolean',
          description: 'For `add`/`replace`: enforce host-side read-only mode (tool guard blocks file writes and mutating shell commands + read-only sandbox when supported; requires `workspace: "inherit"`).',
        },
        n: {
          type: 'integer',
          minimum: 1,
          description: 'Spawn `n` homogeneous workers (`<name>-1`..`<name>-<n>`). Mutually exclusive with `tasks`.',
        },
        tasks: {
          type: 'array',
          items: { type: 'string' },
          description: 'Per-worker slice targets for sharded `add` (`<name>-1`..`<name>-<k>`). Mutually exclusive with `n`.',
        },
        provider: {
          type: 'string',
          description: 'Optional DSH subagent backend provider (`spawn`, `fork`, `codex`, `claude-code`, `acp`).',
        },
        all: {
          type: 'boolean',
          description: 'For `models`: return every model across all registered providers.',
        },
        title: {
          type: 'string',
          maxLength: MAX_TITLE_CHARS,
          description: 'Short swarm title for `title`.',
        },
        reason: {
          type: 'string',
          description: 'Optional reason for switching models in `model`.',
        },
        since: {
          type: 'integer',
          minimum: 0,
          description: 'Optional for `status`: return board posts strictly after this `#seq` instead of the default last 10.',
        },
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
    },
    async execute(rawArgs, exec) {
      const caller = requireAgent(exec.agent, 'swarm')
      const args = parseStrictArgs(swarmArgsSchema, rawArgs)

      switch (args.action) {
        case 'status': {
          const root = swarm.rootOf(caller)
          const view = await swarm.getView(root)
          if (swarm.isIsolated(caller)) {
            const selfName = swarm.rosterNameOf(caller)
            const self = view.members.find(m => m.name === selfName)
            return JSON.stringify({
              active: view.active,
              title: view.title,
              isolated: true,
              ...(self
                ? {
                    self: {
                      name: self.name,
                      role: self.role,
                      state: self.state,
                      isolated: true,
                      ...(self.readOnly ? { readOnly: true } : {}),
                      model: self.modelLabel,
                      ...(self.reasoningEffort ? { reasoningEffort: self.reasoningEffort } : {}),
                      workspace: self.workspaceMode,
                      workspacePath: self.workspacePath,
                      ...(self.spawnedBy ? { spawnedBy: self.spawnedBy } : {}),
                    },
                  }
                : {}),
            }, null, 2)
          }
          const selectedPosts = args.since !== undefined
            ? view.posts.filter(p => p.seq > args.since!).slice(0, 50)
            : view.posts.slice(-10)
          const liveWorkers = view.members.filter(m => m.role === 'worker' && m.state !== 'killed')
          const doneWorkers = liveWorkers.filter(m => m.doneSeq !== undefined && m.state !== 'working').map(m => m.name)
          const failedWorkers = liveWorkers.filter(m => m.phase === 'failed').map(m => m.name)
          const stoppedWorkers = liveWorkers.filter(m => m.state === 'stopped' && m.phase !== 'failed').map(m => m.name)
          return JSON.stringify({
            active: view.active,
            title: view.title,
            head: view.head,
            totalPosts: view.totalPosts,
            capacity: `${view.liveWorkers}/${view.maxLiveWorkers} live workers`,
            ...(view.durable === false
              ? { durable: false, ...(view.persistenceError ? { persistenceError: view.persistenceError } : {}) }
              : {}),
            ...(doneWorkers.length > 0 || failedWorkers.length > 0 || stoppedWorkers.length > 0
              ? {
                  reclaimable: {
                    ...(doneWorkers.length > 0 ? { done: doneWorkers } : {}),
                    ...(failedWorkers.length > 0 ? { failed: failedWorkers } : {}),
                    ...(stoppedWorkers.length > 0 ? { stopped: stoppedWorkers } : {}),
                  },
                }
              : {}),
            ...(view.stallWarning ? { stallWarning: view.stallWarning } : {}),
            members: view.members.map(m => ({
              name: m.name,
              role: m.role,
              state: m.state,
              ...(m.isolated ? { isolated: true } : {}),
              ...(m.readOnly ? { readOnly: true } : {}),
              ...(m.phase ? { phase: m.phase } : {}),
              ...(m.doneSeq !== undefined ? { doneSeq: m.doneSeq } : {}),
              ...(m.lastStopReason ? { lastStopReason: m.lastStopReason } : {}),
              ...(m.lastError ? { lastError: m.lastError } : {}),
              ...(m.failureCount ? { failureCount: m.failureCount } : {}),
              ...(m.replacedBy ? { replacedBy: m.replacedBy } : {}),
              model: m.modelLabel,
              ...(m.reasoningEffort ? { reasoningEffort: m.reasoningEffort } : {}),
              workspace: m.workspaceMode,
              ...(m.gitBranch ? { branch: m.gitBranch } : {}),
              workspacePath: m.workspacePath,
              ...(m.spawnedBy ? { spawnedBy: m.spawnedBy } : {}),
              backend: m.backend,
              lastReadSeq: m.lastReadSeq ?? 0,
              unread: m.unread,
              ...(m.waitSince !== undefined && m.wakeMode && m.wakeMode !== 'working'
                ? { parkedOn: `${m.wakeMode} after #${m.waitSince}` }
                : {}),
              ...(m.lastPostSeq !== undefined ? { lastPostSeq: m.lastPostSeq } : {}),
            })),
            recentPosts: selectedPosts.map(p => ({
              seq: p.seq,
              author: p.author,
              mentions: p.mentions,
              content: formatPostContent(p, true),
            })),
          }, null, 2)
        }

        case 'models': {
          const models = await swarm.listModels(caller, args.all === true)
          if (models.length === 0) return 'No models advertised by registered LLM providers.'
          return models
            .map(m => {
              const effortParts: string[] = []
              if (m.reasoningEfforts && m.reasoningEfforts.length > 0) {
                effortParts.push(`efforts: ${m.reasoningEfforts.join(', ')}`)
              }
              if (m.defaultReasoningEffort) {
                effortParts.push(`default: ${m.defaultReasoningEffort}`)
              }
              const effortSuffix = effortParts.length > 0 ? ` [${effortParts.join('; ')}]` : ''
              return `${m.display} — ${m.name}${effortSuffix}${m.description ? `: ${m.description}` : ''}`
            })
            .join('\n')
        }

        case 'title': {
          const title = args.title?.trim()
          if (!title) throw new SwarmToolArgsError(['title: required for action="title"'])
          const view = await swarm.setTitle(caller, title)
          const nudge = view.liveWorkers === 0
            ? ' No workers are live yet — spawn worker(s) with `swarm({ action: "add", ... })` in this turn before ending your turn.'
            : ''
          return `Swarm title set to "${view.title}".${nudge}`
        }

        case 'add': {
          const name = args.name?.trim()
          const brief = args.brief?.trim()
          const missing: string[] = []
          if (!name) missing.push('name: required for action="add"')
          if (!brief) missing.push('brief: required for action="add"')
          if (args.n !== undefined && args.tasks !== undefined) {
            missing.push('n and tasks are mutually exclusive')
          }
          if (args.isolated && args.fork?.trim()) {
            missing.push('isolated and fork are mutually exclusive')
          }
          if (missing.length > 0) throw new SwarmToolArgsError(missing)
          const { spawned, view } = await swarm.addWorkers(caller, {
            name: name!,
            brief: brief!,
            ...(args.model?.trim() ? { model: args.model.trim() } : {}),
            ...(args.reasoning_effort?.trim() ? { reasoningEffort: args.reasoning_effort.trim() } : {}),
            ...(args.workspace ? { workspace: args.workspace as SwarmWorkspaceMode } : {}),
            ...(args.fork?.trim() ? { fork: args.fork.trim() } : {}),
            ...(args.isolated !== undefined ? { isolated: args.isolated } : {}),
            ...(args.read_only !== undefined ? { readOnly: args.read_only } : {}),
            ...(args.n !== undefined ? { n: args.n } : {}),
            ...(args.tasks ? { tasks: args.tasks } : {}),
            ...(args.provider?.trim() ? { provider: args.provider.trim() } : {}),
          }, exec.signal)
          const summary = spawned
            .map(m => {
              const modeParts = [
                ...(m.isolated ? ['isolated'] : []),
                ...(m.readOnly ? ['read-only'] : []),
              ]
              const modeSuffix = modeParts.length > 0 ? ` (${modeParts.join(', ')})` : ''
              return `- @${m.name} [${m.state}]${modeSuffix} model=${m.modelLabel}${m.reasoningEffort ? ` effort=${m.reasoningEffort}` : ''} workspace=${m.workspaceMode}${m.gitBranch ? ` (${m.gitBranch})` : ''} cwd=${m.workspacePath}`
            })
            .join('\n')
          return `Spawned ${spawned.length} worker(s) (${view.liveWorkers}/${view.maxLiveWorkers} live). Board head is now #${view.head} (pass since: ${view.head} to swarm_wait).\n${summary}`
        }

        case 'model': {
          const model = args.model?.trim()
          const reasoningEffort = args.reasoning_effort?.trim()
          if (!model && !reasoningEffort) {
            throw new SwarmToolArgsError(['model or reasoning_effort: at least one is required for action="model"'])
          }
          const { member } = await swarm.switchModel(caller, {
            ...(args.name?.trim() ? { name: args.name.trim() } : {}),
            ...(model ? { model } : {}),
            ...(reasoningEffort ? { reasoningEffort } : {}),
            ...(args.reason?.trim() ? { reason: args.reason.trim() } : {}),
          }, exec.signal)
          const effortSuffix = member.reasoningEffort ? ` (effort=${member.reasoningEffort})` : ''
          return `Switched @${member.name} to model ${member.modelLabel}${effortSuffix} (conversation history preserved).`
        }

        case 'resume': {
          const name = args.name?.trim()
          if (!name) throw new SwarmToolArgsError(['name: required for action="resume"'])
          const { member, view } = await swarm.resumeWorker(caller, {
            name,
            ...(args.message?.trim() ? { message: args.message.trim() } : {}),
            ...(args.model?.trim() ? { model: args.model.trim() } : {}),
            ...(args.reasoning_effort?.trim() ? { reasoningEffort: args.reasoning_effort.trim() } : {}),
          }, exec.signal)
          const effortSuffix = member.reasoningEffort ? `, effort=${member.reasoningEffort}` : ''
          return `Resumed @${member.name} [${member.state}] in place (model=${member.modelLabel}${effortSuffix}, ${view.liveWorkers}/${view.maxLiveWorkers} live).`
        }

        case 'replace': {
          const name = args.name?.trim()
          if (!name) throw new SwarmToolArgsError(['name: required for action="replace"'])
          const { replaced, replacement, transferredWorkspace, view } = await swarm.replaceWorker(caller, {
            name,
            ...(args.new_name?.trim() ? { newName: args.new_name.trim() } : {}),
            ...(args.brief?.trim() ? { brief: args.brief.trim() } : {}),
            ...(args.model?.trim() ? { model: args.model.trim() } : {}),
            ...(args.reasoning_effort?.trim() ? { reasoningEffort: args.reasoning_effort.trim() } : {}),
            ...(args.preserve_workspace !== undefined ? { preserveWorkspace: args.preserve_workspace } : {}),
            ...(args.isolated !== undefined ? { isolated: args.isolated } : {}),
            ...(args.read_only !== undefined ? { readOnly: args.read_only } : {}),
            ...(args.provider?.trim() ? { provider: args.provider.trim() } : {}),
          }, exec.signal)
          const effortSuffix = replacement.reasoningEffort ? ` effort=${replacement.reasoningEffort}` : ''
          const modeParts = [
            ...(replacement.isolated ? ['isolated'] : []),
            ...(replacement.readOnly ? ['read-only'] : []),
          ]
          const modeSuffix = modeParts.length > 0 ? ` (${modeParts.join(', ')})` : ''
          return `Replaced @${replaced} with @${replacement.name} [${replacement.state}]${modeSuffix} model=${replacement.modelLabel}${effortSuffix} workspace=${replacement.workspaceMode}`
            + `${transferredWorkspace ? ' (inherited isolated workspace)' : ''}`
            + ` (${view.liveWorkers}/${view.maxLiveWorkers} live, 0 net slots).`
        }

        case 'kill': {
          const name = args.name?.trim()
          const names = args.names
          const filter = args.filter as SwarmKillFilter | undefined
          if (!name && (!names || names.length === 0) && !filter) {
            throw new SwarmToolArgsError(['specify `name`, `names`, or `filter` ("done" | "failed" | "stopped") for action="kill"'])
          }
          const { killed, killedNames, skipped, cleanedWorkspace, view } = await swarm.killWorker(caller, {
            ...(name ? { name } : {}),
            ...(names ? { names } : {}),
            ...(filter ? { filter } : {}),
            ...(args.force !== undefined ? { force: args.force } : {}),
          })
          const parts: string[] = []
          if (killedNames.length > 0) {
            const formatted = killedNames.map(n => `@${n}`).join(', ')
            parts.push(`Permanently killed ${formatted}${cleanedWorkspace ? ' and removed isolated workspace(s)' : ''}.`)
          } else if (name && !filter && (!names || names.length === 0) && skipped.length === 0) {
            parts.push(`Worker @${killed} was already killed.`)
          } else {
            parts.push('No workers were killed.')
          }
          if (skipped.length > 0) {
            parts.push(`Skipped: ${skipped.map(s => `@${s.name} (${s.reason})`).join('; ')}.`)
          }
          parts.push(`Live workers: ${view.liveWorkers}/${view.maxLiveWorkers}.`)
          const workingWorkers = view.members.filter(m => m.role === 'worker' && m.state === 'working')
          const lastNonSystem = [...view.posts].reverse().find(p => p.kind === 'message' || p.kind === 'brief')
          const alreadyDone = Boolean(lastNonSystem && lastNonSystem.author === 'coordinator' && /^\s*\[done\]/i.test(lastNonSystem.content))
          if (caller.id === swarm.rootOf(caller).id && workingWorkers.length === 0 && !alreadyDone) {
            parts.push('No workers are currently working — spawn the next wave, wake an idle worker via `swarm_post`, or post `[done] <summary>` before ending your turn.')
          }
          return parts.join(' ')
        }
      }
    },
  }

  const swarmPostTool: DshToolDefinition = {
    name: 'swarm_post',
    description: [
      'Post a public message to the Swarm shared message board. ONLY use when a Swarm is already active.',
      '`@<name>` is a wakeup doorbell, never a CC. Tag only who must act next (`@coordinator`, `@worker`, shard prefix, or `@all` strictly for swarm-wide decisions).',
      'Workers: do NOT use `swarm_post` for "starting / reading files" status chatter — only post when you have a `[done]` deliverable, a peer handoff (`@peer`), or a real blocker (`@coordinator`). Start completion posts with `[done]` immediately after `@mention` (e.g. `@coordinator [done] <summary>`).',
    ].join(' '),
    timeoutMs: 60_000,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['message'],
      properties: {
        message: {
          type: 'string',
          maxLength: MAX_MESSAGE_CHARS,
          description: 'Message text to post on the shared board. Include @mentions for members who should respond or act.',
        },
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
    },
    async execute(rawArgs, exec) {
      const caller = requireAgent(exec.agent, 'swarm_post')
      const args = parseStrictArgs(swarmPostArgsSchema, rawArgs)
      const message = args.message.trim()
      if (!message) throw new SwarmToolArgsError(['message: must not be empty'])
      const { post, dispatched } = await swarm.postToBoard(caller, message, exec.signal)
      const routed = dispatched.length > 0
        ? `Woke/notified: ${dispatched.map(n => `@${n}`).join(', ')}.`
        : 'Posted publicly (no @mentions routed).'
      const workerContinueHint = post.authorRole === 'worker' && dispatched.length === 0 && !isDonePost(message)
        ? ' NOTE: This is NOT a `[done]` report or `@mention` handoff — do NOT end your turn now; keep using your tools to finish your assigned work, then post `@<owner> [done] <summary>`.'
        : ''
      return `Board #${post.seq} posted by @${post.author}. ${routed}${workerContinueHint}`
    },
  }

  const swarmReadTool: DshToolDefinition = {
    name: 'swarm_read',
    description: [
      'Read messages from the Swarm message board, oldest first, and advance your `lastReadSeq` cursor. ONLY use when a Swarm is already active.',
      'Pass `since` to read after a sequence number (`0` from the start), or `seqs` to fetch exact untruncated `#seq` posts.',
    ].join(' '),
    timeoutMs: 30_000,
    isConcurrencySafe: () => true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        since: {
          type: 'integer',
          minimum: 0,
          description: 'Return oldest messages with sequence number strictly greater than `since` (0 reads from the beginning).',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          description: 'Maximum number of messages to return (default 20, max 200).',
        },
        seqs: {
          type: 'array',
          items: { type: 'integer', minimum: 1 },
          description: 'Return only messages matching these exact sequence numbers (full untruncated text), ignoring `since` and `limit`.',
        },
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
    },
    async execute(rawArgs, exec) {
      const caller = requireAgent(exec.agent, 'swarm_read')
      const args = parseStrictArgs(swarmReadArgsSchema, rawArgs)
      const result = await swarm.readBoard(caller, {
        ...(args.since !== undefined ? { since: args.since } : {}),
        ...(args.limit !== undefined ? { limit: args.limit } : {}),
        ...(args.seqs ? { seqs: args.seqs } : {}),
      })
      const exactLookup = Boolean(args.seqs && args.seqs.length > 0)
      return JSON.stringify({
        head: result.head,
        totalPosts: result.totalPosts,
        lastReadSeq: result.lastReadSeq,
        unread: result.unread,
        messages: result.posts.map(p => ({
          seq: p.seq,
          author: p.author,
          role: p.authorRole,
          kind: p.kind,
          mentions: p.mentions,
          content: formatPostContent(p, !exactLookup),
          timestamp: p.timestamp,
        })),
      }, null, 2)
    },
  }

  const swarmWaitTool: DshToolDefinition = {
    name: 'swarm_wait',
    description: [
      'Block the current turn until another swarm member posts a relevant message after `since` (or until `timeout_ms` elapses). ONLY use when a Swarm is already active.',
      'Returns new `messages` directly (no need to call `swarm_read` afterward for the same range) and returns immediately if a matching post already arrived.',
      'IMPORTANT (DSH behavior): Workers should NOT call `swarm_wait` after finishing — call `swarm_post` and end your turn instead so you enter `waiting` cleanly.',
    ].join(' '),
    timeoutMs: 310_000,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['since'],
      properties: {
        since: {
          type: 'integer',
          minimum: 0,
          description: 'Wake for messages posted strictly after this sequence number (pass the highest #seq you have seen).',
        },
        mentions_only: {
          type: 'boolean',
          description: 'If true (default), wake only when called by name, shard prefix, or `@all`. Set false to wake on any non-system board post.',
        },
        timeout_ms: {
          type: 'integer',
          minimum: 1000,
          maximum: 300_000,
          description: 'Soft wait timeout in milliseconds (default 120000, max 300000). On timeout returns `{ woken: false, timedOut: true }`.',
        },
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
    },
    async execute(rawArgs, exec) {
      const caller = requireAgent(exec.agent, 'swarm_wait')
      const args = parseStrictArgs(swarmWaitArgsSchema, rawArgs)
      const mentionsOnly = args.mentions_only !== false
      const result = await swarm.waitForBoard(caller, {
        since: args.since,
        mentionsOnly,
        ...(args.timeout_ms !== undefined ? { timeoutMs: args.timeout_ms } : {}),
        signal: exec.signal,
      })
      const cappedPosts = result.posts.slice(-MAX_WAIT_RETURN_POSTS)
      let workingWorkers: string[] | undefined
      if (result.timedOut && !swarm.isIsolated(caller)) {
        const view = await swarm.getView(swarm.rootOf(caller))
        workingWorkers = view.members
          .filter(m => m.role === 'worker' && m.state === 'working')
          .map(m => m.name)
      }
      return JSON.stringify({
        woken: result.woken,
        immediate: result.immediate,
        ...(result.timedOut ? { timedOut: true, ...(workingWorkers !== undefined ? { workingWorkers } : {}) } : {}),
        head: result.head,
        since: result.since,
        ...(result.posts.length > cappedPosts.length ? { omittedOlder: result.posts.length - cappedPosts.length } : {}),
        messages: cappedPosts.map(p => ({
          seq: p.seq,
          author: p.author,
          role: p.authorRole,
          kind: p.kind,
          mentions: p.mentions,
          content: formatPostContent(p, true),
          timestamp: p.timestamp,
        })),
      }, null, 2)
    },
  }

  const whenActive = {
    when: ({ agent }: { readonly agent?: DshAgent }) => Boolean(agent && swarm.isActive(agent)),
  }
  const whenActiveNonIsolated = {
    when: ({ agent }: { readonly agent?: DshAgent }) => Boolean(agent && swarm.isActive(agent) && !swarm.isIsolated(agent)),
  }

  ctx.effect(() => ctx.tools.register(swarmTool), 'dsh-plugin-swarm: tool swarm')
  ctx.effect(() => ctx.tools.register(swarmPostTool, whenActive), 'dsh-plugin-swarm: tool swarm_post')
  ctx.effect(() => ctx.tools.register(swarmReadTool, whenActiveNonIsolated), 'dsh-plugin-swarm: tool swarm_read')
  ctx.effect(() => ctx.tools.register(swarmWaitTool, whenActive), 'dsh-plugin-swarm: tool swarm_wait')

  const sectionOrder = typeof ctx.systemPrompt.getSectionOrder === 'function'
    ? ctx.systemPrompt.getSectionOrder('TEAM_POLICY') + 1
    : 650

  const hasContextApi = typeof ctx.systemPrompt.context === 'function'

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'swarm:board',
    order: sectionOrder,
    interpolate: false,
    text: ({ agent }) => swarm.buildPromptSection(agent, { includeLiveContext: !hasContextApi }),
  }), 'dsh-plugin-swarm: prompt section')

  if (hasContextApi) {
    const contextOrder = typeof ctx.systemPrompt.getContextOrder === 'function'
      ? ctx.systemPrompt.getContextOrder('SUBAGENT_DELEGATION') + 1
      : 650

    ctx.effect(() => ctx.systemPrompt.context!({
      name: 'swarm:live',
      order: contextOrder,
      interpolate: false,
      text: ({ agent }) => swarm.buildPromptContext(agent),
    }), 'dsh-plugin-swarm: prompt live context')
  }
}
