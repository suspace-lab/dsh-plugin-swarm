import { describe, expect, it } from 'vitest'
import * as zlib from 'node:zlib'
// @ts-expect-error -- untyped standalone ESM repair script
import * as repairModule from '../scripts/repair-session-swarm-events.mjs'

const { repairBuffer, verifyRepaired } = repairModule as {
  repairBuffer(buffer: Buffer, options?: { compressed?: boolean }): {
    repaired: Buffer
    changedFrames: number
    changedRows: number
    totalSwarmRows: number
    frames: number
  }
  verifyRepaired(buffer: Buffer, expectedTotalSwarmRows: number, options?: { compressed?: boolean }): {
    rows: number
    swarm: number
    header: Record<string, unknown>
    events: Array<{ type: string; seq: number; ignorable?: boolean }>
  }
}

function makeHeader() {
  return JSON.stringify({ type: 'session', version: 4, id: 'sess-1', isSeeded: false })
}

describe('repair-session-swarm-events', () => {
  it('repairs uncompressed session.v4.jsonl, handles mixed ignorable rows, and ignores nested data matches', () => {
    const lines = [
      makeHeader(),
      // Normal tool/call whose nested args happen to contain {"type":"swarm/post"}
      JSON.stringify({ seq: 0, type: 'tool/call', data: { args: { type: 'swarm/post' } } }),
      // Already ignorable swarm row
      JSON.stringify({ ignorable: true, seq: 1, type: 'swarm/activate', data: { title: 'S' } }),
      // Non-ignorable swarm row
      JSON.stringify({ seq: 2, type: 'swarm/post', data: { post: { id: 'p1' } } }),
      // Explicitly false ignorable swarm row
      JSON.stringify({ seq: 3, type: 'swarm/title', ignorable: false, data: { title: 'T' } }),
    ]
    const raw = Buffer.from(`${lines.join('\n')}\n`, 'utf8')
    const result = repairBuffer(raw, { compressed: false })

    expect(result.changedRows).toBe(2)
    expect(result.totalSwarmRows).toBe(3)

    const checked = verifyRepaired(result.repaired, result.totalSwarmRows, { compressed: false })
    expect(checked.swarm).toBe(3)
    expect(checked.events[0]).not.toHaveProperty('ignorable')
    expect(checked.events[1]?.ignorable).toBe(true)
    expect(checked.events[2]?.ignorable).toBe(true)
    expect(checked.events[3]?.ignorable).toBe(true)

    // Idempotent on second pass
    const second = repairBuffer(result.repaired, { compressed: false })
    expect(second.changedRows).toBe(0)
    expect(second.totalSwarmRows).toBe(3)
  })

  it('repairs multi-frame zstd logs while leaving clean frames untouched', () => {
    if (typeof (zlib as Record<string, unknown>).zstdCompressSync !== 'function') return
    const compress = (text: string) => (zlib as unknown as {
      zstdCompressSync(buf: Buffer, opts: unknown): Buffer
    }).zstdCompressSync(Buffer.from(text, 'utf8'), { params: { [zlib.constants.ZSTD_c_checksumFlag]: 1 } })

    const cleanFrame = compress(`${makeHeader()}\n${JSON.stringify({ seq: 0, type: 'user/message', data: { text: 'hi' } })}\n`)
    const dirtyFrame = compress(
      `${JSON.stringify({ ignorable: true, seq: 1, type: 'swarm/activate', data: {} })}\n`
      + `${JSON.stringify({ seq: 2, type: 'swarm/post', data: { text: 'hello' } })}\n`,
    )
    const input = Buffer.concat([cleanFrame, dirtyFrame])

    const result = repairBuffer(input, { compressed: true })
    expect(result.frames).toBe(2)
    expect(result.changedFrames).toBe(1)
    expect(result.changedRows).toBe(1)
    expect(result.totalSwarmRows).toBe(2)
    // First frame bytes preserved verbatim
    expect(result.repaired.subarray(0, cleanFrame.length).equals(cleanFrame)).toBe(true)

    const checked = verifyRepaired(result.repaired, result.totalSwarmRows, { compressed: true })
    expect(checked.swarm).toBe(2)
    expect(checked.events.every((e: { type: string; ignorable?: boolean }) =>
      e.type.startsWith('swarm/') ? e.ignorable === true : e.ignorable === undefined,
    )).toBe(true)
  })
})
