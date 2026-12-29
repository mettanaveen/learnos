import { describe, expect, it } from 'vitest'
import type { Course, Evidence } from '../types.ts'
import { backList, BACK_AFTER, counting, isAside, mergeAside, notAside, openAsides } from './aside.ts'
import { rungPassed } from './depth.ts'

const H = 3600_000, T = 1_800_000_000_000
const ev = (conceptId: string, itemId: string, at: number, correct: boolean, more: Partial<Evidence> = {}): Evidence => ({ conceptId, itemId, rung: 0, kind: 'core', correct, hintsUsed: 0, session: 's', at, ...more })
const aside = (e: Evidence, at = e.at): Evidence => ({ ...e, aside: { on: true, n: 1, at } })
const course = { id: 'c', concepts: ['c.a', 'c.b', 'c.d', 'c.e'].map((id) => ({ id, title: id })) } as unknown as Course

describe('an answer that was set aside', () => {
  it('counts neither as right nor as wrong, and nothing changes when none is set aside', () => {
    const all = [ev('c.a', '1', T, true, { kind: 'why' }), ev('c.a', '2', T + 1, true), ev('c.a', '3', T + 2, true), ev('c.a', '4', T + 3, false), ev('c.a', '5', T + 4, false)]
    expect(rungPassed(all, 'c.a', 0)).toBe(false)
    expect(counting(all)).toBe(all)
    const one = all.map((e) => (e.itemId === '5' ? aside(e) : e))
    expect(counting(one).map((e) => e.itemId)).toEqual(['1', '2', '3', '4'])
    expect(rungPassed(counting(one), 'c.a', 0)).toBe(true)
  })
  it('stays open until a new question on that step was answered a day later', () => {
    const miss = aside(ev('c.a', '1', T, false))
    const open = (...more: Evidence[]) => openAsides([miss, ...more], T + 90 * H).length
    expect(open()).toBe(1)
    expect(open(ev('c.a', '2', T + H, true))).toBe(1) // the next question of the same lesson is too soon
    expect(open(ev('c.a', '1', T + 30 * H, true))).toBe(1) // the same question again
    expect(open(ev('c.a', '2', T + 30 * H, true, { rung: 1 }))).toBe(1)
    expect(open(ev('c.b', '2', T + 30 * H, true))).toBe(1)
    expect(open(aside(ev('c.a', '2', T + 30 * H, false)))).toBe(2)
    expect(open(ev('c.a', '2', T + BACK_AFTER, false))).toBe(0) // right or wrong: it counts
  })
  it('one per topic and three in all, so not every miss can go', () => {
    const now = T + H, a = aside(ev('c.a', '1', T, false)), b = aside(ev('c.b', '1', T, false)), d = aside(ev('c.d', '1', T, false))
    expect(notAside([a], ev('c.a', '2', T + 1, false), now)).toMatch(/another answer on this topic/)
    expect(notAside([a, b], ev('c.d', '1', T, false), now)).toBe('')
    expect(notAside([a, b, d], ev('c.e', '1', T, false), now)).toMatch(/3 answers/)
  })
  it('the answer to the new question cannot be set aside too', () => {
    const a = aside(ev('c.a', '1', T, false)), back = ev('c.a', '2', T + 30 * H, false)
    expect(openAsides([a, back], T + 31 * H)).toEqual([])
    expect(notAside([a, back], back, T + 31 * H)).toMatch(/another answer on this topic/)
    const more = ev('c.a', '3', T + 32 * H, false)
    expect(notAside([a, back, more], more, T + 33 * H)).toBe('') // one a day at most
  })
  it('a learner who sets aside every miss still has at least half of them counted', () => {
    let all: Evidence[] = [], misses = 0
    for (let day = 0; day < 40; day++) for (let q = 0; q < 4; q++) {
      const at = T + day * 24 * H + q * 60_000, e = ev('c.a', `${day}.${q}`, at, false)
      misses++
      all = [...all, notAside([...all, e], e, at) ? e : aside(e)]
    }
    expect(counting(all).length).toBeGreaterThanOrEqual(misses / 2)
  })
  it('comes back as a new question on the same step the next day, once', () => {
    const a = aside(ev('c.a', '1', T, false, { rung: 2 }), T + H)
    expect(backList([course], [a], T + 5 * H)).toEqual([])
    expect(backList([course], [a], T + 22 * H)).toMatchObject([{ courseId: 'c', conceptId: 'c.a', rung: 2 }])
    expect(backList([course], [a, ev('c.a', '2', T + 23 * H, true, { rung: 2 })], T + 24 * H)).toEqual([])
    expect(backList([], [a], T + 22 * H)).toEqual([]) // its course is in the archive
  })
  it('a clock that ran ahead does not keep it closed or open for ever', () => {
    const a = aside(ev('c.a', '1', T, false), T + 9000 * H)
    expect(backList([course], [a], T + 25 * H)).toHaveLength(1)
    expect(openAsides([a, ev('c.a', '2', T + 25 * H, true)], T + 26 * H)).toEqual([])
  })
})
it('two copies: the last change stays, in either order, and damaged marks count as none', () => {
  const e = ev('c.a', '1', T, false), on = { ...e, aside: { on: true, n: 1, at: 5, why: 'x' } }, off = { ...e, aside: { on: false, n: 2, at: 4 } }
  for (const [x, y, want] of [[e, on, true], [on, off, false], [{ ...e, aside: { on: true, n: 1, at: 1 } }, { ...e, aside: { on: false, n: 1, at: 1 } }, null]] as const) {
    const p = mergeAside(x, y), q = mergeAside(y, x)
    expect(p.aside).toEqual(q.aside); if (want !== null) expect(isAside(p)).toBe(want)
  }
  for (const bad of ['yes', 7, null, [], {}, { on: 'true' }]) { expect(isAside({ ...e, aside: bad })).toBe(false); expect(isAside(mergeAside({ ...e, aside: bad }, on))).toBe(true); expect(isAside(mergeAside(on, { ...e, aside: bad }))).toBe(true) }
})
