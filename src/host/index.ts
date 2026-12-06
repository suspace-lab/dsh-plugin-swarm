/**
 * Host entry point for `dsh-plugin-swarm`.
 *
 * Composes:
 *  - Durable Session projection (`swarm`) persisted in the root session log
 *  - `SwarmService` orchestrator over `ctx.subagents` + Git worktree/clone isolation
 *  - `swarm` and `swarm_post` tools + dynamic system prompt section
 *  - `/swarm` slash command (optional, activates when `commands` is present)
 *  - Desktop & WebUI Fetch routes (`/api/swarm.state`, `/api/swarm.action`)
 */

import type { DshHostContext, SwarmPluginConfig } from '../shared/types.ts'
import { registerSwarmCommand } from './command.ts'
import { registerSwarmRoutes } from './routes.ts'
import { SwarmService } from './service.ts'
import { registerSwarmTools } from './tools.ts'

export const name = 'dsh-plugin-swarm'
export const inject = [
  'agents',
  'sessions',
  'sessionProjections',
  'subagents',
  'tools',
  'systemPrompt',
]

export { SwarmService } from './service.ts'
export * from '../shared/types.ts'
export * from '../shared/names.ts'
export * from './projection.ts'
export * from './workspace.ts'

export async function apply(ctx: DshHostContext, config: SwarmPluginConfig = {}): Promise<void> {
  const swarm = new SwarmService(ctx, config)
  await swarm.init()

  if (typeof ctx.provide === 'function') {
    ctx.provide('swarm', swarm)
  }

  registerSwarmTools(ctx, swarm)
  registerSwarmCommand(ctx, swarm)
  registerSwarmRoutes(ctx, swarm)
}
