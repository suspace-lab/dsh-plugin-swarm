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
    description:
      'Manage the multi-agent Swarm on the shared message board. '
      + 'ONLY call this tool when the user explicitly invoked `/swarm`, explicitly asked for a multi-agent swarm, or this session already has an active swarm. NEVER start or inspect a swarm on your own. '
      + 'Actions: '
      + '`add` spawns one or more workers (single `name`, homogeneous `n`, or sharded `tasks[]`) and posts `brief` publicly as an @mention; a worker starts fresh and sees nothing of this conversation unless `fork` is set, so `brief` must state what it owns, must not touch, and what done looks like; '
      + 'pass `workspace: "share"` for authors editing/building in parallel (isolated git worktree starting from `HEAD`; uncommitted working-tree edits are not copied), `"branch"` for an isolated clone, or omit (`"inherit"`) for readers and verifiers; '
      + 'pass `fork: "<member>"` (or `"coordinator"`) to inherit that member\'s conversation history; '
      + 'leave `model` unset to run on your own model unless the user asks for another; '
      + '`status` lists every member, its model, workspace, cursors (`lastReadSeq`, `unread`), live state (`working`, `waiting`, `stopped`, `killed`), health (`phase`, `lastError`, `doneSeq`), reclaimable slots, and any stall warning (optionally pass `since` to inspect board posts after `#since`); '
      + '`models` lists available LLM routes (`all: true` for full catalog); '
      + '`model` hot-switches a waiting worker (or yourself) to another model while preserving conversation history — use when a member hits quota/capacity/model issues or the user asks (state `reason`), never `kill` and `add` instead; '
      + '`resume` revives a `stopped`, `failed`, or idle worker in place (0 extra slots, keeping its session and workspace; optionally pass `message` or `model`); '
      + '`replace` atomically retires a live worker (typically `failed`/`stopped`) and spawns a fresh replacement (auto-named `<name>-2` or `new_name`) with board handover and inherited `share`/`branch` workspace by default (`preserve_workspace: true`) at **0 net slots** (works even at full worker capacity); '
      + '`kill` permanently retires one or more workers (`name` or shard group prefix like `coder`, batch `names[]`, or `filter: "done" | "failed" | "stopped"`) to free worker slots and delete isolated workspaces (protects dirty/unmerged `share`/`branch` worktrees unless `force: true`; land/merge first; keep `waiting` workers if more follow-up work is coming, but proactively `kill` finished `[done]` or unneeded failed workers so slots never fill up; killing a worker does NOT kill helpers it added; killed names cannot be reused); '
      + '`title` names the swarm for the UI (coordinator only).',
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
          description: 'Worker roster name (lowercase a-z, 0-9, -, _, max 24 chars) for add, model, resume, replace, or kill.',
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
          description: 'Public assignment posted on the board for `add` (or optional updated assignment for `replace`).',
        },
        message: {
          type: 'string',
          description: 'Optional recovery instruction for `resume` (defaults to an automatic continuation prompt with error/workspace context).',
        },
        model: {
          type: 'string',
          description: 'Model route (`provider/model`, model id, or display name) for `add`, `model`, `resume`, or `replace`.',
        },
        workspace: {
          type: 'string',
          enum: ['inherit', 'share', 'branch'],
          description: 'Workspace mode for `add`: inherit (shared cwd), share (git worktree), branch (isolated clone).',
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
          description: 'For `kill`: force-delete isolated workspaces even if they have uncommitted changes or unmerged commits (default false).',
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
          description: 'Optional DSH subagent backend provider (default `spawn`, or `fork`, `codex`, `claude-code`, `acp`).',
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
          return `Spawned ${spawned.length} worker(s) (${view.liveWorkers}/${view.maxLiveWorkers} live):\n${summary}`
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
    description:
      'Post a public message to the Swarm shared message board. '
      + '`@<member>` is a wakeup doorbell, never a CC (every @mention wakes that agent and costs it a turn). '
      + 'Include `@<member>` (exact name like `@coordinator`, `@worker-1`, shard group prefix like `@coder` for `coder-1..k`, or `@all` only for genuine swarm-wide rules/decisions, not routine status) to wake sleeping/waiting members or steer active ones.',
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
    description:
      'Read messages from the full append-only Swarm message board, oldest first, and advance your `lastReadSeq` cursor. '
      + 'Pass `since` to read only messages posted after a sequence number, or `seqs` to read specific `#seq` references (ignoring `since` and `limit`). '
      + 'Without `since` or `seqs`, returns the most recent messages.',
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
    description:
      'Block the current turn until another swarm member posts a relevant message after `since` (instead of polling `swarm({ action: "status" })`). '
      + 'If a matching post already arrived after `since`, returns immediately (`wait_check` prevents lost wakeups). '
      + 'Pass the highest `#seq` you have actually seen as `since` (not the board head) so messages posted while you were working are not missed. '
      + 'Note: in DSH this tool holds the current turn open until woken or interrupted.',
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
