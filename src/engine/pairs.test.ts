// Two topics the planner marked as a contrast come side by side in a mixed review.
import { describe, expect, it } from 'vitest'
import type { Course, Evidence } from '../types.ts'
import { mixedReview, withPartners, type Due } from './review.ts'

const course = (over: object = {}, links: object[] | null = [{ to: 'c.b', kind: 'contrast' }]) => ({ id: 'c', subject: 'physics', concepts: [
  { id: 'c.a', title: 'Alpha', oneLine: '', prereqs: [], ...(links ? { links } : {}) }, { id: 'c.b', title: 'Beta', oneLine: '', prereqs: [] },
  ...['d', 'e', 'f', 'g', 'h'].map((x) => ({ id: `c.${x}`, title: x, oneLine: '', prereqs: [] })),
], ...over }) as unknown as Course
const passed = (conceptId: string): Evidence[] => [0, 1, 2].map((n) => ({ itemId: `${conceptId}.old${n}`, conceptId, rung: 0, kind: n === 2 ? 'transfer' : 'core', correct: true, hintsUsed: 0, session: 's', at: n + 1 }))
const due = (...ids: string[]): Due[] => ids.map((id) => ({ courseId: 'c', conceptId: id, title: id, overdueDays: 1 }))
const both = [...passed('c.a'), ...passed('c.b')]
const order = (d: Due[]) => d.map((x) => x.conceptId)

describe('withPartners', () => {
  it('puts the partner directly behind, moving or adding it', () => {
    expect(order(withPartners(due('c.a', 'c.d', 'c.b'), [course()], both))).toEqual(['c.a', 'c.b', 'c.d'])
    expect(order(withPartners(due('c.d', 'c.a'), [course()], both))).toEqual(['c.d', 'c.a', 'c.b'])
  })
  it('reads the link from either topic', () => expect(order(withPartners(due('c.b', 'c.d'), [course()], both))).toEqual(['c.b', 'c.a', 'c.d']))
  it('leaves the same list when there is nothing to pair', () => {
    const d = due('c.a', 'c.d')
    expect(withPartners(d, [course({}, null)], both)).toBe(d)
    expect(withPartners(d, [course()], passed('c.a'))).toBe(d) // the partner has no passed step
    expect(withPartners(d, [course()], passed('c.b'))).toBe(d)
    expect(withPartners(d, [course({}, [{ to: 'c.gone', kind: 'contrast' }])], both)).toBe(d)
    expect(withPartners(d, [course({}, [{ to: 'c.b', kind: 'related' }])], both)).toBe(d)
    for (const over of [{ subject: 'German' }, { field: 'Languages' }]) expect(withPartners(d, [course(over)], both)).toBe(d)
  })
  it('pairs only where both fit into the round of five', () => {
    const d = due('c.d', 'c.e', 'c.f', 'c.g', 'c.a')
    expect(withPartners(d, [course()], both)).toBe(d)
  })
})
describe('mixedReview', () => {
  const packs = (ids: string[]) => ids.map((id) => ({ id, rungs: [{ rung: 0, items: [{ id: `${id}.q`, kind: 'core', type: 'mcq', prompt: id }] }] })) as any
  const run = (have: string[]) => mixedReview(withPartners(due('c.a', 'c.d', 'c.e', 'c.f', 'c.g', 'c.h'), [course()], both), packs(have), have.flatMap(passed))
  it('marks the second of the two, and asks at most five', () => {
    const got = run(['c.a', 'c.b', 'c.d', 'c.e', 'c.f', 'c.g', 'c.h'])
    expect(got).toHaveLength(5)
    expect(got.map((m) => m.pairWith)).toEqual([undefined, 'c.a', undefined, undefined, undefined])
  })
  it('marks nothing when one of the two has no question', () => expect(run(['c.b', 'c.d']).some((m) => m.pairWith)).toBe(false))
})
