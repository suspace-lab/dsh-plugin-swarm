/**
 * Swarm state store: `ctx.storageDomain` when available, memory otherwise.
 *
 * Why not the Session log: live `Session.append()` cannot mark an event
 * `ignorable`, and Harness persistence refuses a stored log containing an
 * unknown event type without that marker (see `state.ts`). A storage domain is
 * the Host's sanctioned home for plugin-owned durable records: schema-validated,
 * durable before a write resolves, emitting `domain/changed`, and invisible to
 * the model and session log.
 *
 * Trade-offs that come with it:
 *  - The board is per root Session and is **not** inherited by a fork; a fork
 *    starts with an empty board instead of ghost members pointing at the parent
 *    tree's Sessions.
 *  - Uninstalling the plugin leaves the domain data behind (the domain is
 *    plugin-owned, not session-owned).
 *  - When `storageDomain` is absent or its backend refuses to open, the plugin
 *    degrades to an in-memory store and says so once on the host console.
 */

import type { DshHostContext, SwarmStateSnapshot } from '../shared/types.ts'
import { emptySwarmState, swarmStateSchema } from './state.ts'

/** Minimal structural face of `dsh-storage-domain`'s table handle. */
export interface SwarmStateTable {
  get(key: string): SwarmStateSnapshot | undefined
  entries(): IterableIterator<[string, SwarmStateSnapshot]>
  put(key: string, value: SwarmStateSnapshot): Promise<void>
}

/** Minimal structural face of one open domain. */
export interface SwarmDomainHandle {
  table(name: 'states'): SwarmStateTable
  close(): Promise<void>
}

/** Minimal structural face of `ctx.storageDomain`. */
export interface SwarmStorageDomain {
  open(spec: unknown): Promise<SwarmDomainHandle>
}

/**
 * Domain declaration: `dsh_plugin_swarm` v1 with one `states` table keyed by
 * root Session id. Records are validated by `swarmStateSchema` at open, and the
 * table name doubles as the backend unit name.
 *
 * The name must match the storage backend's unit-name grammar
 * (`^[a-z][a-z0-9_]*$`, no dashes), unlike the npm package name.
 */
export const SWARM_DOMAIN_SPEC = {
  name: 'dsh_plugin_swarm',
  version: 1,
  // One document per root Session: a board write touches that Session's record
  // only, instead of republishing every Session's state on each write.
  layout: 'per-record',
  tables: { states: { valueSchema: swarmStateSchema } },
} as const

export class SwarmStore {
  private readonly states = new Map<string, SwarmStateSnapshot>()
  private domain: SwarmDomainHandle | undefined
  private pendingWrite: Promise<void> = Promise.resolve()
  private warned = false

  constructor(private readonly defaultMaxLiveWorkers: number) {}

  /** Open the durable domain (best effort) and hydrate the in-memory index. */
  async open(ctx: DshHostContext): Promise<void> {
    const storage = ctx.get<SwarmStorageDomain>('storageDomain')
    if (!storage) {
      this.warn('`ctx.storageDomain` is not available in this profile')
      return
    }
    try {
      const domain = await storage.open(SWARM_DOMAIN_SPEC)
      const table = domain.table('states')
      for (const [rootId, state] of table.entries()) this.states.set(rootId, state)
      this.domain = domain
    } catch (error) {
      this.warn(`storage domain is unavailable (${error instanceof Error ? error.message : String(error)})`)
    }
  }

  /** Drain pending writes and close the domain so a later plugin mount can reopen it. */
  async close(): Promise<void> {
    const domain = this.domain
    this.domain = undefined
    await this.pendingWrite.catch(() => undefined)
    if (domain) await domain.close().catch(() => undefined)
  }

  /** Read one root's snapshot, returning an inert empty state when absent. */
  get(rootId: string): SwarmStateSnapshot {
    return this.states.get(rootId) ?? emptySwarmState(this.defaultMaxLiveWorkers)
  }

  /**
   * Apply a pure snapshot transition. The in-memory value changes synchronously
   * (so `get` immediately reflects it) and the new record is written durably in
   * the background; the domain's own write chain preserves order.
   */
  update(rootId: string, transition: (state: SwarmStateSnapshot) => SwarmStateSnapshot): SwarmStateSnapshot {
    const current = this.get(rootId)
    const next = transition(current)
    if (next === current) return current
    this.states.set(rootId, next)
    this.persist(rootId, next)
    return next
  }

  private persist(rootId: string, state: SwarmStateSnapshot): void {
    const domain = this.domain
    if (!domain) return
    const write = async () => {
      try {
        await domain.table('states').put(rootId, state)
      } catch (error: unknown) {
        this.warn(`failed to persist swarm state for ${rootId}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    this.pendingWrite = this.pendingWrite.then(write, write)
  }

  private warn(message: string): void {
    if (this.warned) return
    this.warned = true
    console.warn(`[dsh-plugin-swarm] ${message}; swarm state will not survive a restart.`)
  }
}
