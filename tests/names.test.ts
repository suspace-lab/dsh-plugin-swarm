import { describe, expect, it } from 'vitest'
import {
  expandRosterNames,
  extractMentions,
  isCoordinatorDonePost,
  isDonePost,
  matchesRosterName,
  resolveDispatchTargets,
  resolveGroupTargets,
  suggestReplacementName,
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

  it('expands @all and never wakes the sender (and respects excludeFromAll for isolated workers)', () => {
    const active = ['coordinator', 'api-dev', 'ui-dev', 'blind-rev']
    expect(resolveDispatchTargets(['all'], 'coordinator', active)).toEqual(['api-dev', 'ui-dev', 'blind-rev'])
    expect(
      resolveDispatchTargets(['all'], 'coordinator', active, { excludeFromAll: new Set(['blind-rev']) }),
    ).toEqual(['api-dev', 'ui-dev'])
    expect(
      resolveDispatchTargets(['blind-rev'], 'coordinator', active, { excludeFromAll: new Set(['blind-rev']) }),
    ).toEqual(['blind-rev'])
    expect(resolveDispatchTargets(['api-dev', 'coordinator'], 'api-dev', active)).toEqual(['coordinator'])
  })

  it('supports case-insensitive @mentions and shard group prefix addressing (@coder -> coder-1..k)', () => {
    const known = new Set(['coordinator', 'coder-1', 'coder-2', 'reviewer'])
    expect(extractMentions('Ping @Coder and @REVIEWER please.', known)).toEqual(['coder', 'reviewer'])
    expect(matchesRosterName('coder', 'coder-1')).toBe(true)
    expect(matchesRosterName('coder', 'coder-12')).toBe(true)
    expect(matchesRosterName('coder', 'coder-extra')).toBe(false)

    const active = ['coordinator', 'coder-1', 'coder-2', 'reviewer']
    expect(resolveDispatchTargets(['coder'], 'coordinator', active)).toEqual(['coder-1', 'coder-2'])
    expect(resolveDispatchTargets(['coder'], 'coder-1', active)).toEqual(['coder-2'])
    expect(resolveGroupTargets('coder', active)).toEqual(['coder-1', 'coder-2'])
    expect(resolveGroupTargets('coder-2', active)).toEqual(['coder-2'])
  })

  it('detects [done] completion posts and suggests valid unique replacement names', () => {
    expect(isDonePost('[done] All tests pass.')).toBe(true)
    expect(isDonePost('@coordinator [done] Auth module ready.')).toBe(true)
    expect(isDonePost('@coordinator @reviewer [DONE]: merged.')).toBe(true)
    expect(isDonePost('**[done]** Auth module ready.')).toBe(true)
    expect(isDonePost('@coordinator [done]所有测试通过')).toBe(true)
    expect(isDonePost('@coordinator Still working, not [done] yet.')).toBe(false)

    expect(isCoordinatorDonePost('[done] All auth fixes verified.')).toBe(true)
    expect(isCoordinatorDonePost('**[done]** All auth fixes verified.')).toBe(true)
    expect(isCoordinatorDonePost('@all [done] Round 1 complete.')).toBe(true)
    expect(isCoordinatorDonePost('[done]本轮开发已完成')).toBe(true)
    expect(isCoordinatorDonePost('@coder Please fix auth and post [done]')).toBe(false)
    expect(isCoordinatorDonePost('@all Please finish and report [done]')).toBe(false)
    expect(isCoordinatorDonePost('Remember to post [done] when finished.')).toBe(false)

    expect(suggestReplacementName('coder', new Set(['coder']))).toBe('coder-2')
    expect(suggestReplacementName('coder', new Set(['coder', 'coder-2']))).toBe('coder-3')
    expect(suggestReplacementName('coder-2', new Set(['coder', 'coder-2']))).toBe('coder-3')
    const longName = 'a'.repeat(24)
    const suggested = suggestReplacementName(longName, new Set([longName]))
    expect(suggested.length).toBeLessThanOrEqual(24)
    expect(validateWorkerName(suggested).ok).toBe(true)
  })
})
