/**
 * Model-facing Swarm tools (`swarm`, `swarm_post`, `swarm_read`, `swarm_wait`)
 * and dynamic system prompt injection.
 */

import type {
  DshAgent,
  DshHostContext,
  DshToolDefinition,
  SwarmKillFilter,
  SwarmWorkspaceMode,
} from '../shared/types.ts'
import type { SwarmService } from './service.ts'

function requireAgent(agent: DshAgent | undefined, toolName: string): DshAgent {
  if (!agent) {
    throw new Error(`${toolName} requires an active calling Agent.`)
  }
  return agent
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function asPositiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : undefined
}

function asNonNegativeInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined
}

function asPositiveIntArray(value: unknown): number[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || !value.every(item => typeof item === 'number' && Number.isInteger(item) && item >= 1)) {
    throw new Error('`seqs` must be an array of positive integers.')
  }
  return value
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  if (!value.every(item => typeof item === 'string')) {
    throw new Error('`tasks` must be an array of strings.')
  }
  return value
}

function asWorkspaceMode(value: unknown): SwarmWorkspaceMode | undefined {
  if (value === undefined) return undefined
  if (value === 'inherit' || value === 'share' || value === 'branch') return value
  throw new Error(`Invalid workspace mode ${JSON.stringify(value)}; expected "inherit", "share", or "branch".`)
}

