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
    locale: { register: () => () => undefined, bind: () => (k: string) => k },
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

describe('swarm board scroll containment & DSH theme contract', () => {
  it('the board fills a bounded parent and is the owner of its only scroller', () => {
    const css = installStyles()
    // Second .sw-root block holds layout properties
    const matches = [...css.matchAll(/\.sw-root\s*\{([^}]*)\}/g)].map(m => declarations(m[1]!)).join('\n')
    expect(matches).toMatch(/height:\s*100%/)
    expect(matches).toMatch(/min-height:\s*0/)
    expect(matches).toMatch(/overflow:\s*hidden/)
    // In conversation.view the host composer floats over the bottom band; keep ours above it.
    const view = declarations(rule(css, '.sw-root[data-sw-variant="view"]'))
    expect(view).toContain('padding-bottom: var(--dsh-composer-height')
  })

  it('the conversation.view body opts into the host composer-overlay contract', () => {
    const code = readFileSync(resolve(ROOT, 'lib/client.js'), 'utf8')
    expect(code).toContain('data-conversation-composer-overlay')
  })

  it('the feed never swallows a wheel gesture the ancestor should handle', () => {
    const feed = declarations(rule(installStyles(), '.sw-feed'))
    expect(feed).toContain('overflow-y: auto')
    expect(feed).not.toContain('overscroll-behavior')
  })

  it('the add-worker overlay respects --dsh-composer-height so the host composer never covers Spawn', () => {
    const overlay = declarations(rule(installStyles(), '.sw-overlay'))
    expect(overlay).toContain('inset: 52px 0 var(--dsh-composer-height, 0px) 0')
  })

  it('uses official DSH --dsw-alias-* and font tokens with no undefined --color-*/--font-* names or dead classes', () => {
    const css = installStyles()
    const clean = declarations(css)
    // Uses real DSH theme tokens
    expect(clean).toContain('--dsw-alias-label-primary')
    expect(clean).toContain('--dsw-alias-bg-base')
    expect(clean).toContain('--dsw-alias-bg-overlay')
    expect(clean).toContain('--dsw-alias-border-l1')
    expect(clean).toContain('--dsw-alias-state-business-primary')
    expect(clean).toContain('--dsw-alias-state-success-primary')
    expect(clean).toContain('--dsw-alias-state-warn-primary')
    expect(clean).toContain('--dsw-alias-state-error-primary')
    expect(clean).toContain('--dsw-font-family')
    expect(clean).toContain('--ds-font-family-code')
    // Must not regress to non-existent CSS custom properties or UA Canvas fallback
    expect(clean).not.toMatch(/var\(--color-/)
    expect(clean).not.toMatch(/var\(--font-sans/)
    expect(clean).not.toMatch(/var\(--font-mono/)
    expect(clean).not.toContain('Canvas')
    // No dead compact/btn-sm classes or global :focus-visible override
    expect(clean).not.toContain('.sw-compact')
    expect(clean).not.toContain('.sw-btn-sm')
    expect(clean).not.toMatch(/\.sw-root\s+:focus-visible\s*\{/)
    // No bare hex colors other than #fff foreground fallback
    const hexes = clean.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
    expect(hexes.every(h => h.toLowerCase() === '#fff')).toBe(true)
  })
})
