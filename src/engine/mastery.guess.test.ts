// A right answer that is hard to guess says more than a right choice of four.
import { expect, it } from 'vitest'
import { masteryProb } from './mastery.ts'
import type { Evidence } from '../types.ts'

const p = (format: Evidence['format'], kind: Evidence['kind'] = 'core') => masteryProb([{ itemId: 'i', conceptId: 'c', rung: 0, kind, format, correct: true, hintsUsed: 0, session: 's', at: 1 }], 'c')

it('counts a typed or worked-out answer as harder to guess than a choice', () => {
  for (const f of ['number', 'text', 'drill'] as const) expect(p(f)).toBeGreaterThan(p('mcq'))
  expect(p(undefined)).toBe(p('mcq')) // an old record without a format stays as it was
})
it('keeps a why question hard to guess unless it was a choice', () => {
  expect(p(undefined, 'why')).toBe(p('text'))
  expect(p('mcq', 'why')).toBe(p('mcq'))
})
