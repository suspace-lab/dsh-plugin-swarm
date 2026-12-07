import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const HOST_SRC = resolve(import.meta.dirname, '..', 'src', 'host')

function hostSources(): Array<{ file: string; text: string }> {
  return readdirSync(HOST_SRC)
    .filter(name => name.endsWith('.ts'))
    .map(name => ({ file: name, text: readFileSync(join(HOST_SRC, name), 'utf8') }))
}

describe('session-log safety', () => {
  it('never appends custom events to the Session log', () => {
    for (const { file, text } of hostSources()) {
      // Session.append() cannot set the envelope's `ignorable` marker, and Harness
      // persistence refuses a stored log with an unknown non-ignorable event type,
      // so any append here would make the session unreadable after a restart.
      expect(text, `${file} writes the session log`).not.toMatch(/\.session\.append\(|session\.append\(/)
    }
  })

  it('declares no custom session event vocabulary', () => {
    for (const { file, text } of hostSources()) {
      expect(text, `${file} declares a swarm/* Session event type`).not.toMatch(/SWARM_EVENT_|['"]swarm\/[a-z-]+['"]/)
    }
  })

  it('keeps Swarm state in the storage domain instead of a session projection', () => {
    for (const { file, text } of hostSources()) {
      expect(text, `${file} registers a session projection`).not.toContain('sessionProjections')
    }
    const store = readFileSync(join(HOST_SRC, 'store.ts'), 'utf8')
    expect(store).toContain('storageDomain')
    expect(store).toContain("name: 'dsh_plugin_swarm'")
    // The storage backend's unit-name grammar allows lowercase letters, digits and underscores only.
    expect(store).not.toMatch(/name: 'dsh-plugin-swarm'/)
  })
})
