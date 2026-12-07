import { describe, expect, it, vi } from 'vitest'
import type { DshHostContext, SwarmStateSnapshot } from '../src/shared/types.ts'
import { SWARM_DOMAIN_SPEC, SwarmStore, type SwarmStorageDomain } from '../src/host/store.ts'
import { emptySwarmState } from '../src/host/state.ts'

function fakeStorageDomain() {
  const records = new Map<string, SwarmStateSnapshot>()
  const puts: string[] = []
  const table = {
    get: (key: string) => records.get(key),
    entries: () => records.entries(),
    put: async (key: string, value: SwarmStateSnapshot) => {
      puts.push(key)
      records.set(key, value)
    },
  }
  const storage: SwarmStorageDomain = {
    open: vi.fn(async (spec: unknown) => {
      expect(spec).toBe(SWARM_DOMAIN_SPEC)
      return {
        table: () => table,
        close: vi.fn(async () => undefined),
      }
    }),
  }
  const ctx = {
    get: (name: string) => (name === 'storageDomain' ? storage : undefined),
  } as unknown as DshHostContext
  return { ctx, records, puts, storage }
}

function memoryHost() {
  return {
    get: () => undefined,
  } as unknown as DshHostContext
}

describe('SwarmStore', () => {
  it('keeps working in memory when no storage domain service is mounted', async () => {
    const store = new SwarmStore(3)
    await store.open(memoryHost())
    store.update('root-1', state => ({ ...state, active: true, title: 'Memory swarm' }))
    expect(store.get('root-1').active).toBe(true)
    expect(store.get('root-1').title).toBe('Memory swarm')
    // Another root keeps its own inert snapshot.
    expect(store.get('root-2')).toEqual(emptySwarmState(3))
    await store.close()
  })

  it('declares a versioned domain and restores records when a new store opens it', async () => {
    const { ctx, records, puts } = fakeStorageDomain()
    expect(SWARM_DOMAIN_SPEC.name).toBe('dsh_plugin_swarm')
    expect(SWARM_DOMAIN_SPEC.version).toBe(1)
    expect(SWARM_DOMAIN_SPEC.layout).toBe('per-record')

    const store = new SwarmStore(2)
    await store.open(ctx)
    store.update('root-1', state => ({ ...state, active: true, title: 'Durable swarm' }))
    await Promise.resolve()
    expect(puts).toContain('root-1')

    // Simulate a restart: the domain hands back the persisted record.
    expect(records.get('root-1')?.title).toBe('Durable swarm')
    const restarted = new SwarmStore(2)
    await restarted.open(ctx)
    expect(restarted.get('root-1').active).toBe(true)
    expect(restarted.get('root-1').title).toBe('Durable swarm')
  })

  it('does not write when a transition returns the same snapshot', async () => {
    const { ctx, puts } = fakeStorageDomain()
    const store = new SwarmStore(2)
    await store.open(ctx)
    store.update('root-1', state => state)
    expect(puts).toHaveLength(0)
  })

  it('falls back to memory when the domain refuses to open', async () => {
    const storage: SwarmStorageDomain = {
      open: async () => { throw new Error('already-open') },
    }
    const ctx = { get: () => storage } as unknown as DshHostContext
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const store = new SwarmStore(2)
      await store.open(ctx)
      store.update('root-1', state => ({ ...state, active: true }))
      expect(store.get('root-1').active).toBe(true)
      expect(warn).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('drains in-flight writes before closing the domain', async () => {
    const events: string[] = []
    let releasePut!: () => void
    const putGate = new Promise<void>((resolve) => { releasePut = resolve })
    const table = {
      get: () => undefined,
      entries: () => [][Symbol.iterator]() as IterableIterator<[string, SwarmStateSnapshot]>,
      put: async (key: string) => {
        events.push(`put:start:${key}`)
        await putGate
        events.push(`put:done:${key}`)
      },
    }
    const storage: SwarmStorageDomain = {
      open: async () => ({
        table: () => table,
        close: async () => { events.push('domain:close') },
      }),
    }
    const ctx = { get: () => storage } as unknown as DshHostContext

    const store = new SwarmStore(2)
    await store.open(ctx)
    store.update('root-1', state => ({ ...state, active: true }))

    const closing = store.close()
    await Promise.resolve()
    expect(events).toEqual(['put:start:root-1'])

    releasePut()
    await closing
    expect(events).toEqual(['put:start:root-1', 'put:done:root-1', 'domain:close'])
  })

  it('does not retain inert snapshots in memory when reading unknown roots', async () => {
    const store = new SwarmStore(2)
    await store.open(memoryHost())
    const snapA = store.get('unknown-1')
    const snapB = store.get('unknown-1')
    expect(snapA).toEqual(emptySwarmState(2))
    expect(snapB).toEqual(emptySwarmState(2))
    // Neither read seeded the internal map; distinct inert snapshots are returned.
    expect(snapA).not.toBe(snapB)
  })
})
