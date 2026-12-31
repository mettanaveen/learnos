// Journeys for #95: four learners over 60 days, on the engine's own rules.
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { conceptCleared } from './depth.ts'
import { replay, dueAt } from './fsrs.ts'
import { dueConcepts, examDays, reviewsOf, todayPlan } from './review.ts'
import type { Course, Evidence } from '../types.ts'

const DAY = 24 * 3600 * 1000
const START = new Date(2027, 2, 1, 18).getTime() // the 60 days hold the change to summer time
const course = (n: number): Course => ({ id: 'c', concepts: Array.from({ length: n }, (_, i) => ({ id: `c.${i}`, title: `T${i}`, oneLine: '', prereqs: i ? [`c.${i - 1}`] : [] })) } as unknown as Course)
const KINDS = ['core', 'why', 'transfer'] as const

// chance of a right answer on a given day of knowing the topic
const LEARNERS = { good: () => 0.95, average: () => 0.8, weak: () => 0.55, forgetful: (daysAway: number) => Math.max(0.4, 0.9 - daysAway * 0.04) }

function run(who: keyof typeof LEARNERS, topics: number, days = 60) {
  let seed = 7
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31 }
  const c = course(topics), ev: Evidence[] = [], last = new Map<string, number>()
  let item = 0, mostReviews = 0, reviews = 0
  const answer = (id: string, at: number) => {
    const right = rnd() < LEARNERS[who]((at - (last.get(id) ?? at)) / DAY)
    ev.push({ conceptId: id, itemId: `i${item}`, rung: 0, kind: KINDS[item++ % 3], correct: right, hintsUsed: right && rnd() < 0.2 ? 1 : 0, session: `s${Math.floor((at - START) / DAY)}`, at })
    last.set(id, at)
  }
  for (let d = 0; d < days; d++) {
    let at = START + d * DAY
    const due = dueConcepts([c], ev, at, false, 999)
    mostReviews = Math.max(mostReviews, due.length)
    reviews += due.length
    for (const x of due) answer(x.conceptId, (at += 60_000))
    let asked = 0
    for (const k of c.concepts) { // up to 20 new questions a day, one topic after the other
      while (asked < 20 && !conceptCleared(ev, k.id)) { answer(k.id, (at += 60_000)); asked++ }
    }
  }
  return { c, ev, mostReviews, reviews, cleared: c.concepts.filter((k) => conceptCleared(ev, k.id)).length }
}

describe('60 days', () => {
  for (const who of Object.keys(LEARNERS) as (keyof typeof LEARNERS)[]) {
    for (const topics of [1, 6, 64]) {
      it(`${who} learner, ${topics} topics: reaches the end, review stays small, every next date is sensible`, () => {
        const r = run(who, topics)
        expect(r.cleared).toBe(topics)
        expect(r.reviews).toBeGreaterThanOrEqual(topics) // reviews do come round
        if (topics === 6) expect(r.mostReviews).toBeLessThanOrEqual(15)
        for (const k of r.c.concepts) {
          const mem = replay(reviewsOf(r.ev.filter((e) => e.conceptId === k.id)))!
          expect(dueAt(mem) - mem.at).toBeGreaterThan(DAY / 4) // not back within hours
          if (who === 'good') expect(dueAt(mem) - mem.at).toBeGreaterThan(3 * DAY) // right answers push the date days ahead
          expect(dueAt(mem) - mem.at).toBeLessThan(365 * DAY)
        }
      })
    }
  }
  it('nobody is stuck: after 200 wrong answers, a short run of right ones still clears the topic', () => {
    const ev: Evidence[] = Array.from({ length: 200 }, (_, i) => ({ conceptId: 'c.0', itemId: `w${i}`, rung: 0, kind: 'core', correct: false, hintsUsed: 3, session: 's', at: START + i }))
    let n = 0
    while (!conceptCleared(ev, 'c.0') && n < 30) ev.push({ conceptId: 'c.0', itemId: `r${n}`, rung: 0, kind: KINDS[n % 3], correct: true, hintsUsed: 0, session: 's', at: START + 1000 + n++ })
    expect(n).toBeLessThanOrEqual(12)
  })
  it('an exam today, the change to summer time and a clock set back', () => {
    vi.stubEnv('TZ', 'Europe/Berlin') // in UTC no day is 23 hours long, so the check could not fail
    onTestFinished(() => { vi.unstubAllEnvs() })
    expect(new Date(2027, 2, 27).getTimezoneOffset() - new Date(2027, 2, 29).getTimezoneOffset()).toBe(60)
    const c = { ...course(6), examDate: '2027-03-29' }
    expect(examDays(c, new Date(2027, 2, 29, 0, 30).getTime())).toBe(0)
    expect(examDays(c, new Date(2027, 2, 27, 23, 30).getTime())).toBe(2)
    expect(todayPlan(c, [], new Date(2027, 2, 29, 9).getTime())).toMatchObject({ days: 0, fresh: 1 }) // no days left to spread them over: one at a time
    const r = run('good', 6, 10)
    expect(() => dueConcepts([r.c], r.ev, START - 400 * DAY)).not.toThrow()
    expect(dueConcepts([r.c], r.ev, START - 400 * DAY)).toEqual([])
  })
  it('10,000 answers are read in under a second', () => {
    const c = course(64)
    const ev: Evidence[] = Array.from({ length: 10_000 }, (_, i) => ({ conceptId: `c.${i % 64}`, itemId: `i${i}`, rung: 0, kind: KINDS[i % 3], correct: i % 5 > 0, hintsUsed: 0, session: `s${i % 60}`, at: START + Math.floor(i / 170) * DAY + i }))
    const from = performance.now()
    dueConcepts([c], ev, START + 61 * DAY)
    expect(performance.now() - from).toBeLessThan(1000)
  })
})
