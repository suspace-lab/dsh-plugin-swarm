#!/usr/bin/env node
/**
 * Repair sessions that `dsh-plugin-swarm` made unreadable (v0.1.x).
 *
 * Why they broke
 * --------------
 * The plugin persisted its board/roster state as `swarm/*` session events through
 * `Session.append()`. That call cannot set the session envelope's `ignorable: true`
 * marker (only `appendPluginRecord()` can), and Harness 0.2.2 persistence refuses to
 * interpret a log that contains an event type outside `KNOWN_SESSION_EVENT_TYPES`
 * without that marker:
 *   - dsh-session-persistence/src/storage-contract.ts  (validateStoredEvents)
 *   - dsh-session-persistence-jsonl/src/format.ts       (assertV4RowAdmission)
 *   - dsh-session-format-v3-to-v4/src/validation.ts
 * A stored session with such a row therefore no longer opens after a restart.
 *
 * What this does
 * --------------
 * `ignorable: true` is the documented compatibility mechanism for plugin-owned
 * records: a reader that does not recognise the type retains and skips the event.
 * The plugin's own projection still folds the row, so the board survives.
 *
 * The stored log is a concatenation of independent zstd frames (one per append
 * flush). Only frames containing `swarm/*` rows are re-compressed; every other
 * frame, the row order, `seq`, `data` and timestamps are copied byte-for-byte.
 *
 * Usage
 * -----
 *   node scripts/repair-session-swarm-events.mjs                # dry run, all ~/.dsh/sessions
 *   node scripts/repair-session-swarm-events.mjs <dir|file>...  # dry run, explicit targets
 *   node scripts/repair-session-swarm-events.mjs --apply        # rewrite after checks pass
 *
 * Close DeepSeek Harness first. A live session keeps appending to its log; the
 * rewrite refuses a file whose size/mtime changed during verification and skips
 * a session whose `session.lock` is present (pass --force only after `pgrep` confirms
 * no writer). Keep the tool's output and a backup until the sessions open again.
 *
 * Run it with a Node that has zstd (`node --version` >= 22.15) or with the DSH
 * runtime: `ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/repair-session-swarm-events.mjs`.
 */

import { existsSync, openSync, closeSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, fsyncSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib'

const ZSTD_MAGIC = 0xfd2fb528
/** Same checksum flag the JSONL persistence backend writes with. */
const FRAME_PARAMS = { params: { [constants.ZSTD_c_checksumFlag]: 1 } }

const args = process.argv.slice(2)
const apply = args.includes('--apply')
const force = args.includes('--force')
const targets = args.filter(arg => !arg.startsWith('--'))

/** Walk the frame headers of a concatenated-frame log; refuse a torn tail. */
function scanFrames(buffer) {
  const frames = []
  let offset = 0
  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4) return { frames, tornStart: start }
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error(`bad zstd magic at byte ${offset}`)
    offset += 4
    if (offset === buffer.length) return { frames, tornStart: start }
    const descriptor = buffer.readUInt8(offset)
    offset += 1
    if ((descriptor & 0x18) !== 0) throw new Error('reserved zstd frame-header bit set')
    const fcsFlag = descriptor >>> 6
    const singleSegment = (descriptor & 0x20) !== 0
    const hasChecksum = (descriptor & 0x04) !== 0
    const dictFlag = descriptor & 0x03
    const dictBytes = dictFlag === 3 ? 4 : dictFlag
    const contentSizeBytes = fcsFlag === 0 ? (singleSegment ? 1 : 0) : 1 << fcsFlag
    offset += (singleSegment ? 0 : 1) + dictBytes + contentSizeBytes
    for (;;) {
      if (buffer.length - offset < 3) return { frames, tornStart: start }
      const header = buffer.readUIntLE(offset, 3)
      offset += 3
      const last = (header & 1) !== 0
      const blockType = (header >>> 1) & 0x03
      const blockSize = header >>> 3
      if (blockType === 0x03) throw new Error('reserved zstd block type')
      offset += blockType === 0x01 ? 1 : blockSize
      if (last) break
    }
    if (hasChecksum) offset += 4
    if (offset > buffer.length) return { frames, tornStart: start }
    frames.push({ start, end: offset })
  }
  return { frames }
}

function decodeFrames(buffer, frames) {
  return frames.map(frame => zstdDecompressSync(buffer.subarray(frame.start, frame.end)).toString('utf8'))
}

