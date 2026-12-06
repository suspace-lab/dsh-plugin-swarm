import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(import.meta.dirname, '..')

describe('built DSH artifacts verification', () => {
  it('lib/client.js conforms to window.__ModuleLoader__.load and only requires DSH platform modules', () => {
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

    // Only guaranteed DSH platform modules were required
    expect(requested.every(s => s === 'react' || s === 'react/jsx-runtime')).toBe(true)
    expect(typeof exportsObj.apply).toBe('function')
    expect(exportsObj.inject).toEqual(['slots'])

    // Smoke-test client apply() registration against a mock DSH browser context
    const registeredTabs: unknown[] = []
    const registeredSlots: string[] = []
    const registeredShortcuts: unknown[] = []
    const mockClientCtx = {
      slots: {
        inject(_name: string, fn: () => unknown) { fn(); return () => undefined },
        register(meta: { name: string }) { registeredSlots.push(meta.name); return () => undefined },
      },
      sidebarRightTabs: {
        register(def: unknown) { registeredTabs.push(def); return () => undefined },
      },
      sidebarRight: {
        openTab() {},
        openTabFromTarget() {},
        commandTarget() { return { sessionId: 's1' } },
        isExpanded: () => true,
        toggleExpanded() {},
      },
      shortcuts: {
        register(def: unknown) { registeredShortcuts.push(def); return () => undefined },
      },
      inject(_services: string[], cb: (ctx: unknown) => void) { cb(mockClientCtx); return () => undefined },
      effect(cb: () => unknown) { cb(); return () => undefined },
    }

    ;(exportsObj.apply as (ctx: unknown) => void)(mockClientCtx)
    expect(registeredTabs).toHaveLength(1)
    expect(registeredSlots).toContain('conversation.view')
    expect(registeredSlots).toContain('sidebar.right.pane.tab')
    expect(registeredSlots).toContain('sidebar.right.pane.tab.title')
    expect(registeredSlots).toContain('conversation.session.panel.section')
    expect(registeredShortcuts).toHaveLength(1)
  })

  it('lib/index.js loads as valid ESM exporting name, inject, and apply', async () => {
    const mod = await import(resolve(ROOT, 'lib/index.js'))
    expect(mod.name).toBe('dsh-plugin-swarm')
    expect(Array.isArray(mod.inject)).toBe(true)
    expect(typeof mod.apply).toBe('function')
  })
})
