/**
 * Registers the `/swarm` slash command in DeepSeek Harness chat input.
 *
 * Usage:
 *   /swarm                     -> activate Swarm and show status
 *   /swarm status              -> inspect live roster & capacity
 *   /swarm title <name>        -> set the Swarm title
 *   /swarm cleanup             -> remove orphaned worktrees/clones for this session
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
      input: { hint: '[status | title <name> | cleanup | <task to orchestrate>]', attachments: true },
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
          const lines = view.members.map(m => {
            const flags: string[] = []
            if (m.phase === 'failed') flags.push(`failed${m.lastError ? `: ${m.lastError.slice(0, 80)}` : ''}`)
            if (m.doneSeq !== undefined && m.state !== 'working') flags.push(`done@#${m.doneSeq}`)
            const flagStr = flags.length > 0 ? ` (${flags.join(', ')})` : ''
            return `- @${m.name} (${m.role}) [${m.state}]${flagStr} model=${m.modelLabel} workspace=${m.workspaceMode}${m.gitBranch ? ` (${m.gitBranch})` : ''} unread=${m.unread}`
          })
          const stallLine = view.stallWarning ? `\nWarning: ${view.stallWarning}` : ''
          return {
            kind: 'success',
            text: `Swarm "${view.title}" — ${view.liveWorkers}/${view.maxLiveWorkers} live workers (head #${view.head}, ${view.totalPosts} posts):\n${lines.join('\n')}${stallLine}`,
          }
        }

        if (input === 'cleanup') {
          const result = await swarm.cleanupOrphanWorkspaces(root)
          if (result.removed.length === 0 && result.failed.length === 0) {
            return { kind: 'success', text: 'No orphaned swarm workspaces found for this session.' }
          }
          const parts: string[] = []
          if (result.removed.length > 0) {
            parts.push(`Removed ${result.removed.length} orphaned workspace(s).`)
          }
          if (result.failed.length > 0) {
            parts.push(`Failed to remove ${result.failed.length}: ${result.failed.join(', ')}`)
          }
          return { kind: result.failed.length > 0 ? 'error' : 'success', text: parts.join(' ') }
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
          '1. **Do not do the technical work yourself**: delegate coding, investigations, builds/tests, and review fixes to workers. Your job is to split work, review results, decide next steps, and keep your own turns short so you stay responsive to the user.',
          '2. **Size & split cleanly**: divide into non-overlapping pieces (never two authors editing the same file), stay lean, name workers for their job (`parser`, `verifier`, `docs` — never `agent-1`), and pair every 2–4 authors with a read-only verifier (`workspace: "inherit"`) that reports issues rather than editing files itself.',
          '3. **Name & launch**: set a concise title with `swarm({ action: "title", title: "..." })`, then spawn workers with `swarm({ action: "add", name, brief, workspace: "share"|"inherit", ... })`. Every `brief` is public and self-contained (a fresh worker sees nothing of this conversation): state what it owns, must not touch, and what done looks like (instruct workers to begin final completion posts with `[done]` after `@mention`). Use `workspace: "share"` for parallel authors (starts from `HEAD`; uncommitted edits are not copied) and leave `model` unset unless the user asked for a specific model.',
          '4. **Coordinate & finish**: use `swarm_post` with `@mentions` as a wakeup doorbell (not a CC — peer-to-peer handoffs tag only the next peer; tag `@coordinator` on deliverables/blockers), cite earlier posts by `#seq` instead of copy-pasting, use `swarm_read({ since })` and `swarm_wait({ since })` instead of polling, recover `stopped`/`failed` workers with `resume` or `replace` (0 net slots, preserves workspace), land/merge finished `[done]` workers and proactively `kill` (or `kill` with `filter: "done" | "failed"`) to keep slots free, and post `[done] <summary>` (no `@`) before reporting the finished job to the user.',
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
