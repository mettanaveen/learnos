import { afterEach, describe, expect, it, vi } from 'vitest'
import { examDays, todayLine, todayPlan } from './review.ts'
import type { Course, Evidence } from '../types.ts'

const DAY = 24 * 3600 * 1000
const noon = new Date(2026, 4, 10, 12).getTime()
const date = (d: number) => { const t = new Date(2026, 4, 10 + d); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }
const course = (topics: number, inDays: number | null, extra = 0): Course => ({ id: 'k', subject: 's', query: 'q', title: 'T', intent: {} as any, addedFromClass: {}, createdAt: 0, lastActiveAt: 0, ...(inDays === null ? {} : { examDate: date(inDays) }),
  concepts: [...Array(topics + extra)].map((_, i) => ({ id: `k.${i}`, title: `t${i}`, oneLine: '', prereqs: [], ...(i >= topics ? { extra: true } : {}) })) })
// Answers that finish the first step of a topic, given `ago` days before.
const done = (id: number, ago: number): Evidence[] => ['core', 'why', 'transfer', 'core'].map((kind, i) => ({ itemId: `${id}-${i}`, conceptId: `k.${id}`, rung: 0, kind: kind as 'core', correct: true, hintsUsed: 0, session: `s${ago}`, at: noon - ago * DAY + i, answer: 'x', ms: 1 }))
const begun = (id: number, ago: number) => done(id, ago).slice(0, 1)
const plan = (c: Course, ev: Evidence[] = [], now = noon) => todayPlan(c, ev, now)
const line = (c: Course, ev: Evidence[] = [], now = noon) => { const p = plan(c, ev, now); return p && todayLine(p) }
afterEach(() => vi.useRealTimers())

describe('today, for a course with an exam date', () => {
  it('spreads new topics up to the last days, which are for review', () => {
    expect(line(course(11, 18))).toBe('Exam in 18 days, 11 topics left: 1 new topic today')
    expect(line(course(14, 18), [0, 1, 2].flatMap((i) => done(i, 9)))).toBe('Exam in 18 days, 11 topics left: 1 new topic and 3 reviews today')
    expect(plan(course(30, 18))!.fresh).toBe(2) // 15 days for 30 topics, 3 days kept
  })
  it('more topics than days: several a day, and all fit before the last days', () => {
    expect(line(course(30, 5))).toBe('Exam in 5 days, 30 topics left: 8 new topics today')
    for (const [topics, days] of [[30, 5], [11, 18], [7, 7], [100, 2], [1, 40], [23, 11]]) {
      let ev: Evidence[] = [], n = 0
      for (let d = 0; d < days; d++) { const f = todayPlan(course(topics, days), ev, noon + d * DAY)!.fresh; for (let i = 0; i < f; i++) ev = [...ev, ...done(n++, -d)] }
      expect(n).toBe(topics)
    }
  })
  it('exam tomorrow and today: no new topics, only reviews', () => {
    expect(line(course(4, 1), done(0, 9))).toBe('Exam tomorrow, 3 topics left: 1 review today')
    expect(line(course(4, 0), done(0, 9))).toBe('Exam today, 3 topics left: 1 review today')
    expect(line(course(4, 1), done(0, 0))).toBe('Exam tomorrow, 3 topics left: nothing more planned today')
    expect(line(course(4, 1))).toBe('Exam tomorrow, 4 topics left: 1 new topic today') // nothing learned yet, so nothing to review
  })
  it('everything done', () => {
    expect(line(course(2, 9), [...done(0, 0), ...done(1, 0)])).toBe('Exam in 9 days, no topics left: nothing more planned today')
    expect(line(course(2, 9), [...done(0, 9), ...done(1, 9)])).toBe('Exam in 9 days, no topics left: 2 reviews today')
  })
  it('date passed, none, or not a date: no line', () => {
    expect([plan(course(3, -1)), plan(course(3, null)), plan({ ...course(3, 1), examDate: 'soon' }), plan({ ...course(3, 1), concepts: [] })]).toEqual([null, null, null, null])
  })
  it('a topic started today counts for today, and the number does not grow again', () => {
    expect(plan(course(30, 5), done(0, 0))!.fresh).toBe(7)
    expect(plan(course(11, 18), done(0, 0))!.fresh).toBe(0)
    expect(plan(course(11, 18), [...done(0, 0), ...done(1, 0)])!.fresh).toBe(0) // more than planned is fine
    expect(plan(course(11, 18), done(0, 0), noon + DAY)!.fresh).toBe(1)
  })
  it('a topic that was begun is left but not new; optional topics do not count', () => {
    expect(line(course(1, 9, 4), begun(0, 0))).toBe('Exam in 9 days, 1 topic left: finish what you started')
    expect(plan(course(2, 9, 4))).toMatchObject({ left: 2, fresh: 1 })
  })
  it('counts days by the calendar, at every hour', () => {
    for (const h of [0, 7, 23]) expect([0, 1, 6].map((d) => examDays(course(1, d), new Date(2026, 4, 10, h, 30).getTime()))).toEqual([0, 1, 6])
  })
})
