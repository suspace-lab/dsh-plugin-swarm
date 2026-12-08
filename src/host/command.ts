/**
 * Registers the `/swarm` slash command in DeepSeek Harness chat input.
 *
 * Usage:
 *   /swarm                       -> activate Swarm and show status
 *   /swarm status                -> inspect live roster & capacity
 *   /swarm title <name>          -> set the Swarm title
 *   /swarm cleanup [--force]     -> remove clean orphaned worktrees/clones for this session
 *   /swarm <goal / task...>      -> activate Swarm and instruct coordinator to orchestrate workers
 */

import { randomUUID } from 'node:crypto'
import type { DshHostContext } from '../shared/types.ts'
import type { SwarmService } from './service.ts'

export function registerSwarmCommand(ctx: DshHostContext, swarm: SwarmService): void {
  ctx.inject(['commands'], (commandCtx) => {
    const commands = commandCtx.get<DshHostContext['commands']>('commands')
    if (!commands) return

    commandCtx.effect(() => commands.register({
      definitionId: 'dsh-plugin-swarm/swarm',
      name: 'swarm',
      description: 'Start or manage a multi-agent Swarm on a shared message board',
      input: { hint: '[status | title <name> | cleanup [--force] | <task to orchestrate>]', attachments: true },
      recordInput: false,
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
          if (attachments.length > 0) {
            return { kind: 'error', text: '`/swarm status` does not accept attachments.' }
          }
          const view = await swarm.getView(root)
          if (!view.active) {
            return { kind: 'success', text: 'Swarm is not active in this session yet. Run `/swarm <goal>` to start one.' }
          }
          const lines = view.members.map(m => {
            const flags: string[] = []
            if (m.isolated) flags.push('isolated')
            if (m.readOnly) flags.push('read-only')
            if (m.phase === 'failed') flags.push(`failed${m.lastError ? `: ${m.lastError.slice(0, 80)}` : ''}`)
            if (m.doneSeq !== undefined && m.state !== 'working') flags.push(`done@#${m.doneSeq}`)
            const flagStr = flags.length > 0 ? ` (${flags.join(', ')})` : ''
            const effortStr = m.reasoningEffort ? ` effort=${m.reasoningEffort}` : ''
            return `- @${m.name} (${m.role}) [${m.state}]${flagStr} model=${m.modelLabel}${effortStr} workspace=${m.workspaceMode}${m.gitBranch ? ` (${m.gitBranch})` : ''} unread=${m.unread}`
          })
          const durableLine = view.durable === false ? '\nWarning: Storage domain unavailable — swarm state is in-memory only.' : ''
          const stallLine = view.stallWarning ? `\nWarning: ${view.stallWarning}` : ''
          return {
            kind: 'success',
            text: `Swarm "${view.title}" — ${view.liveWorkers}/${view.maxLiveWorkers} live workers (head #${view.head}, ${view.totalPosts} posts):\n${lines.join('\n')}${durableLine}${stallLine}`,
          }
        }

        if (input === 'cleanup' || input === 'cleanup --force') {
          if (attachments.length > 0) {
            return { kind: 'error', text: '`/swarm cleanup` does not accept attachments.' }
          }
          const force = input === 'cleanup --force'
          const result = await swarm.cleanupOrphanWorkspaces(root, { force })
          if (result.removed.length === 0 && result.skipped.length === 0 && result.failed.length === 0) {
            return { kind: 'success', text: 'No orphaned swarm workspaces found for this session.' }
          }
          const parts: string[] = []
          if (result.removed.length > 0) {
            parts.push(`Removed ${result.removed.length} orphaned workspace(s).`)
          }
          if (result.skipped.length > 0) {
            const detail = result.skipped
              .map(s => `${s.path}${s.branch ? ` [${s.branch}]` : ''} (${s.reason})`)
              .join('; ')
            parts.push(
              `Skipped ${result.skipped.length} workspace(s) with unlanded work: ${detail}. `
              + 'Land/merge changes first, or run `/swarm cleanup --force` to permanently discard them.',
            )
          }
          if (result.failed.length > 0) {
            parts.push(`Failed to remove ${result.failed.length}: ${result.failed.join(', ')}`)
          }
          return { kind: result.failed.length > 0 ? 'error' : 'success', text: parts.join(' ') }
        }

        if (input === 'title' || input.startsWith('title ')) {
          if (attachments.length > 0) {
            return { kind: 'error', text: '`/swarm title` does not accept attachments.' }
          }
          const newTitle = input.slice('title'.length).trim()
          if (!newTitle) return { kind: 'error', text: 'Usage: /swarm title <new title>' }
          const view = await swarm.setTitle(root, newTitle, true)
          return { kind: 'success', text: `Swarm renamed to "${view.title}".` }
        }

        // Activate swarm and hand the user's goal to the coordinator.
        const view = await swarm.activate(root)
        swarm.markGoalActive?.(root)
        const kickOff = [
          `[Swarm Mode Activated — "${view.title}"]`,
          'You are `@coordinator`. Follow the Coordinator Playbook in your system prompt and launch this swarm immediately:',
          '1. Do NOT implement the task yourself — only run 1–2 quick read-only lookups if needed to plan a clean, non-overlapping split (stay lean: usually 2–4 workers; pair authors with a read-only verifier).',
          '2. Set a concise swarm title with `swarm({ action: "title", title: "..." })` (you may call `title` and `add` in the same step).',
          '3. You MUST spawn workers in this turn with `swarm({ action: "add", name, brief, workspace: "share"|"inherit" })` (`"share"` for parallel authors, `"inherit"` for readers/verifiers). Every `brief` must be self-contained (owned files, do-not-touch boundaries, key context, and done criteria requiring `@coordinator [done] <summary>`). Leave `model` and `provider` unset unless the user explicitly asked.',
          '4. Do NOT end your turn with a plan, progress note, or confirmation request before spawning at least one worker — if you end your turn with 0 working workers, nothing will wake you up and the swarm will stall. Only after spawning workers should you either wait via `swarm_wait({ since: <board head from add> })` or briefly reply to the user and end your turn (worker `@coordinator` posts will wake you automatically).',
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
    }), 'dsh-plugin-swarm: /swarm command')
  })
}