/** Insert the envelope marker in front of the existing row body, preserving its bytes. */
function markIgnorable(line) {
  if (!line.startsWith('{')) throw new Error('unexpected row prefix')
  return `{"ignorable":true,${line.slice(1)}`
}

const SWARM_ROW = /"type"\s*:\s*"swarm[/:-]/
const SWARM_TYPE = /^swarm[/:-]/

function repairText(text) {
  if (!SWARM_ROW.test(text)) {
    return { text, changed: false, changedRows: 0, totalSwarmRows: 0 }
  }
  const lines = text.split('\n')
  let changed = false
  let changedRows = 0
  let totalSwarmRows = 0
  const next = lines.map((line) => {
    if (line === '' || !SWARM_ROW.test(line)) return line
    const row = JSON.parse(line)
    if (typeof row?.type !== 'string' || !SWARM_TYPE.test(row.type)) return line
    totalSwarmRows += 1
    if (row.ignorable === true) return line
    changed = true
    changedRows += 1
    if (Object.prototype.hasOwnProperty.call(row, 'ignorable')) {
      return JSON.stringify({ ignorable: true, ...row, ignorable: true })
    }
    return markIgnorable(line)
  })
  return { text: changed ? next.join('\n') : text, changed, changedRows, totalSwarmRows }
}

export function repairBuffer(buffer, { compressed = true } = {}) {
  if (!compressed) {
    const text = buffer.toString('utf8')
    const result = repairText(text)
    return {
      repaired: result.changed ? Buffer.from(result.text, 'utf8') : buffer,
      changedFrames: result.changed ? 1 : 0,
      changedRows: result.changedRows,
      totalSwarmRows: result.totalSwarmRows,
      frames: 1,
    }
  }
  const { frames, tornStart } = scanFrames(buffer)
  if (tornStart !== undefined) throw new Error('refusing a torn final frame; start DSH once so it truncates, then retry')
  const parts = []
  let changedFrames = 0
  let changedRows = 0
  let totalSwarmRows = 0
  for (const frame of frames) {
    const text = zstdDecompressSync(buffer.subarray(frame.start, frame.end)).toString('utf8')
    const result = repairText(text)
    totalSwarmRows += result.totalSwarmRows
    changedRows += result.changedRows
    if (result.changed) {
      parts.push(zstdCompressSync(Buffer.from(result.text, 'utf8'), FRAME_PARAMS))
      changedFrames += 1
    } else {
      parts.push(buffer.subarray(frame.start, frame.end))
    }
  }
  return { repaired: Buffer.concat(parts), changedFrames, changedRows, totalSwarmRows, frames: frames.length }
}

/** Re-decode the result and check the invariants the Harness reader relies on. */
export function verifyRepaired(buffer, expectedTotalSwarmRows, { compressed = true } = {}) {
  const chunks = compressed
    ? (() => {
        const { frames, tornStart } = scanFrames(buffer)
        if (tornStart !== undefined) throw new Error('repaired file has a torn final frame')
        return decodeFrames(buffer, frames)
      })()
    : [buffer.toString('utf8')]
  const rows = []
  for (const text of chunks) {
    for (const line of text.split('\n')) if (line !== '') rows.push(JSON.parse(line))
  }
  const [header, ...events] = rows
  if (header?.type !== 'session' || header.version !== 4) throw new Error('first row is not a format v4 header')
  events.forEach((event, index) => {
    if (event.seq !== index) throw new Error(`event ${index} has seq ${event.seq}; the log is not dense`)
  })
  const swarm = events.filter(event => typeof event.type === 'string' && SWARM_TYPE.test(event.type))
  if (swarm.some(event => event.ignorable !== true)) throw new Error('a swarm row is still not ignorable')
  if (swarm.length !== expectedTotalSwarmRows) throw new Error(`swarm row count changed (${expectedTotalSwarmRows} -> ${swarm.length})`)
  return { rows: rows.length, swarm: swarm.length, header, events }
}

