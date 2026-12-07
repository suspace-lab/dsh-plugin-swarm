import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '..')

/** Load the built client bundle, apply it against a mock DSH context, and return the injected CSS. */
function installStyles(): string {
  const code = readFileSync(resolve(ROOT, 'lib/client.js'), 'utf8')
  const injected: Array<{ id: string; textContent: string }> = []

  let registered: { id: string; factory: (req: (spec: string) => unknown) => Record<string, unknown> } | undefined
  const document = {
    head: {
      appendChild(element: { id: string; textContent: string }) {
        injected.push(element)
        return element
      },
    },
    getElementById: () => null,
    createElement: (tag: string) => ({ tag, id: '', textContent: '' }),
  }
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(entry: typeof registered) { registered = entry },
      },
    },
    document,
    console,
  }
  vm.runInNewContext(code, sandbox, { filename: 'lib/client.js' })
  expect(registered).toBeDefined()

  const exportsObj = registered!.factory((spec) => {
    if (spec === 'react') return React
    if (spec === 'react/jsx-runtime') return jsxRuntime
    throw new Error(`Unexpected non-platform require in client bundle: ${spec}`)
  })
  const ctx = {
    slots: { inject: (_name: string, fn: () => unknown) => { fn(); return () => undefined }, register: () => () => undefined },
    sidebarRightTabs: { register: () => () => undefined },
    sidebarRight: { openTab() {}, openTabFromTarget() {}, commandTarget() { return undefined }, isExpanded: () => true, toggleExpanded() {} },
    shortcuts: { register: () => () => undefined },
    inject: (_services: readonly string[], cb: (scope: unknown) => void) => { cb(ctx); return () => undefined },
    effect: (cb: () => unknown) => { cb(); return () => undefined },
  }
  ;(exportsObj.apply as (context: unknown) => void)(ctx)

  const style = injected.find(element => element.id === 'dsh-plugin-swarm-styles')
  expect(style).toBeDefined()
  return style!.textContent
}

function rule(css: string, selector: string): string {
  const match = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css)
  expect(match, `missing rule for ${selector}`).not.toBeNull()
  return match![1]!
}

/** Rule body with comments removed, so assertions read declarations only. */
function declarations(body: string): string {
  return body.replace(/\/\*[\s\S]*?\*\//g, '')
}

describe('swarm board scroll containment', () => {
  it('the board fills a bounded parent and is the owner of its only scroller', () => {
    const css = installStyles()
    const root = declarations(rule(css, '.sw-root'))
    expect(root).toMatch(/height:\s*100%/)
    expect(root).toMatch(/min-height:\s*0/)
    expect(root).toMatch(/overflow:\s*hidden/)
    // In conversation.view the host composer floats over the bottom band; keep ours above it.
    const view = declarations(rule(css, '.sw-root[data-sw-variant="view"]'))
    expect(view).toContain('padding-bottom: var(--dsh-composer-height')
  })

  it('the conversation.view body opts into the host composer-overlay contract', () => {
    // Same marker as the built-in Trajectory view: the shell stops scrolling its body and gives
    // the view area a bounded height, so wheel events land on .sw-feed.
    const code = readFileSync(resolve(ROOT, 'lib/client.js'), 'utf8')
    expect(code).toContain('data-conversation-composer-overlay')
  })

  it('the feed never swallows a wheel gesture the ancestor should handle', () => {
    const feed = declarations(rule(installStyles(), '.sw-feed'))
    expect(feed).toContain('overflow-y: auto')
    // A non-scrollable scroll container with `overscroll-behavior: contain` eats the wheel before the
    // conversation scroll body can scroll; that was the "wheel does nothing, drag the scrollbar" bug.
    expect(feed).not.toContain('overscroll-behavior')
  })
})
