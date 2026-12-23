import { describe, expect, it } from 'vitest'
import { evalCalc, evalWith } from './calc.ts'
import { gradeNumber } from './grade.ts'
import { checkCalc } from '../../server/sealmore.ts'
import type { Item } from '../types.ts'

const q = (answerNumber: number): Item => ({ id: 'i', kind: 'core', type: 'number', prompt: '', answerNumber, referenceAnswer: '', hints: [], afterwards: '' })
describe('a calculation that comes to zero is exactly zero', () => {
  it.each(['50*2*cosd(90)', 'sin(pi)', 'cos(pi/2)', '10*sind(180)', 'sind(360)', 'tan(pi)', '0.3-0.1-0.2', '1000.1-1000-0.1', '1.1+2.2-3.3'])('%s', (e) => {
    expect(evalCalc(e)).toBe(0)
    expect(gradeNumber(q(checkCalc({ calc: e }, 0) as number), '0')).toBe(true)
  })
  it('a drill too', () => expect(evalWith('f*2*cosd(b)', { f: 50, b: 90 })).toBe(0))
  it('dividing by it is an error, not a huge number', () => expect(evalCalc('1/cosd(90)')).toBeNull())
})
describe('real small numbers stay', () => {
  it.each([['1.6e-19', 1.6e-19], ['1.6e-19*2', 3.2e-19], ['2e-19-1e-19', 1e-19], ['sin(1e-16)', 1e-16], ['1e20-1e20+5', 5], ['1e-12+0', 1e-12], ['1.000001-1', 1e-6], ['cosd(89.999)', 1.7453e-5]])('%s', (e, want) => {
    expect(evalCalc(e)! / want).toBeCloseTo(1, 4)
  })
})
