import { describe, expect, it } from 'vitest'
import {
  expandRosterNames,
  extractMentions,
  resolveDispatchTargets,
  validateWorkerName,
} from '../src/shared/names.ts'

describe('worker naming & shard expansion', () => {
  it('accepts valid lowercase names up to 24 chars', () => {
    expect(validateWorkerName('api-dev')).toEqual({ ok: true })
    expect(validateWorkerName('worker_1')).toEqual({ ok: true })
    expect(validateWorkerName('012345678901234567890123')).toEqual({ ok: true })
  })

  it('rejects uppercase, too-long, and reserved names', () => {
    expect(validateWorkerName('ApiDev').ok).toBe(false)
    expect(validateWorkerName('-leading-dash').ok).toBe(false)
    expect(validateWorkerName('a'.repeat(25)).ok).toBe(false)
    expect(validateWorkerName('all').ok).toBe(false)
    expect(validateWorkerName('coordinator').ok).toBe(false)
    expect(validateWorkerName('coordinator-1').ok).toBe(false)
    expect(validateWorkerName('lead').ok).toBe(false)
  })

  it('expands homogeneous n and sharded tasks[]', () => {
    expect(expandRosterNames('coder', 3)).toEqual({
      ok: true,
      names: ['coder-1', 'coder-2', 'coder-3'],
    })
    expect(expandRosterNames('pkg', undefined, ['auth', 'billing'])).toEqual({
      ok: true,
      names: ['pkg-1', 'pkg-2'],
    })
    expect(expandRosterNames('x'.repeat(23), 2).ok).toBe(false)
    expect(expandRosterNames('coder', 2, ['a', 'b']).ok).toBe(false)
  })
})

describe('@mention extraction & dispatch targets', () => {
  const known = new Set(['coordinator', 'api-dev', 'ui-dev', 'reviewer'])

  it('extracts valid mentions and ignores emails and code blocks', () => {
    const text = [
      'Hey @api-dev and @ui-dev, please check with @coordinator.',
      'Contact foo@api-dev.com or `@reviewer` in inline code.',
      '```ts',
      '@reviewer // decorator inside fenced code block',
      '```',
      'Ping @api-dev again (should dedupe) and @unknown-person.',
    ].join('\n')

    expect(extractMentions(text, known)).toEqual(['api-dev', 'ui-dev', 'coordinator'])
  })

  it('expands @all and never wakes the sender', () => {
    const active = ['coordinator', 'api-dev', 'ui-dev']
    expect(resolveDispatchTargets(['all'], 'coordinator', active)).toEqual(['api-dev', 'ui-dev'])
    expect(resolveDispatchTargets(['api-dev', 'coordinator'], 'api-dev', active)).toEqual(['coordinator'])
  })
})
