import { afterEach, expect, it } from 'vitest'
import type { Course, Evidence } from '../types.ts'
import { DEFAULT_CONFIG, DEMO_CONFIG, topMastered } from './depth.ts'
import { forgetCleared, rememberRungs, rememberSkipped, rememberTestedOut } from './complete.ts'
import { countShown, PROOF, shownOf } from './shown.ts'
import { cardText, youOf } from './you.ts'

const DAY = 86400_000
const course = { id: 'c', title: 'C', subject: 'S', depth: 'basic', intent: { stage: 'high' }, concepts: [{ id: 'c.a', title: 'A', prereqs: [] }, { id: 'c.b', title: 'B', prereqs: [] }] } as unknown as Course
const step = (rung: number, more: object = {}): Evidence[] => [0, 1, 2].map((i) => ({ itemId: `${rung}.${i}`, conceptId: 'c.a', rung, kind: (['core', 'transfer', 'why'] as const)[i], correct: true, hintsUsed: 0, session: 's' + i, at: 1000 + i * DAY, ...more }))
afterEach(() => { forgetCleared('c.a'); rememberRungs('c.a', []) })

it('one step of three is not the whole topic', () => {
  expect(shownOf(step(0), course, 'c.a')).toMatchObject({ mark: 'part', text: 'Understood to Notice, step 1 of 3' })
  expect(countShown(step(0), course, course.concepts)).toBe('0 of 2 topics understood, 1 in part')
})
it('every step: understood', () => {
  const all = [...step(0), ...step(1), ...step(2)]
  expect(shownOf(all, course, 'c.a')).toMatchObject({ mark: 'full', text: 'Understood, all 3 steps' }); expect(countShown(all, course, course.concepts)).toBe('1 of 2 topics understood')
  expect(shownOf([...step(0), ...step(2)], course, 'c.a').mark).toBe('part') // one step in between is missing
})
it('nothing yet, started, tested out: each has its own word', () => {
  expect(shownOf([], course, 'c.a')).toMatchObject({ mark: 'none', text: 'Not started' })
  expect(shownOf(step(0).slice(0, 1), course, 'c.a')).toMatchObject({ mark: 'started', text: 'Started' })
  rememberTestedOut('c.a'); expect(shownOf([], course, 'c.a')).toMatchObject({ mark: 'tested', text: 'Tested out' })
})
it('skipped stays skipped until the topic is worked on again', () => {
  const ev = step(0).slice(0, 1)
  rememberSkipped('c.a', 5000); expect(shownOf(ev, course, 'c.a')).toMatchObject({ mark: 'skipped', text: 'Skipped' })
  expect(shownOf(step(0).map((e) => ({ ...e, at: e.at - DAY * 3 })), course, 'c.a').text).toBe('Understood to Notice, step 1 of 3, then skipped')
  expect(shownOf([...ev, { ...ev[0], itemId: 'z', at: 6000 }], course, 'c.a').mark).toBe('started')
})
it('answers from demo mode never count for "understood"', () => {
  const d = step(0, { demo: true })
  expect(topMastered(d, 'c.a', [0], DEFAULT_CONFIG)).toBe(-1); expect(topMastered(d, 'c.a', [0], DEMO_CONFIG)).toBe(0)
})
it('the copied text says what it proves, and only when it says anything', () => {
  expect(cardText('', '', youOf([course], step(0))).split('\n').at(-1)).toBe(PROOF); expect(PROOF).toMatch(/not supervised/)
  expect(cardText('', '', youOf([], []))).toBe('What I can do')
})
