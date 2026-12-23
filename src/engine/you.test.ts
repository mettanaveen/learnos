import { expect, it } from 'vitest'
import type { Course, Evidence } from '../types.ts'
import { cardText, youOf } from './you.ts'

const course = { id: 'm', title: 'Maths', subject: 'Maths', concepts: [{ id: 'm.a', title: 'Slopes' }, { id: 'm.b', title: 'Limits' }, { id: 'm.c', title: 'Series' }] } as unknown as Course
const DAY = 864e5
const ev = (conceptId: string, n: number, correct: boolean, kind = 'core'): Evidence => ({ itemId: `${conceptId}.${n}`, conceptId, rung: 0, kind, correct, hintsUsed: 0, at: n * DAY, session: `s${n}` }) as Evidence
const good = (id: string, from = 0) => [0, 1, 2, 3, 4, 5].map((i) => ev(id, from + i, true, ['core', 'transfer', 'why'][i % 3]))

it('sorts by what the answers show, and notices a changed mind', () => {
  const y = youOf([course], [...good('m.a'), ev('m.b', 0, false), ...good('m.b', 1), ev('m.c', 0, true)])
  expect(y.can).toEqual([['Maths', expect.any(Array)]])
  expect(y.can[0][1].map((r) => r.title).sort()).toEqual(['Limits', 'Slopes'])
  expect(y.turned.map((r) => r.title)).toEqual(['Limits'])
  expect(y.now.map((r) => r.title)).toEqual(['Series'])
  expect(cardText('Asha', 'GATE', y)).toBe(`Asha: what I can do\nWorking toward: GATE\n\nMaths\n- ${y.can[0][1][0].title}\n- ${y.can[0][1][1].title}\n\nGot wrong at first, understand now\n- Limits`)
})
it('is empty, not wrong, with no answers', () => { expect(youOf([course], [])).toEqual({ can: [], turned: [], now: [] }); expect(cardText('', '', youOf([], []))).toBe('What I can do') })