/** Optional: run the Harness' own v4 restore over the repaired artifact. */
async function officialRestore(header, events, changedRows) {
  if (process.versions.electron === undefined) return 'skipped (run under ELECTRON_RUN_AS_NODE to verify with the installed Harness)'
  const install = process.env.DSH_INSTALL_DIR
  const appBase = install === undefined
    ? '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai'
    : join(install, '..')
  try {
    const [{ restoreReleasedV4Artifact }, { KNOWN_SESSION_EVENT_TYPES }] = await Promise.all([
      import(pathToFileURL(join(appBase, 'dsh-session-format-v3-to-v4/lib/index.js')).href),
      import(pathToFileURL(join(appBase, 'dsh-session/lib/index.js')).href),
    ])
    const { type: _type, ...meta } = header
    const inheritedEventCount = header.isSeeded
      ? events.findIndex(event => event.type === 'session/end-seed') + 1
      : 0
    restoreReleasedV4Artifact({ header: meta, inheritedEventCount, events }, KNOWN_SESSION_EVENT_TYPES)
    return changedRows > 0 ? 'ok' : 'ok (already ignorable)'
  } catch (error) {
    throw new Error(`official v4 restore rejected the log: ${error instanceof Error ? error.message : String(error)}`)
  }
}

function findLogFiles(target) {
  const path = resolve(target)
  const stat = statSync(path)
  if (stat.isFile()) return [{ file: path, lock: join(dirname(path), 'session.lock') }]
  return ['session.v4.jsonl.zstd', 'session.v4.jsonl']
    .map(name => join(path, name))
    .filter(existsSync)
    .map(file => ({ file, lock: join(path, 'session.lock') }))
}

function discoverSessions() {
  const root = process.env.DSH_SESSION_ROOT?.trim() || join(homedir(), '.dsh', 'sessions')
  if (!existsSync(root)) throw new Error(`session root not found: ${root}`)
  const sessions = []
  for (const workspace of readdirSync(root, { withFileTypes: true })) {
    if (!workspace.isDirectory()) continue
    for (const session of readdirSync(join(root, workspace.name), { withFileTypes: true })) {
      if (session.isDirectory()) sessions.push(join(root, workspace.name, session.name))
    }
  }
  return sessions
}

async function repair({ file, lock }) {
  const label = basename(file)
  const compressed = label.endsWith('.zstd')
  const before = statSync(file)
  const buffer = readFileSync(file)
  const { repaired, changedFrames, changedRows, totalSwarmRows, frames } = repairBuffer(buffer, { compressed })
  if (changedRows === 0) return { file, action: 'ok (no swarm rows)', frames }
  if (!apply) {
    const check = verifyRepaired(repaired, totalSwarmRows, { compressed })
    const restore = await officialRestore(check.header, check.events, changedRows)
    return { file, action: `would repair ${changedRows} row(s) in ${changedFrames} frame(s); restore=${restore}`, frames }
  }
  if (existsSync(lock) && !force) {
    return { file, action: 'skipped: session.lock present (close DeepSeek Harness, or pass --force)', frames }
  }

  const check = verifyRepaired(repaired, totalSwarmRows, { compressed })
  const restore = await officialRestore(check.header, check.events, changedRows)

  const after = statSync(file)
  if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) {
    throw new Error('log changed while repairing; stop DeepSeek Harness and retry')
  }
  const temporary = join(dirname(file), `.${label}.repair-${process.pid}`)
  try {
    const fd = openSync(temporary, 'w', 0o600)
    try {
      writeFileSync(fd, repaired)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temporary, file)
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
  return {
    file,
    action: `repaired ${changedRows} row(s) in ${changedFrames} frame(s); restore=${restore}`,
    frames,
  }
}

async function main() {
  const candidates = targets.length > 0
    ? targets.flatMap(findLogFiles)
    : discoverSessions().flatMap(findLogFiles)

  let failures = 0
  let repairs = 0
  for (const candidate of candidates) {
    try {
      const result = await repair(candidate)
      if (result.action.startsWith('would repair') || result.action.startsWith('repaired')) repairs += 1
      console.log(`${result.action.padEnd(76)} ${result.file}`)
    } catch (error) {
      failures += 1
      console.log(`${'failed'.padEnd(76)} ${candidate.file}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  console.log(`\n${apply ? 'apply' : 'dry run'}: ${candidates.length} log file(s), ${repairs} needing repair, ${failures} failure(s)`)
  if (!apply && repairs > 0) {
    console.log('Nothing was written. Close DeepSeek Harness, back up the affected session directories, then re-run with --apply.')
  }
  if (failures > 0) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main()
}
