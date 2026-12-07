/**
 * Client (Browser / Electron Desktop) entry point for `dsh-plugin-swarm`.
 *
 * Registers:
 *  1. Client locale dictionaries (`en` / `zh`) on `ctx.locale` when available.
 *  2. Conversation View tab (`conversation.view`, the Swarm Board next to Chat/Trajectory).
 *  3. Right Sidebar Tab (`kind: 'swarm'`), consuming `useTabInfo` for visibility & refresh shortcut.
 *  4. Optional keyboard shortcut (`Cmd+Shift+M` on macOS) to open the Swarm Board directly.
 */

import React from 'react'
import { en, fallbackTranslate, SWARM_LOCALE_NS, zh, type SwarmTranslate } from './locales.ts'
import { installSwarmStyles } from './styles.ts'
import { SwarmBoardTab, type RefreshShortcutHint } from './SwarmBoardTab.tsx'

export const SWARM_TAB_ID = 'dsh-plugin-swarm'
export const SWARM_TAB_KIND = 'swarm'
export const SWARM_OPEN_COMMAND_ID = 'dsh-plugin-swarm.open-board'

interface TabInfoSnapshot {
  readonly tab?: {
    readonly visible?: boolean
    readonly refreshShortcut?: RefreshShortcutHint
    readonly actions?: {
      bindCommands?(handlers: { readonly refresh?: () => void }): (() => void) | void
    }
  }
}

interface SlotCommonProps {
  readonly sessionId: string
  readonly t?: SwarmTranslate
  readonly useTabInfo?: () => TabInfoSnapshot
  readonly usePanelInfo?: <R>(selector: (info: { readonly activePanelId?: string | null }) => R) => R
}

interface DshClientContext {
  readonly slots?: {
    inject(slotName: string, factory: () => (() => void) | void): () => void
    register(meta: Record<string, unknown>, component: React.ComponentType<any>): () => void
  }
  readonly locale?: {
    register(ns: string, dicts: Record<string, Record<string, string>>): () => void
    bind(ns: string): SwarmTranslate
  }
  readonly sidebarRightTabs?: {
    register(def: Record<string, unknown>): () => void
  }
  readonly sidebarRight?: {
    openTab?(kind: string, sessionId?: string): void
    openTabFromTarget?(kind: string, target: unknown): void
    commandTarget?(element: unknown): unknown
    isTargetCurrent?(target: unknown): boolean
    isExpanded?(): boolean
    toggleExpanded?(): void
  }
  readonly shortcuts?: {
    register(def: Record<string, unknown>): () => void
  }
  inject(services: readonly string[], callback: (ctx: DshClientContext) => void): () => void
  effect(callback: () => (() => void) | void, label?: string): () => void
}

function SwarmTabBody(props: SlotCommonProps): React.ReactElement {
  const tabInfo = props.useTabInfo?.()
  return (
    <SwarmBoardTab
      sessionId={props.sessionId}
      variant="pane"
      visible={tabInfo?.tab?.visible ?? true}
      refreshShortcut={tabInfo?.tab?.refreshShortcut}
      bindCommands={tabInfo?.tab?.actions?.bindCommands}
      t={props.t ?? fallbackTranslate}
    />
  )
}

/** `conversation.view` body: opts into the host composer overlay so the board owns its scroller. */
function SwarmViewBody(props: SlotCommonProps): React.ReactElement {
  const panelVisible = props.usePanelInfo ? props.usePanelInfo(info => info.activePanelId === null) : true
  return (
    <SwarmBoardTab
      sessionId={props.sessionId}
      variant="view"
      visible={panelVisible}
      t={props.t ?? fallbackTranslate}
    />
  )
}

export const inject = ['slots']

export function apply(ctx: DshClientContext): void {
  ctx.effect(() => installSwarmStyles(), 'dsh-plugin-swarm: styles')

  // Bind DSH client locale service when present; falls back cleanly to built-in English copy.
  let translate: SwarmTranslate = fallbackTranslate
  const t: SwarmTranslate = (key, params) => translate(key, params)

  ctx.inject(['locale'], (localeScope) => {
    if (!localeScope.locale) return
    localeScope.effect(
      () => localeScope.locale!.register(SWARM_LOCALE_NS, { en, zh }),
      'dsh-plugin-swarm: locale dictionaries',
    )
    const bound = localeScope.locale.bind(SWARM_LOCALE_NS)
    translate = bound
    localeScope.effect(() => () => { translate = fallbackTranslate }, 'dsh-plugin-swarm: locale reset')
  })

  // 1. Main Conversation View Tab (appears right next to 对话 / 轨迹)
  ctx.effect(() => ctx.slots?.inject('conversation.view', () => ctx.slots!.register(
    {
      name: 'conversation.view',
      id: 'swarm',
      order: 20,
      locale: SWARM_LOCALE_NS,
      label: () => t('view.tab'),
    },
    SwarmViewBody,
  )), 'dsh-plugin-swarm: conversation view')

  // 2. Right Sidebar Tab (compatible with DSH 0.2.2-rc.x and 0.2.3-alpha.x)
  ctx.inject(['sidebarRightTabs', 'sidebarRight', 'slots'], (scope) => {
    scope.effect(() => scope.sidebarRightTabs!.register({
      id: SWARM_TAB_ID,
      kind: SWARM_TAB_KIND,
      priority: 'extension',
      keepMounted: false,
      title: () => t('sidebar.title'),
      guide: [{
        id: 'swarm-board',
        order: 35,
        commandId: SWARM_OPEN_COMMAND_ID,
        title: () => t('sidebar.title'),
        description: () => t('sidebar.guideDesc'),
      }],
    }), 'dsh-plugin-swarm: right sidebar tab type')

    scope.effect(() => scope.slots!.inject('sidebar.right.pane.tab', () => scope.slots!.register(
      {
        name: 'sidebar.right.pane.tab',
        key: SWARM_TAB_ID,
        locale: SWARM_LOCALE_NS,
      },
      SwarmTabBody,
    )), 'dsh-plugin-swarm: right sidebar tab body')

    // Optional keyboard shortcut (Cmd+Shift+M on macOS Desktop)
    scope.inject(['shortcuts'], (sc) => {
      sc.effect(() => sc.shortcuts!.register({
        id: SWARM_OPEN_COMMAND_ID,
        label: () => t('shortcut.openBoard'),
        aliases: ['swarm', 'swarm board'],
        defaults: {
          'desktop:macos': { code: 'KeyM', modifiers: ['primary', 'shift'] },
          'desktop:windows': { code: 'KeyM', modifiers: ['primary', 'shift'] },
          'desktop:linux': { code: 'KeyM', modifiers: ['primary', 'shift'] },
          'web:macos': { code: 'KeyM', modifiers: ['primary', 'shift'] },
          'web:windows': { code: 'KeyM', modifiers: ['primary', 'shift'] },
        },
        regions: ['page', 'editable', 'terminal'],
        modals: [],
        resolve: ({ target }: { target: unknown }) => {
          const resolved = scope.sidebarRight?.commandTarget?.(target)
          if (!resolved) return { status: 'blocked', reason: t('shortcut.noSession') }
          return {
            status: 'handled',
            run: () => {
              if (scope.sidebarRight?.isTargetCurrent && !scope.sidebarRight.isTargetCurrent(resolved)) return
              scope.sidebarRight?.openTabFromTarget?.(SWARM_TAB_KIND, resolved)
            },
          }
        },
      }), 'dsh-plugin-swarm: shortcut')
    })
  })
}
