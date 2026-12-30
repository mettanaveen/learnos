// "Is this answer right?": at most one line is made wrong on purpose.
import { describe, expect, it } from 'vitest'
import { calcMatches } from './calc.ts'
import { cleanNumerical } from './numerical.ts'
import { plant } from './plant.ts'

const make = (steps: [string, number][]) => cleanNumerical({ problem: 'p', unit: 'N', answer: steps.at(-1)![1], steps: steps.map(([expr, result]) => ({ text: 'Work it out', expr, result, unit: 'N' })) })!
const EXAMPLES = [make([['1200*3', 3600], ['s1/4', 900]]), make([['9.81*2', 19.62], ['s1+10', 29.62], ['s2^2', 877.34]]), make([['12-20', -8], ['s1*1.6e-19', -1.28e-18]]), make([['1/3', 0.33333], ['s1*3000000', 1000000], ['s2-5', 999995]])]
const seeded = (n: number) => () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

describe('plant', () => {
  it('makes exactly the named line wrong, or none', () => {
    let none = 0, all = 0
    for (let s = 0; s < 1000; s++) {
      const n = EXAMPLES[s % EXAMPLES.length], p = plant(n, seeded(s))
      if (!p) continue
      all++
      if (p.wrong === null) none++
      expect(p.lines).toHaveLength(n.steps.length)
      expect(p.lines.flatMap((l, i) => (calcMatches(l.expr, l.result) ? [] : [i]))).toEqual(p.wrong === null ? [] : [p.wrong])
      expect(p.right.every((l) => calcMatches(l.expr, l.result))).toBe(true)
    }
    expect(all).toBeGreaterThan(950)
    expect(none / all).toBeGreaterThan(0.2); expect(none / all).toBeLessThan(0.3)
  })
  it('gives the same result for the same start', () => expect(plant(EXAMPLES[1], seeded(5))).toEqual(plant(EXAMPLES[1], seeded(5))))
  it('takes only 2 to 6 steps that are all verified', () => {
    expect(plant({ ...EXAMPLES[0], steps: EXAMPLES[0].steps.slice(0, 1) }, seeded(1))).toBeNull()
    expect(plant({ ...EXAMPLES[0], steps: Array(7).fill(EXAMPLES[0].steps[0]) }, seeded(1))).toBeNull()
    expect(plant({ ...EXAMPLES[0], steps: [EXAMPLES[0].steps[0], { ...EXAMPLES[0].steps[1], verified: false }] }, seeded(1))).toBeNull()
  })
})