function asKillFilter(value: unknown): SwarmKillFilter | undefined {
  if (value === undefined) return undefined
  if (value === 'done' || value === 'failed' || value === 'stopped') return value
  throw new Error(`Invalid kill filter ${JSON.stringify(value)}; expected "done", "failed", or "stopped".`)
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

export function registerSwarmTools(ctx: DshHostContext, swarm: SwarmService): void {
  const swarmTool: DshToolDefinition = {
    name: 'swarm',
    description: [
      'Manage the multi-agent Swarm on the shared message board.',
      'ONLY call this tool when the user explicitly invoked `/swarm`, explicitly asked for a multi-agent swarm, or this session already has an active swarm. NEVER start or inspect a swarm on your own; use the regular `subagent` tool for ordinary single-task delegation.',
      'For posting, reading, or waiting on the board, use `swarm_post`, `swarm_read`, or `swarm_wait` (not this tool).',
      'Actions:',
      '- `title` (required: `title`): set a short swarm title for the UI (coordinator only).',
      '- `add` (required: `name`, `brief`; optional: `workspace`, `fork`, `tasks` or `n`, `model`, `provider`): spawn worker(s) and post `brief` publicly as `@name`. Workers start fresh and see nothing of this conversation unless `fork` is set, so `brief` must state owned files, what not to touch, key context, and done criteria. Use `workspace: "share"` for parallel authors (isolated git worktree from `HEAD`; uncommitted edits are not copied), `"branch"` for an isolated clone, or omit (`"inherit"`) for readers/verifiers. Leave `model` and `provider` unset unless the user explicitly asked.',
      '- `status` (optional: `since`): list members, live states (`working`, `waiting`, `stopped`, `killed`), health (`phase`, `lastError`, `doneSeq`), unread counts, reclaimable slots, stall warnings, and recent posts.',
      '- `resume` (required: `name`; optional: `message`, `model`): revive a `stopped`, `failed`, or idle worker in place at 0 extra slots, keeping its session and workspace.',
      '- `replace` (required: `name`; optional: `new_name`, `brief`, `model`, `preserve_workspace`, `provider`): atomically retire a failed/stopped worker and spawn a fresh replacement with board handover and inherited `share`/`branch` workspace by default (`preserve_workspace: true`) at 0 net slots (works even at full worker capacity).',
      '- `kill` (required: `name`, `names`, or `filter`; optional: `force`): permanently retire worker(s), free slots, and remove isolated workspaces. Refuses to delete dirty/unmerged workspaces unless `force: true`. Land/merge first; killing a worker does NOT kill helpers it added; killed names cannot be reused.',
      '- `model` (required: `model`; optional: `name`, `reason`): switch a `waiting` worker\'s (or your own) model while preserving conversation history. Use only when the user asks or a model fails — never `kill` and `add` instead.',
      '- `models` (optional: `all`): list available LLM models. Do not call unless the user asks for a specific model or you need to recover a failing model.',
    ].join('\n'),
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
          description: 'Worker roster name (lowercase a-z, 0-9, and "-", starting with a letter, e.g. "parser", "auth-fix", "verifier"; max 24 chars) for add, model, resume, replace, or kill.',
        },
        names: {
          type: 'array',
          items: { type: 'string' },
          description: 'For `kill`: batch list of worker names (or shard group prefixes) to retire in one call.',
        },
        new_name: {
          type: 'string',
          description: 'Optional for `replace`: explicit roster name for the replacement worker (defaults to `<name>-2`, etc.).',
        },
        brief: {
          type: 'string',
          description: 'For `add` (required) or `replace` (optional): self-contained public assignment posted on the board — state owned files, what not to touch, key context, and done criteria.',
        },
        message: {
          type: 'string',
          description: 'Optional recovery instruction for `resume` (defaults to an automatic continuation prompt with error/workspace context).',
        },
        model: {
          type: 'string',
          description: 'Optional model route (`provider/model`, model id, or display name) for `add`, `model`, `resume`, or `replace`. Leave unset unless the user explicitly asks or a worker\'s model failed.',
        },
        workspace: {
          type: 'string',
          enum: ['inherit', 'share', 'branch'],
          description: 'For `add`: "inherit" (default, shared cwd for readers/verifiers), "share" (isolated git worktree from HEAD for parallel authors), or "branch" (isolated local git clone).',
        },
        preserve_workspace: {
          type: 'boolean',
          description: 'For `replace`: inherit the retired worker\'s isolated `share`/`branch` workspace and in-progress edits (default true).',
        },
        filter: {
          type: 'string',
          enum: ['done', 'failed', 'stopped'],
          description: 'For `kill`: batch-retire live workers matching this state ("done" = reported [done] & idle; "failed" = abnormal exit/wake error; "stopped" = unloaded). Skips dirty/unmerged workspaces unless `force: true`.',
        },
        force: {
          type: 'boolean',
          description: 'For `kill`: DANGER — permanently discards uncommitted files or unmerged commits in isolated workspaces (default false). Only set true if intentionally throwing away a worker\'s changes.',
        },
        fork: {
          type: 'string',
          description: 'Optional existing member name (or "coordinator") whose history the new worker forks from.',
        },
        n: {
          type: 'integer',
          minimum: 1,
          description: 'Spawn `n` homogeneous workers (`<name>-1` .. `<name>-<n>`) sharing one brief.',
        },
        tasks: {
          type: 'array',
          items: { type: 'string' },
          description: 'Per-worker slice targets for sharded `add` (`<name>-1` .. `<name>-<k>`).',
        },
        provider: {
          type: 'string',
          description: 'Optional DSH subagent backend provider (`spawn`, `fork`, `codex`, `claude-code`, `acp`). Leave unset (defaults to `spawn`, or `fork` when `fork` is set) unless the user explicitly asks for an external backend.',
        },
        all: {
          type: 'boolean',
          description: 'For `models`: return every model across all registered providers.',
        },
        title: {
          type: 'string',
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
      const args = (typeof rawArgs === 'object' && rawArgs !== null ? rawArgs : {}) as Record<string, unknown>
      const caller = requireAgent(exec.agent, 'swarm')
      const action = asString(args.action)

      switch (action) {
        case 'status': {
          const root = swarm.rootOf(caller)
          const view = await swarm.getView(root)
          const since = asNonNegativeInt(args.since)
          const selectedPosts = since !== undefined
            ? view.posts.filter(p => p.seq > since).slice(0, 50)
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
              ...(m.phase ? { phase: m.phase } : {}),
              ...(m.doneSeq !== undefined ? { doneSeq: m.doneSeq } : {}),
              ...(m.lastStopReason ? { lastStopReason: m.lastStopReason } : {}),
              ...(m.lastError ? { lastError: m.lastError } : {}),
              ...(m.failureCount ? { failureCount: m.failureCount } : {}),
              ...(m.replacedBy ? { replacedBy: m.replacedBy } : {}),
              model: m.modelLabel,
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
              content: p.content,
            })),
          }, null, 2)
        }

        case 'models': {
          const models = await swarm.listModels(caller, args.all === true)
          if (models.length === 0) return 'No models advertised by registered LLM providers.'
          return models
            .map(m => `${m.display} — ${m.name}${m.description ? `: ${m.description}` : ''}`)
            .join('\n')
        }

        case 'title': {
          const title = asString(args.title)
          if (!title) throw new Error('`title` is required for action="title".')
          const view = await swarm.setTitle(caller, title)
          return `Swarm title set to "${view.title}".`
        }

        case 'add': {
          const name = asString(args.name)
          const brief = asString(args.brief)
          if (!name) throw new Error('`name` is required for action="add".')
          if (!brief) throw new Error('`brief` is required for action="add".')
          const { spawned, view } = await swarm.addWorkers(caller, {
            name,
            brief,
            ...(asString(args.model) ? { model: asString(args.model) } : {}),
            ...(asWorkspaceMode(args.workspace) ? { workspace: asWorkspaceMode(args.workspace) } : {}),
            ...(asString(args.fork) ? { fork: asString(args.fork) } : {}),
            ...(asPositiveInt(args.n) !== undefined ? { n: asPositiveInt(args.n) } : {}),
            ...(asStringArray(args.tasks) ? { tasks: asStringArray(args.tasks) } : {}),
            ...(asString(args.provider) ? { provider: asString(args.provider) } : {}),
          }, exec.signal)
          const summary = spawned
            .map(m => `- @${m.name} [${m.state}] model=${m.modelLabel} workspace=${m.workspaceMode}${m.gitBranch ? ` (${m.gitBranch})` : ''} cwd=${m.workspacePath}`)
            .join('\n')
          return `Spawned ${spawned.length} worker(s) (${view.liveWorkers}/${view.maxLiveWorkers} live). Board head is now #${view.head} (pass since: ${view.head} to swarm_wait).\n${summary}`
        }

        case 'model': {
          const model = asString(args.model)
          if (!model) throw new Error('`model` is required for action="model".')
          const { member } = await swarm.switchModel(caller, {
            ...(asString(args.name) ? { name: asString(args.name) } : {}),
            model,
            ...(asString(args.reason) ? { reason: asString(args.reason) } : {}),
          }, exec.signal)
          return `Switched @${member.name} to model ${member.modelLabel} (conversation history preserved).`
        }

        case 'resume': {
          const name = asString(args.name)
          if (!name) throw new Error('`name` is required for action="resume".')
          const { member, view } = await swarm.resumeWorker(caller, {
            name,
            ...(asString(args.message) ? { message: asString(args.message) } : {}),
            ...(asString(args.model) ? { model: asString(args.model) } : {}),
          }, exec.signal)
          return `Resumed @${member.name} [${member.state}] in place (model=${member.modelLabel}, ${view.liveWorkers}/${view.maxLiveWorkers} live).`
        }

        case 'replace': {
          const name = asString(args.name)
          if (!name) throw new Error('`name` is required for action="replace".')
          const { replaced, replacement, transferredWorkspace, view } = await swarm.replaceWorker(caller, {
            name,
            ...(asString(args.new_name) ? { newName: asString(args.new_name) } : {}),
            ...(asString(args.brief) ? { brief: asString(args.brief) } : {}),
            ...(asString(args.model) ? { model: asString(args.model) } : {}),
            ...(asBoolean(args.preserve_workspace) !== undefined ? { preserveWorkspace: asBoolean(args.preserve_workspace) } : {}),
            ...(asString(args.provider) ? { provider: asString(args.provider) } : {}),
          }, exec.signal)
          return `Replaced @${replaced} with @${replacement.name} [${replacement.state}] model=${replacement.modelLabel} workspace=${replacement.workspaceMode}`
            + `${transferredWorkspace ? ' (inherited isolated workspace)' : ''}`
            + ` (${view.liveWorkers}/${view.maxLiveWorkers} live, 0 net slots).`
        }

        case 'kill': {
          const name = asString(args.name)
          const names = asStringArray(args.names)
          const filter = asKillFilter(args.filter)
          const force = asBoolean(args.force)
          if (!name && (!names || names.length === 0) && !filter) {
            throw new Error('Specify `name`, `names`, or `filter` ("done" | "failed" | "stopped") for action="kill".')
          }
          const { killed, killedNames, skipped, cleanedWorkspace, view } = await swarm.killWorker(caller, {
            ...(name ? { name } : {}),
            ...(names ? { names } : {}),
            ...(filter ? { filter } : {}),
            ...(force !== undefined ? { force } : {}),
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
          return parts.join(' ')
        }

        default:
          throw new Error(`Unknown swarm action ${JSON.stringify(action)}. Expected: status, models, add, model, resume, replace, kill, title.`)
      }
    },
  }

  const swarmPostTool: DshToolDefinition = {
    name: 'swarm_post',
    description: [
      'Post a public message to the Swarm shared message board. ONLY use when a Swarm is already active.',
      '`@<name>` is a wakeup doorbell, never a CC (every `@mention` wakes that agent and costs it a turn).',
      'Tag only the member(s) who must act next (`@coordinator`, `@worker-name`, shard prefix `@coder`, or `@all` strictly for swarm-wide rules/decisions — never for routine status).',
      'When reporting task completion, place `[done]` right after the `@mention` (e.g. `@coordinator [done] <summary>`).',
    ].join(' '),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['message'],
      properties: {
        message: {
          type: 'string',
          description: 'Message text to post on the shared board. Include @mentions for members who should respond or act.',
        },
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
    },
    async execute(rawArgs, exec) {
      const args = (typeof rawArgs === 'object' && rawArgs !== null ? rawArgs : {}) as Record<string, unknown>
      const caller = requireAgent(exec.agent, 'swarm_post')
      const message = asString(args.message)
      if (!message) throw new Error('`message` is required.')
      const { post, dispatched } = await swarm.postToBoard(caller, message, exec.signal)
      const routed = dispatched.length > 0
        ? `Woke/notified: ${dispatched.map(n => `@${n}`).join(', ')}.`
        : 'Posted publicly (no @mentions routed).'
      return `Board #${post.seq} posted by @${post.author}. ${routed}`
    },
  }

  const swarmReadTool: DshToolDefinition = {
    name: 'swarm_read',
    description: [
      'Read messages from the full append-only Swarm message board, oldest first, and advance your `lastReadSeq` cursor. ONLY use when a Swarm is already active.',
      'Pass `since` to read only messages posted after a sequence number (`since: 0` reads from the beginning), or `seqs` to fetch exact `#seq` references (ignoring `since` and `limit`).',
      'Without `since` or `seqs`, returns the most recent messages.',
    ].join(' '),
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
          description: 'Return only messages matching these exact sequence numbers, ignoring `since` and `limit`.',
        },
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
    },
    async execute(rawArgs, exec) {
      const args = (typeof rawArgs === 'object' && rawArgs !== null ? rawArgs : {}) as Record<string, unknown>
      const caller = requireAgent(exec.agent, 'swarm_read')
      const since = asNonNegativeInt(args.since)
      const limit = asPositiveInt(args.limit)
      const seqs = asPositiveIntArray(args.seqs)
      const result = await swarm.readBoard(caller, {
        ...(since !== undefined ? { since } : {}),
        ...(limit !== undefined ? { limit } : {}),
        ...(seqs ? { seqs } : {}),
      })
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
          content: p.content,
          timestamp: p.timestamp,
        })),
      }, null, 2)
    },
  }

  const swarmWaitTool: DshToolDefinition = {
    name: 'swarm_wait',
    description: [
      'Block the current turn until another swarm member posts a relevant message after `since` (use instead of polling `swarm({ action: "status" })`). ONLY use when a Swarm is already active.',
      'Returns the matching board `messages` directly (no need to call `swarm_read` afterward for the same range) and returns immediately if a matching post already arrived after `since`.',
      'Pass the highest `#seq` you have actually seen as `since` (not a guessed future seq).',
      'IMPORTANT (DSH behavior): this holds your current turn open until woken. Workers should NOT call `swarm_wait` after finishing — call `swarm_post` and end your turn instead so you enter `waiting` cleanly. Coordinator: use `swarm_wait` only when waiting silently for worker updates inside the same turn; if replying to the user, just end your turn.',
    ].join(' '),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['since'],
      properties: {
        since: {
          type: 'integer',
          minimum: 0,
          description: 'Wake for messages posted strictly after this sequence number (pass the highest #seq you have seen; 0 waits for the whole board).',
        },
        mentions_only: {
          type: 'boolean',
          description: 'If true (default), wake only when called by name, shard prefix, or `@all`. Set false to wake on any non-system board post.',
        },
      },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
    },
    async execute(rawArgs, exec) {
      const args = (typeof rawArgs === 'object' && rawArgs !== null ? rawArgs : {}) as Record<string, unknown>
      const caller = requireAgent(exec.agent, 'swarm_wait')
      const since = asNonNegativeInt(args.since)
      if (since === undefined) {
        throw new Error('`since` (non-negative integer) is required for swarm_wait.')
      }
      const mentionsOnly = args.mentions_only !== false
      const result = await swarm.waitForBoard(caller, {
        since,
        mentionsOnly,
        signal: exec.signal,
      })
      return JSON.stringify({
        woken: result.woken,
        immediate: result.immediate,
        head: result.head,
        since: result.since,
        messages: result.posts.map(p => ({
          seq: p.seq,
          author: p.author,
          role: p.authorRole,
          kind: p.kind,
          mentions: p.mentions,
          content: p.content,
          timestamp: p.timestamp,
        })),
      }, null, 2)
    },
  }

  ctx.tools.register(swarmTool)
  ctx.tools.register(swarmPostTool)
  ctx.tools.register(swarmReadTool)
  ctx.tools.register(swarmWaitTool)

  const order = typeof ctx.systemPrompt.getSectionOrder === 'function'
    ? ctx.systemPrompt.getSectionOrder('TEAM_POLICY') + 1
    : 650

  ctx.systemPrompt.section({
    name: 'swarm:board',
    order,
    retirement: 'Swarm mode is no longer active in this session.',
    text: ({ agent }) => swarm.buildPromptSection(agent),
  })
}
