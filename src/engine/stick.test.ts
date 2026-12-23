import { expect, it } from 'vitest'
import type { Course, Evidence, Item } from '../types.ts'
import { firstWrong, freshAmong, freshFor, lastStick, stickList } from './stick.ts'
import { cardText, youOf } from './you.ts'

const DAY = 864e5, T = 1.7e12
const course = { id: 'm', title: 'Maths', subject: 'Maths', concepts: [{ id: 'm.a', title: 'Slopes' }, { id: 'm.b', title: 'Limits' }] } as unknown as Course
const ev = (id: string, n: number, at: number, correct = true, o: Partial<Evidence> = {}): Evidence => ({ itemId: `${id}.${n}`, conceptId: id, rung: 0, kind: (['core', 'transfer', 'why'] as const)[n % 3], correct, hintsUsed: 0, at, session: `s${at}`, ...o })
const passed = (id: string, at = T) => [0, 1, 2].map((n) => ev(id, n, at + n))

it('a passed topic is ready a week after the last work on it, not before', () => {
  const e = passed('m.a')
  const last = T + 2
  expect(stickList([course], e, last + 7 * DAY - 1).ready).toEqual([])
  expect(stickList([course], e, last + 7 * DAY - 1).waiting.map((x) => x.title)).toEqual(['Slopes'])
  expect(stickList([course], e, last + 7 * DAY).ready).toMatchObject([{ conceptId: 'm.a', rung: 0, days: 7 }])
  expect(stickList([course], [...e, ev('m.a', 5, last + 3 * DAY)], last + 8 * DAY).ready).toEqual([]) // any later work on the topic starts the week again
})
it('leaves out topics not passed, topics just missed, and puts the longest wait first', () => {
  expect(stickList([course], [ev('m.a', 0, T)], T + 30 * DAY).ready).toEqual([])
  expect(stickList([course], [...passed('m.a'), ev('m.a', 9, T + DAY, false)], T + 30 * DAY).ready).toEqual([])
  expect(stickList([course], [...passed('m.a', T + DAY), ...passed('m.b')], T + 30 * DAY).ready.map((x) => x.title)).toEqual(['Limits', 'Slopes'])
})
it('once it holds up the next check waits a month, and the page says how long it lasted', () => {
  const at = T + 9 * DAY + 5, e = [...passed('m.a'), ev('m.a', 9, at, true, { source: 'stick' })]
  expect(lastStick(e, 'm.a')).toEqual({ ok: true, at, days: 9 })
  expect(stickList([course], e, at + 29 * DAY).ready).toEqual([])
  expect(stickList([course], e, at + 30 * DAY).ready).toHaveLength(1)
  const y = youOf([course], [...e, ...[0, 1, 2].map((n) => ev('m.a', 20 + n, T - (3 - n) * DAY))])
  expect(cardText('', '', y)).toMatch(/held up 9 days later/)
})
it('remembers the first wrong answer in the learner’s own words, never the later check', () => {
  expect(firstWrong([ev('m.a', 0, T, false, { answer: ' it  shrinks ' }), ev('m.a', 1, T + 1, false, { answer: 'x' })], 'm.a')).toBe('it shrinks')
  expect(firstWrong([ev('m.a', 0, T, false, { answer: 'late', source: 'stick' }), ev('m.a', 1, T, false)], 'm.a')).toBe('')
})
it('picks a question never met, one with a fixed answer first', () => {
  const q = (id: string, prompt: string, type: Item['type'], kind: Item['kind'] = 'core') => ({ id, prompt, type, kind, hints: [], referenceAnswer: '', afterwards: '' }) as Item
  const items = [q('m.a.0', 'Old one', 'mcq'), q('n1', 'old  ONE', 'mcq'), q('n2', 'Written', 'text', 'transfer'), q('n3', 'Choice', 'mcq'), q('n4', 'New place', 'number', 'transfer')]
  const pack = { id: 'm.a', rungs: [{ rung: 0, items }] } as any
  expect(freshFor(pack, [ev('m.a', 0, T)], 'm.a', 0)?.id).toBe('n4')
  expect(freshFor({ ...pack, rungs: [{ rung: 0, items: items.slice(0, 2) }] }, [ev('m.a', 0, T)], 'm.a', 0)).toBeNull() // the same words under a new id are not new
  expect(freshFor(null, [], 'm.a', 0)).toBeNull()
  expect(freshAmong(items, ['New place', 'Choice', 'old one'])?.id).toBe('n2')
})
