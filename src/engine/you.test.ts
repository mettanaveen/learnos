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
expect(y.can[0][1][0]).toMatchObject({ top: 0, step: 1 })
  expect(y.can[0][1][0].steps).toBeGreaterThan(1) // one step shown is not the whole topic
  const t = cardText('Asha', 'GATE', y)
  expect(t).toMatch(/^Asha: what I can do\nWorking toward: GATE\n\nMaths\n/)
  expect(t).toMatch(/- Slopes \(Notice, step 1 of \d; last right .+\)/)
  expect(t).toMatch(/Got wrong at first, understand now\n- Limits \([^\n]*step \d of \d\)\n\n.*not supervised\.$/)
})
it('is empty, not wrong, with no answers', () => { expect(youOf([course], [])).toEqual({ can: [], again: [], turned: [], now: [] }); expect(cardText('', '', youOf([], []))).toBe('What I can do') })
it('a later miss moves a topic to Check again, and one right answer moves it back', () => {
  const missed = youOf([course], [...good('m.a'), ev('m.a', 20, false)])
  expect(missed.can).toEqual([])
  expect(missed.again.map((r) => r.title)).toEqual(['Slopes'])
  const back = youOf([course], [...good('m.a'), ev('m.a', 20, false), ev('m.a', 21, true)])
  expect(back.can[0][1].map((r) => r.title)).toEqual(['Slopes'])
  expect(back.again).toEqual([])
  expect(back.can[0][1][0].right).toBe(21 * DAY)
})
