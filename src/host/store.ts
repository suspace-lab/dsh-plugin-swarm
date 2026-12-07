/**
 * Swarm state store: `ctx.storageDomain` when available, memory otherwise.
 *
 * Why a storage domain instead of the Session log:
 *  - A storage domain is the Host's sanctioned home for plugin-owned durable
 *    records: schema-validated, durable before a write resolves, and invisible
 *    to the model and session log.
 *  - Live `Session.append()` cannot mark events `ignorable`, and while DSH 0.2.2+
 *    has an internal `appendPluginRecord` helper, it is marked experimental and
 *    retained on a best-effort basis during migrations — unsuitable as the
 *    authoritative store for board `#seq` ordering and member tombstones.
 *
 * Trade-offs that come with it:
 *  - The board is per root Session and is **not** inherited by a fork; a fork
 *    starts with an empty board instead of ghost members pointing at the parent
 *    tree's Sessions.
 *  - Uninstalling the plugin leaves the domain data behind (the domain is
 *    plugin-owned, not session-owned).
 *  - When `storageDomain` is absent or its backend refuses to open, the plugin
 *    degrades to an in-memory store, logs a warning, and surfaces `durable: false`
 *    in status / view payloads.
 */

import type { DshHostContext, DshLogger, SwarmStateSnapshot } from '../shared/types.ts'
import { emptySwarmState, swarmStateSchema } from './state.ts'

/** Error raised when a durable swarm state write fails to persist to `ctx.storageDomain`. */
export class SwarmPersistenceError extends Error {
  readonly code = 'SWARM_PERSISTENCE_UNCONFIRMED'

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'SwarmPersistenceError'
  }
}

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
  // One corrupt record backs up and skips rather than bricking every session's board.
  invalidRecords: 'backup-and-skip',
  tables: { states: { valueSchema: swarmStateSchema } },
} as const

export class SwarmStore {
  private readonly states = new Map<string, SwarmStateSnapshot>()
  private domain: SwarmDomainHandle | undefined
  private logger: DshLogger | undefined
  private pendingWrite: Promise<void> = Promise.resolve()
  private warned = false
  private lastPersistenceError: string | undefined

  constructor(private readonly defaultMaxLiveWorkers: number) {}

  /** True when backed by an open storage domain with no unrecovered persistence failure. */
  get isDurable(): boolean {
    return this.domain !== undefined && this.lastPersistenceError === undefined
  }

  /** Most recent storage persistence error message, if any. */
  get lastError(): string | undefined {
    return this.lastPersistenceError
  }

  /** Open the durable domain (best effort) and hydrate the in-memory index. */
  async open(ctx: DshHostContext): Promise<void> {
    this.logger = ctx.get<DshLogger>('logger')
    const storage = ctx.get<SwarmStorageDomain>('storageDomain')
    if (!storage) {
      this.lastPersistenceError = '`ctx.storageDomain` is not available in this profile'
      this.warn(this.lastPersistenceError)
      return
    }
    try {
      const domain = await storage.open(SWARM_DOMAIN_SPEC)
      const table = domain.table('states')
      for (const [rootId, state] of table.entries()) this.states.set(rootId, state)
      this.domain = domain
      this.lastPersistenceError = undefined
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      this.lastPersistenceError = `storage domain is unavailable (${msg})`
      this.warn(this.lastPersistenceError)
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
   * Apply a pure snapshot transition, validating against `swarmStateSchema` before
   * mutating memory so memory and disk can never silently diverge on a schema error.
   * For critical mutations (board posts, kill tombstones, member spawns), call
   * `updateDurable` or `await flush()` to confirm durable storage before returning.
   */
  update(rootId: string, transition: (state: SwarmStateSnapshot) => SwarmStateSnapshot): SwarmStateSnapshot {
    const { snapshot, write } = this.applyTransition(rootId, transition)
    // Suppress unhandled rejection on fire-and-forget callers; errors are still recorded on `lastError` and logged.
    void write.catch(() => undefined)
    return snapshot
  }

  /**
   * Apply a snapshot transition and await its durable write.
   * If the storage domain rejects the write, rolls back the in-memory snapshot
   * (when no newer write superseded it) and throws `SwarmPersistenceError` (`SWARM_PERSISTENCE_UNCONFIRMED`).
   */
  async updateDurable(
    rootId: string,
    transition: (state: SwarmStateSnapshot) => SwarmStateSnapshot,
  ): Promise<SwarmStateSnapshot> {
    const { snapshot, write } = this.applyTransition(rootId, transition)
    await write
    return snapshot
  }

  /** Wait for all queued writes to settle; rejects if the latest write failed. */
  async flush(): Promise<void> {
    await this.pendingWrite
  }

  private applyTransition(
    rootId: string,
    transition: (state: SwarmStateSnapshot) => SwarmStateSnapshot,
  ): { readonly snapshot: SwarmStateSnapshot; readonly write: Promise<void> } {
    const hadPrevious = this.states.has(rootId)
    const current = this.get(rootId)
    const next = transition(current)
    if (next === current) {
      return { snapshot: current, write: Promise.resolve() }
    }

    const parsed = swarmStateSchema.safeParse(next)
    if (!parsed.success) {
      const detail = parsed.error.issues.map(i => `${i.path.join('.') || '<root>'}: ${i.message}`).join('; ')
      throw new SwarmPersistenceError(
        `Refusing to commit invalid swarm state for ${rootId}: ${detail}`,
      )
    }

    this.states.set(rootId, next)
    const write = this.enqueuePersist(rootId, next, hadPrevious ? current : undefined)
    return { snapshot: next, write }
  }

  private enqueuePersist(
    rootId: string,
    state: SwarmStateSnapshot,
    previous: SwarmStateSnapshot | undefined,
  ): Promise<void> {
    const domain = this.domain
    if (!domain) return Promise.resolve()

    const write = async (): Promise<void> => {
      try {
        await domain.table('states').put(rootId, state)
        if (this.lastPersistenceError !== undefined) {
          this.lastPersistenceError = undefined
        }
      } catch (error: unknown) {
        const detail = error instanceof Error ? error.message : String(error)
        this.lastPersistenceError = detail
        // Roll back memory if no subsequent transition already superseded this snapshot.
        if (this.states.get(rootId) === state) {
          if (previous !== undefined) this.states.set(rootId, previous)
          else this.states.delete(rootId)
        }
        this.warn(`failed to persist swarm state for ${rootId}: ${detail}`, true)
        throw new SwarmPersistenceError(
          `Swarm state change could not be persisted (${detail}). `
          + 'Read current state via `swarm_read` or `swarm({ action: "status" })` before retrying.',
          { cause: error },
        )
      }
    }

    const resultPromise = this.pendingWrite.then(write, write)
    // Keep the internal chain settled so a single failed write does not poison subsequent writes.
    this.pendingWrite = resultPromise.catch(() => undefined)
    return resultPromise
  }

  private warn(message: string, alwaysLog = false): void {
    if (!alwaysLog && this.warned) return
    this.warned = true
    const full = `[dsh-plugin-swarm] ${message}; swarm state will not survive a restart.`
    if (typeof this.logger?.warn === 'function') {
      this.logger.warn(full)
    } else {
      console.warn(full)
    }
  }
}
