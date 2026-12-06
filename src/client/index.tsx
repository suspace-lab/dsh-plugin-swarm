/**
 * Client (Browser / Electron Desktop) entry point for `dsh-plugin-swarm`.
 *
 * Registers:
 *  1. Right Sidebar Tab (`kind: 'swarm'`) — works on both DSH 0.2.2-rc.x and 0.2.3-alpha.x.
 *  2. Compact Session Panel section (`conversation.session.panel.section`) — activates on DSH >= 0.2.3.
 *  3. Optional keyboard shortcut (`Cmd+Shift+M` on macOS) to open the Swarm Board directly.
 */

import React from 'react'
import { installSwarmStyles } from './styles.ts'
import { SwarmBoardTab } from './SwarmBoardTab.tsx'
import { SwarmPanelSection } from './SwarmPanel.tsx'

export const SWARM_TAB_ID = 'dsh-plugin-swarm'
export const SWARM_TAB_KIND = 'swarm'

interface DshClientContext {
  readonly slots?: {
    inject(slotName: string, factory: () => (() => void) | void): () => void
    register(meta: Record<string, unknown>, component: React.ComponentType<any>): () => void
  }
  readonly sidebarRightTabs?: {
    register(def: Record<string, unknown>): () => void
  }
  readonly sidebarRight?: {
    openTab?(kind: string, sessionId?: string): void
    openTabFromTarget?(kind: string, target: unknown): void
    commandTarget?(element: unknown): unknown
    isExpanded?(): boolean
    toggleExpanded?(): void
  }
  readonly shortcuts?: {
    register(def: Record<string, unknown>): () => void
  }
  inject(services: readonly string[], callback: (ctx: DshClientContext) => void): () => void
  effect(callback: () => (() => void) | void, label?: string): () => void
}

function SwarmTabTitle(): React.ReactElement {
  return <span>Swarm Board</span>
}

function SwarmTabBody(props: { readonly sessionId: string }): React.ReactElement {
  return <SwarmBoardTab sessionId={props.sessionId} />
}

export const inject = ['slots']

export function apply(ctx: DshClientContext): void {
  ctx.effect(() => installSwarmStyles(), 'dsh-plugin-swarm: styles')

  // 1. Main Conversation View Tab (appears right next to 对话 / 轨迹)
  ctx.slots?.inject('conversation.view', () => ctx.slots!.register(
    {
      name: 'conversation.view',
      id: 'swarm',
      order: 20,
      label: () => 'Swarm',
    },
    SwarmTabBody,
  ))

  let openSwarmBoardForSession: ((sessionId: string) => void) | undefined

  // 2. Right Sidebar Tab (compatible with DSH 0.2.2-rc.x and 0.2.3-alpha.x)
  ctx.inject(['sidebarRightTabs', 'sidebarRight', 'slots'], (scope) => {
    openSwarmBoardForSession = (sessionId: string) => {
      if (scope.sidebarRight?.isExpanded && !scope.sidebarRight.isExpanded()) {
        scope.sidebarRight.toggleExpanded?.()
      }
      scope.sidebarRight?.openTab?.(SWARM_TAB_KIND, sessionId)
    }

    scope.effect(() => scope.sidebarRightTabs!.register({
      id: SWARM_TAB_ID,
      kind: SWARM_TAB_KIND,
      priority: 'extension',
      keepMounted: false,
      title: () => 'Swarm Board',
      guide: [{
        id: 'swarm-board',
        order: 35,
        title: () => 'Swarm Board',
        description: () => 'Shared message board, worker roster & git worktrees',
      }],
    }), 'dsh-plugin-swarm: right sidebar tab type')

    scope.effect(() => scope.slots!.inject('sidebar.right.pane.tab', () => scope.slots!.register(
      {
        name: 'sidebar.right.pane.tab',
        key: SWARM_TAB_ID,
      },
      SwarmTabBody,
    )), 'dsh-plugin-swarm: right sidebar tab body')

    scope.effect(() => scope.slots!.inject('sidebar.right.pane.tab.title', () => scope.slots!.register(
      {
        name: 'sidebar.right.pane.tab.title',
        key: SWARM_TAB_ID,
      },
      SwarmTabTitle,
    )), 'dsh-plugin-swarm: right sidebar tab title')

    // Optional keyboard shortcut (Cmd+Shift+M on macOS Desktop)
    scope.inject(['shortcuts'], (sc) => {
      sc.effect(() => sc.shortcuts!.register({
        id: 'dsh-plugin-swarm.open-board',
        label: () => 'Open Swarm Board',
        aliases: ['swarm', 'swarm board'],
        defaults: {
          'desktop:macos': { code: 'KeyM', modifiers: ['primary', 'shift'] },
          'desktop:windows': { code: 'KeyM', modifiers: ['primary', 'shift'] },
          'desktop:linux': { code: 'KeyM', modifiers: ['primary', 'shift'] },
          'web:macos': { code: 'KeyM', modifiers: ['primary', 'shift'] },
          'web:windows': { code: 'KeyM', modifiers: ['primary', 'shift'] },
        },
        regions: ['page', 'editable'],
        modals: [],
        resolve: ({ target }: { target: unknown }) => {
          const resolved = scope.sidebarRight?.commandTarget?.(target)
          if (!resolved) return { status: 'blocked', reason: 'No active session' }
          return {
            status: 'handled',
            run: () => {
              scope.sidebarRight?.openTabFromTarget?.(SWARM_TAB_KIND, resolved)
            },
          }
        },
      }), 'dsh-plugin-swarm: shortcut')
    })
  })

  // 2. Compact Session Panel Section (auto-activates on DSH >= 0.2.3-alpha)
  ctx.slots?.inject('conversation.session.panel.section', () => ctx.slots!.register(
    {
      name: 'conversation.session.panel.section',
      id: 'dsh-plugin-swarm',
      order: 240,
      label: () => 'Swarm',
    },
    (props: { readonly sessionId: string; readonly useProjection?: (key: string) => any }) => (
      <SwarmPanelSection
        sessionId={props.sessionId}
        useProjection={props.useProjection}
        onOpenBoard={openSwarmBoardForSession}
      />
    ),
  ))
}
