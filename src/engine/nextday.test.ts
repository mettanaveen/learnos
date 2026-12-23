import { describe, expect, it } from 'vitest'
import type { Course, Evidence } from '../types.ts'
import { nextDay, stageMixDue } from './review.ts'

const H = 3600_000, T0 = 1_700_000_000_000
const course = { id: 'c', concepts: ['c.a', 'c.b', 'c.c'].map((id) => ({ id, title: id, prereqs: [] })) } as unknown as Course
const ev = (conceptId: string, n: number, o: Partial<Evidence> = {}): Evidence => ({ itemId: `${conceptId}-${n}`, conceptId, rung: 0, kind: (['core', 'transfer', 'why', 'core'] as const)[n % 4], correct: true, hintsUsed: 0, session: 's', at: T0 + n, answer: 'x', ms: 900, ...o })
const pass = (id: string, o: Partial<Evidence> = {}) => [0, 1, 2, 3].map((n) => ev(id, n, o))

describe('one question from last time', () => {
  it('nothing at 19 hours, the topic at 21 hours, and the question round agrees', () => {
    expect(nextDay([course], pass('c.a'), T0 + 19 * H)).toBeNull()
    expect(nextDay([course], pass('c.a'), T0 + 21 * H)).toMatchObject({ courseId: 'c', conceptId: 'c.a', title: 'c.a' })
    expect(stageMixDue(course, ['c.a'], pass('c.a'), T0 + 21 * H)).toHaveLength(1)
  })
  it('none once the topic is mastered', () => {
    const later = [0, 1, 2].map((n) => ev('c.a', n + 10, { session: 's2', at: T0 + 24 * H }))
    expect(nextDay([course], [...pass('c.a'), ...later], T0 + 72 * H)).toBeNull()
  })
  it('none for a topic with no step passed, or only tested out', () => {
    expect(nextDay([course], [ev('c.a', 0), ev('c.a', 1, { correct: false })], T0 + 21 * H)).toBeNull()
    expect(nextDay([course], pass('c.a', { source: 'testout' }), T0 + 21 * H)).toBeNull()
  })
  it('any answer today moves it to tomorrow, right or wrong', () => {
    expect(nextDay([course], [...pass('c.a'), ev('c.a', 0, { correct: false, at: T0 + 21 * H })], T0 + 22 * H)).toBeNull()
  })
  it('of several topics, the one worked on last', () => {
    expect(nextDay([course], [...pass('c.b', { at: T0 + H }), ...pass('c.a')], T0 + 30 * H)?.conceptId).toBe('c.b')
  })
})
