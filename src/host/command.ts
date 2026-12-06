/**
 * Registers the `/swarm` slash command in DeepSeek Harness chat input.
 *
 * Usage:
 *   /swarm                     -> activate Swarm and show status
 *   /swarm status              -> inspect live roster & capacity
 *   /swarm title <name>        -> set the Swarm title
 *   /swarm <goal / task...>    -> activate Swarm and instruct coordinator to orchestrate workers
 */

import { randomUUID } from 'node:crypto'
import type { DshHostContext } from '../shared/types.ts'
import type { SwarmService } from './service.ts'

export function registerSwarmCommand(ctx: DshHostContext, swarm: SwarmService): void {
  ctx.inject(['commands'], (commandCtx) => {
    const commands = commandCtx.get<DshHostContext['commands']>('commands')
    if (!commands) return

    commands.register({
      definitionId: 'dsh-plugin-swarm/swarm',
      name: 'swarm',
      description: 'Start or manage a multi-agent Swarm on a shared message board',
      input: { hint: '[status | title <name> | <task to orchestrate>]', attachments: true },
      handler: async ({ agent, rawInput, attachments }) => {
        const root = swarm.rootOf(agent)
        const input = rawInput.trim()

        if (input === '' && attachments.length === 0) {
          const view = await swarm.activate(root)
          return {
            kind: 'success',
            text: `Swarm "${view.title}" active (${view.liveWorkers}/${view.maxLiveWorkers} live workers). `
              + 'Open the Swarm tab in the right sidebar to inspect the shared message board.',
          }
        }

        if (input === 'status') {
          const view = await swarm.getView(root)
          if (!view.active) {
            return { kind: 'success', text: 'Swarm is not active in this session yet. Run `/swarm <goal>` to start one.' }
          }
          const lines = view.members.map(m =>
            `- @${m.name} (${m.role}) [${m.state}] model=${m.modelLabel} workspace=${m.workspaceMode}${m.gitBranch ? ` (${m.gitBranch})` : ''} unread=${m.unread}`,
          )
          const stallLine = view.stallWarning ? `\nWarning: ${view.stallWarning}` : ''
          return {
            kind: 'success',
            text: `Swarm "${view.title}" — ${view.liveWorkers}/${view.maxLiveWorkers} live workers (head #${view.head}, ${view.totalPosts} posts):\n${lines.join('\n')}${stallLine}`,
          }
        }

        if (input.startsWith('title ')) {
          const newTitle = input.slice('title '.length).trim()
          if (!newTitle) return { kind: 'error', text: 'Usage: /swarm title <new title>' }
          const view = await swarm.setTitle(root, newTitle, true)
          return { kind: 'success', text: `Swarm renamed to "${view.title}".` }
        }

        // Activate swarm and hand the user's goal to the coordinator.
        const view = await swarm.activate(root)
        const kickOff = [
          `[Swarm Mode Activated — "${view.title}"]`,
          'The user invoked `/swarm` with the following goal. Act as `@coordinator`:',
          '1. Set a concise swarm title with `swarm({ action: "title", title: "..." })`.',
          '2. Spawn focused workers with `swarm({ action: "add", name, brief, workspace: "share"|"inherit", ... })` (note: `share` starts from `HEAD`).',
          '3. Coordinate through the shared board using `swarm_post` with `@mentions` (or shard group prefixes like `@coder`), read full history with `swarm_read({ since })`, and block for replies with `swarm_wait({ since })` instead of polling.',
          '',
          `User goal:\n${input}`,
        ].join('\n')

        if (typeof root.steer === 'function') {
          root.steer({
            id: randomUUID(),
            role: 'user',
            content: [
              ...attachments,
              { type: 'text', text: kickOff },
            ],
            source: { kind: 'user' },
          })
        }

        return {
          kind: 'success',
          text: `Swarm "${view.title}" started. Coordinator is planning and dispatching workers.`,
        }
      },
    })
  })
}
