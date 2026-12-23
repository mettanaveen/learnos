import { describe, expect, it } from 'vitest'
import { gradeSealed, sealItem } from './seal.ts'
import { gradeNumber } from '../src/engine/grade.ts'
import type { Item } from '../src/types.ts'

const text = () => sealItem({ type: 'text', kind: 'why', prompt: 'Why does current fall?', referenceAnswer: 'Higher resistance opposes the flow of charge at the same voltage', afterwards: 'x' }) as any
const OWN = 'it gets harder for electrons to squeeze through the wire'
// a grader that answers from a list, counting its calls
const grader = (...verdicts: (string | Error)[]) => {
  let calls = 0
  const fn = async () => { const v = verdicts[Math.min(calls++, verdicts.length - 1)]; if (v instanceof Error) throw v; return { verdict: v, feedback: 'ok' } }
  return { fn, calls: () => calls }
}

describe('second look at written answers', () => {
  it('rechecks a "wrong" answer written in own words, and takes the recheck', async () => {
    const g = grader('incorrect', 'correct')
    const r = await gradeSealed(text().keyId, undefined, OWN, g.fn)
    expect(g.calls()).toBe(2)
    expect(r.verdict).toBe('correct')
  })
  it('keeps the first grade when the recheck also says wrong, or fails', async () => {
    const same = grader('incorrect', 'incorrect')
    expect((await gradeSealed(text().keyId, undefined, OWN, same.fn)).verdict).toBe('incorrect')
    const broken = grader('incorrect', new Error('provider down'))
    expect((await gradeSealed(text().keyId, undefined, OWN, broken.fn)).verdict).toBe('incorrect')
  })
  it('makes no second call for an unrelated answer or a right one', async () => {
    const off = grader('incorrect', 'correct')
    await gradeSealed(text().keyId, undefined, 'because magnets are cold', off.fn)
    expect(off.calls()).toBe(1)
    const reversed = grader('incorrect', 'correct') // the reference's own words, still marked wrong: often the wrong way round
    expect((await gradeSealed(text().keyId, undefined, 'charge flow opposes higher resistance at the same voltage', reversed.fn)).verdict).toBe('incorrect')
    expect(reversed.calls()).toBe(1)
    const twice = grader('incorrect'), q = text().keyId // once per question
    await gradeSealed(q, undefined, OWN, twice.fn); await gradeSealed(q, undefined, OWN, twice.fn)
    expect(twice.calls()).toBe(3)
    const right = grader('correct')
    await gradeSealed(text().keyId, undefined, 'resistance opposes the flow of charge', right.fn)
    expect(right.calls()).toBe(1)
  })
})

describe('typed numbers in other units', () => {
  const item = (answerNumber: number, answerUnit: string) => ({ type: 'number', prompt: 'x', answerNumber, answerUnit } as Item)
  it.each([
    ['500 mA', 0.5, 'A', true], ['0.5 A', 0.5, 'A', true], ['0.5', 0.5, 'A', true], ['2 km', 2000, 'm', true],
    ['250 ms', 0.25, 's', true], ['5 s', 5, 'm', false], ['600 mA', 0.5, 'A', false],
  ])('%s for %s %s is %s', (typed, n, u, ok) => expect(gradeNumber(item(n as number, u as string), typed as string)).toBe(ok))
})
