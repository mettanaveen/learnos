import { describe, expect, it } from 'vitest'
import type { Evidence } from '../types.ts'
import { conceptComplete, progressOf, rememberRungs, rememberCounted, rememberTestedOut, rememberTried, rungsFor, settleFinished, stepsOf } from './complete.ts'
import { topicReached } from './depth.ts'

// n answers on a rung, `right` of them correct, each a distinct item
const run = (rung: number, n: number, right: number, conceptId = 'a'): Evidence[] =>
  Array.from({ length: n }, (_, i) => ({ itemId: `${rung}-${i}`, conceptId, rung, kind: i === 1 ? 'why' : 'core', correct: i < right, hintsUsed: 0, session: 's', at: i + 1 }))

describe('conceptComplete', () => {
  it('is not complete with only some steps passed', () => expect(conceptComplete(run(0, 4, 4), 'a', [0, 1])).toBe(false))
  it('is complete when every step is passed', () => expect(conceptComplete([...run(0, 4, 4), ...run(1, 4, 4)], 'a', [0, 1])).toBe(true))
  it('74% is not enough, 75% is', () => {
    expect(conceptComplete(run(0, 100, 74).slice(-6).map((e, i) => ({ ...e, correct: i < 4 })), 'a', [0])).toBe(false) // 4 of 6
    expect(conceptComplete(run(0, 4, 3), 'a', [0])).toBe(true) // 3 of 4
  })
  it('only counts the steps up to the course depth', () => {
    const basic = { depth: 'basic', intent: { stage: 'high' } } // ceiling 2: steps 0..2
    expect(rungsFor(basic)).toEqual([0, 1, 2])
    expect(conceptComplete([...run(0, 4, 4), ...run(1, 4, 4), ...run(2, 4, 4)], 'a', rungsFor(basic))).toBe(true)
    expect(conceptComplete([...run(0, 4, 4), ...run(1, 4, 4)], 'a', rungsFor(basic))).toBe(false)
  })
  it('the next topic stays closed until the earlier one is complete', () => {
    const c = { depth: 'basic', intent: { stage: 'high' }, concepts: [{ id: 'a', prereqs: [] }, { id: 'b', prereqs: ['a'] }] }
    expect(topicReached(run(0, 4, 2), c, 'b')).toBe(false)
    expect(topicReached(run(0, 4, 4), c, 'b')).toBe(true) // cleared on the first level is enough
  })
})

describe('steps a concept really has', () => {
  const c = { depth: 'advanced', intent: { stage: 'high' } } // ceiling 6
  it('a step not written yet still counts; one the writer left out does not', () => {
    rememberRungs('t', [0])
    expect(stepsOf(c, 't')).toEqual([0, 1, 2, 3, 4, 5, 6])
    rememberRungs('t', [0, 1, 2]); rememberTried('t', [0, 1, 2, 3, 4])
    expect(stepsOf(c, 't')).toEqual([0, 1, 2, 5, 6])
    rememberRungs('t', [0, 1, 2, 6]); rememberTried('t', [5, 6])
    expect(stepsOf(c, 't')).toEqual([0, 1, 2, 6])
  })
  it('a topic finished in an older version stays finished, an unfinished one gets its steps back', () => {
    const topics = ['old1', 'old2', 'old3', 'new1', 'low'].map((id) => ({ id, prereqs: [] }))
    for (const k of topics) rememberRungs(k.id, [0, 1])
    rememberRungs('low', [0, 1, 2, 3]) // written before the depth was lowered
    rememberCounted('new1')
    const two = (id: string, n = 4) => [...run(0, 4, 4, id), ...run(1, 4, n, id)]
    const all = [...two('old1'), ...two('old2', 1), ...two('new1'), ...two('low'), ...run(2, 4, 4, 'low')]
    settleFinished([{ ...c, concepts: topics.slice(0, 4) }, { depth: 'basic', intent: c.intent, concepts: topics.slice(4) }], all)
    expect(stepsOf(c, 'old1')).toEqual([0, 1])
    expect(conceptComplete(all, 'old1', stepsOf(c, 'old1'))).toBe(true)
    for (const id of ['old2', 'old3', 'new1']) expect(stepsOf(c, id)).toHaveLength(7)
    expect(stepsOf({ depth: 'basic', intent: c.intent }, 'low')).toEqual([0, 1, 2])
    rememberRungs('old1', [0, 1, 2]); rememberCounted('old1') // a new step was written: it is open again
    expect(stepsOf(c, 'old1')).toHaveLength(7)
  })
  it('a theory-only concept completes after its own steps, and the line follows them', () => {
    const steps = [0, 1, 2]
    const all = [...run(0, 4, 4, 'z'), ...run(1, 4, 4, 'z')]
    expect(progressOf(all, 'z', steps)).toEqual([true, true, false])
    expect(conceptComplete([...all, ...run(2, 4, 4, 'z')], 'z', steps)).toBe(true)
  })
})

describe('one source of truth for completion', () => {
  const ultra = { depth: 'ultra', intent: { stage: 'high' } }
  const all = (id: string, rs: number[]) => rs.flatMap((r) => run(r, 4, 4, id))
  it('ultra asks for steps 0..7', () => expect(rungsFor(ultra)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]))
  it('a course without intent falls back to steps 0..2', () => expect(rungsFor({})).toEqual([0, 1, 2]))
  it('a medium theory topic completes after steps 0-2 once the writer left out the rest', () => {
    const c = { depth: 'medium', intent: { stage: 'high' }, concepts: [{ id: 'm1', prereqs: [] }, { id: 'm2', prereqs: ['m1'] }] }
    rememberRungs('m1', [0, 1, 2])
    expect(topicReached(run(0, 4, 2, 'm1'), c, 'm2')).toBe(false)
    const done = all('m1', [0, 1, 2])
    expect(conceptComplete(done, 'm1', stepsOf(c, 'm1'))).toBe(false) // not asked for yet, or it failed
    rememberTried('m1', [3, 4])
    expect(conceptComplete(done, 'm1', stepsOf(c, 'm1'))).toBe(true)
    expect(topicReached(done, c, 'm2')).toBe(true) // the card's answer and the gate agree
  })
  it('a passed test-out completes the topic and unlocks the next, and later answers never undo it', () => {
    const c = { depth: 'basic', intent: { stage: 'high' }, concepts: [{ id: 't1', prereqs: [] }, { id: 't2', prereqs: ['t1'] }] }
    const ev = run(0, 3, 2, 't1').slice(0, 2)
    expect(topicReached(ev, c, 't2')).toBe(false)
    rememberTestedOut('t1')
    expect(topicReached(ev, c, 't2')).toBe(true)
    expect(conceptComplete([...ev, ...run(1, 4, 0, 't1')], 't1', stepsOf(c, 't1'))).toBe(true)
  })
})
