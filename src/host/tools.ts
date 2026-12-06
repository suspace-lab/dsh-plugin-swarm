/**
 * Model-facing Swarm tools (`swarm` and `swarm_post`) and dynamic system prompt injection.
 */

import type {
  DshAgent,
  DshHostContext,
  DshToolDefinition,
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

export function registerSwarmTools(ctx: DshHostContext, swarm: SwarmService): void {
  const swarmTool: DshToolDefinition = {
    name: 'swarm',
    environment: 'independent',
    description:
      'Manage the multi-agent Swarm on the shared message board. '
      + 'Actions: '
      + '`add` spawns one or more workers (single `name`, homogeneous `n`, or sharded `tasks[]`) and posts `brief` publicly as an @mention; '
      + 'pass `workspace: "share"` for an isolated git worktree, `"branch"` for an isolated clone, or omit (`"inherit"`) for read-only work; '
      + 'pass `fork: "<member>"` (or `"coordinator"`) to inherit that member\'s conversation history; '
      + 'pass `model` to pin a specific provider/model (defaults to your current model); '
      + '`status` lists every member, its model, workspace, and live state (`working`, `waiting`, `stopped`, `killed`); '
      + '`models` lists available LLM routes (`all: true` for full catalog); '
      + '`model` hot-switches a waiting worker (or yourself) to another model while preserving conversation history; '
      + '`kill` permanently destroys a worker and deletes its `share`/`branch` workspace (land/merge work first!); '
      + '`title` names the swarm for the UI (coordinator only).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'models', 'add', 'model', 'kill', 'title'],
          description: 'Lifecycle action to perform.',
        },
        name: {
          type: 'string',
          description: 'Worker roster name (lowercase a-z, 0-9, -, _, max 24 chars) for add, model, or kill.',
        },
        brief: {
          type: 'string',
          description: 'Public assignment posted on the board for `add`: what the worker owns and what done looks like.',
        },
        model: {
          type: 'string',
          description: 'Model route (`provider/model`, model id, or display name) for `add` or `model`.',
        },
        workspace: {
          type: 'string',
          enum: ['inherit', 'share', 'branch'],
          description: 'Workspace mode for `add`: inherit (shared cwd), share (git worktree), branch (isolated clone).',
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
          return JSON.stringify({
            active: view.active,
            title: view.title,
            capacity: `${view.liveWorkers}/${view.maxLiveWorkers} live workers`,
            members: view.members.map(m => ({
              name: m.name,
              role: m.role,
              state: m.state,
              model: m.modelLabel,
              workspace: m.workspaceMode,
              ...(m.gitBranch ? { branch: m.gitBranch } : {}),
              workspacePath: m.workspacePath,
              ...(m.spawnedBy ? { spawnedBy: m.spawnedBy } : {}),
              backend: m.backend,
            })),
            recentPosts: view.posts.slice(-10).map(p => ({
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

        case 'kill': {
          const name = asString(args.name)
          if (!name) throw new Error('`name` is required for action="kill".')
          const { killed, cleanedWorkspace, view } = await swarm.killWorker(caller, name)
          return `Permanently killed @${killed}${cleanedWorkspace ? ' and removed its isolated workspace' : ''}. Live workers: ${view.liveWorkers}/${view.maxLiveWorkers}.`
        }

        default:
          throw new Error(`Unknown swarm action ${JSON.stringify(action)}. Expected: status, models, add, model, kill, title.`)
      }
    },
  }

  const swarmPostTool: DshToolDefinition = {
    name: 'swarm_post',
    environment: 'independent',
    description:
      'Post a public message to the Swarm shared message board. '
      + 'Include `@<member>` (e.g. `@coordinator`, `@worker-1`, or `@all`) to wake sleeping/stopped members or steer active ones.',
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

  ctx.tools.register(swarmTool)
  ctx.tools.register(swarmPostTool)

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
