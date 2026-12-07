import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '..')

describe('built DSH artifacts & packaging verification', () => {
  it('lib/client.js conforms to window.__ModuleLoader__.load and only requires declared platform modules', () => {
    const code = readFileSync(resolve(ROOT, 'lib/client.js'), 'utf8')
    let registered: { id: string; factory: (req: (spec: string) => unknown) => Record<string, unknown> } | undefined

    const sandbox = {
      window: {
        __ModuleLoader__: {
          load(entry: { id: string; factory: (req: (spec: string) => unknown) => Record<string, unknown> }) {
            registered = entry
          },
        },
      },
      console,
    }

    vm.runInNewContext(code, sandbox, { filename: 'lib/client.js' })
    expect(registered).toBeDefined()
    expect(registered!.id).toBe('dsh-plugin-swarm')

    const requested: string[] = []
    const exportsObj = registered!.factory((spec) => {
      requested.push(spec)
      if (spec === 'react') return React
      if (spec === 'react/jsx-runtime') return jsxRuntime
      throw new Error(`Unexpected non-platform require in client bundle: ${spec}`)
    })

    // Only guaranteed DSH platform modules were required, matching build.mjs clientExternals
    const uniqueRequested = [...new Set(requested)].sort()
    expect(uniqueRequested).toEqual(['react', 'react/jsx-runtime'])
    const buildScript = readFileSync(resolve(ROOT, 'build.mjs'), 'utf8')
    const externalsMatch = /const clientExternals = \[([^\]]*)\]/.exec(buildScript)
    expect(externalsMatch).not.toBeNull()
    const declaredExternals = [...externalsMatch![1]!.matchAll(/'([^']+)'/g)].map(m => m[1]!).sort()
    expect(declaredExternals).toEqual(uniqueRequested)

    expect(typeof exportsObj.apply).toBe('function')
    expect(exportsObj.inject).toEqual(['slots'])

    // Smoke-test client apply() registration against a mock DSH browser context
    const registeredTabs: Array<Record<string, unknown>> = []
    const registeredSlots: Array<Record<string, unknown>> = []
    const registeredShortcuts: Array<Record<string, unknown>> = []
    const registeredLocales: Array<{ ns: string; langs: string[] }> = []
    let openedTarget: unknown = null
    let targetIsCurrent = true

    const mockClientCtx = {
      slots: {
        inject(_name: string, fn: () => unknown) { fn(); return () => undefined },
        register(meta: Record<string, unknown>) { registeredSlots.push(meta); return () => undefined },
      },
      locale: {
        register(ns: string, dicts: Record<string, Record<string, string>>) {
          registeredLocales.push({ ns, langs: Object.keys(dicts).sort() })
          return () => undefined
        },
        bind() { return (k: string) => k },
      },
      sidebarRightTabs: {
        register(def: Record<string, unknown>) { registeredTabs.push(def); return () => undefined },
      },
      sidebarRight: {
        openTab() {},
        openTabFromTarget(_kind: string, target: unknown) { openedTarget = target },
        commandTarget() { return { sessionId: 's1' } },
        isTargetCurrent() { return targetIsCurrent },
        isExpanded: () => true,
        toggleExpanded() {},
      },
      shortcuts: {
        register(def: Record<string, unknown>) { registeredShortcuts.push(def); return () => undefined },
      },
      inject(_services: string[], cb: (ctx: unknown) => void) { cb(mockClientCtx); return () => undefined },
      effect(cb: () => unknown) { cb(); return () => undefined },
    }

    ;(exportsObj.apply as (ctx: unknown) => void)(mockClientCtx)

    // Registers en + zh locale dictionaries
    expect(registeredLocales).toEqual([{ ns: 'swarm', langs: ['en', 'zh'] }])

    // Registers sidebar tab with guide.commandId and no redundant .tab.title slot
    expect(registeredTabs).toHaveLength(1)
    const guide = registeredTabs[0]!.guide as Array<Record<string, unknown>>
    expect(guide[0]!.commandId).toBe('dsh-plugin-swarm.open-board')

    const slotNames = registeredSlots.map(s => s.name)
    expect(slotNames).toContain('conversation.view')
    expect(slotNames).toContain('sidebar.right.pane.tab')
    expect(slotNames).not.toContain('sidebar.right.pane.tab.title')
    for (const slot of registeredSlots) {
      expect(slot.locale).toBe('swarm')
    }

    // Shortcut includes terminal region and guards against stale targets via isTargetCurrent
    expect(registeredShortcuts).toHaveLength(1)
    const sc = registeredShortcuts[0]!
    expect(sc.regions).toEqual(['page', 'editable', 'terminal'])
    const resolveShortcut = sc.resolve as (arg: { target: unknown }) => { status: string; run?: () => void }
    const handled = resolveShortcut({ target: null })
    expect(handled.status).toBe('handled')
    targetIsCurrent = false
    handled.run?.()
    expect(openedTarget).toBeNull()
    targetIsCurrent = true
    handled.run?.()
    expect(openedTarget).toEqual({ sessionId: 's1' })
  })

  it('lib/index.js loads as valid ESM exporting name, inject, and apply', async () => {
    const mod = await import(resolve(ROOT, 'lib/index.js'))
    expect(mod.name).toBe('dsh-plugin-swarm')
    expect(Array.isArray(mod.inject)).toBe(true)
    expect(typeof mod.apply).toBe('function')
  })

  it('package.json files whitelist includes the icon, repair script, and locale manifests referenced in README', () => {
    const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as {
      icon?: string
      files: string[]
      exports: Record<string, string>
      dsh: { client: { inject: string[] } }
    }
    expect(pkg.icon).toBe('./icon.svg')
    expect(pkg.exports['./icon']).toBe('./icon.svg')
    expect(pkg.files).toContain('icon.svg')
    expect(pkg.files).toContain('scripts/repair-session-swarm-events.mjs')
    expect(pkg.files).toContain('locale/*.json')
    expect(pkg.exports['./locale/*.json']).toBe('./locale/*.json')
    expect(pkg.dsh.client.inject).not.toContain('@deepseek-ai/dsh-client-ui-session')

    // All declared runtime/doc files actually exist on disk
    const iconPath = resolve(ROOT, 'icon.svg')
    expect(existsSync(iconPath)).toBe(true)
    const iconSvg = readFileSync(iconPath, 'utf8')
    expect(iconSvg).toContain('<svg')
    expect(iconSvg).toContain('viewBox="0 0 36 36"')
    expect(Buffer.byteLength(iconSvg, 'utf8')).toBeLessThan(256 * 1024)
    expect(existsSync(resolve(ROOT, 'scripts/repair-session-swarm-events.mjs'))).toBe(true)
    expect(existsSync(resolve(ROOT, 'locale/en.json'))).toBe(true)
    expect(existsSync(resolve(ROOT, 'locale/zh.json'))).toBe(true)
    const enMeta = JSON.parse(readFileSync(resolve(ROOT, 'locale/en.json'), 'utf8')) as { meta?: { title?: string; description?: string } }
    const zhMeta = JSON.parse(readFileSync(resolve(ROOT, 'locale/zh.json'), 'utf8')) as { meta?: { title?: string; description?: string } }
    expect(enMeta.meta?.title).toBeTruthy()
    expect(enMeta.meta?.description).toBeTruthy()
    expect(zhMeta.meta?.title).toBeTruthy()
    expect(zhMeta.meta?.description).toBeTruthy()
  })
})
