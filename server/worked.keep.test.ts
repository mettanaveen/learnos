import { describe, expect, it } from 'vitest'
import { cleanWorked } from './sealmore.ts'
import { applyPatches, repairLesson } from './repair.ts'

const run = (answer: string, calc: string) => cleanWorked([{ problem: 'p', steps: [{ do: 'a', why: 'b' }], answer, writeAs: answer, calc }], 3)
describe('worked answers are never rewritten', () => {
  it.each([['1.8 × 10^6 J', '0.5*1000*60^2'], ['$1.8 \\times 10^{6}\\ \\mathrm{J}$', '0.5*1000*60^2'], ['1.8×10⁶ J', '1800000'], ['1.5 kJ', '1500'], ['$1.5\\ \\mathrm{kJ}$', '1500'], ['3/4', '0.75'], ['$\\frac{3}{4}$', '0.75'], ['20%', '0.2'],
    ['a = 3 m/s^2', '2.94'], ['7.2 km/h', '2'], ['15\\,000 J', '15000'], ['$2\\sqrt{3}$', '2*sqrt(3)'], ['$F = 5\\ \\mathrm{N}$', '10*sind(30)'], ['12,500 W', '12500']])('%s agrees with %s', (answer, calc) => {
    const r = run(answer, calc)
    expect(r.worked[0]).toMatchObject({ answer, writeAs: answer, calc })
    expect(r.defects).toEqual([])
  })
  it.each([['5 N', '10*sin(30)'], ['-3', '3'], ['$4\\ \\mathrm{m/s^2}$', '2'], ['240 km/h', '120/2'], ['1.5 kJ', '15']])('%s disagrees with %s: text kept, flagged', (answer, calc) => {
    const r = run(answer, calc)
    expect(r.worked[0]).toMatchObject({ answer, writeAs: answer })
    expect(r.worked[0].unchecked).toBe(true)
    expect(cleanWorked(r.worked, 3).defects).toEqual(r.defects) // found again on the next seal
    expect(r.defects[0].code).toBe('CALC_MISMATCH')
  })
  it('a repair that fixes something else does not lose the mismatch', async () => {
    const raw: any = { rungs: [{ rung: 3, explanation: 'e', items: [], worked: [{ problem: 'p', steps: [{ do: 'a', why: 'b' }], answer: '5 N', calc: '10*sin(30)' }] }] }
    const seal = (x: any) => { const w = cleanWorked(x.rungs[0].worked, 3); x.rungs[0].worked = w.worked; return { ...x, defects: w.defects } }
    const rep = await repairLesson(raw, seal(raw), { ask: async () => ({ patches: [{ op: 'addTeachingPart', rung: 3, part: 'More.' }] }), seal, fence: (t) => t, saver: true })
    expect(rep.sealed.rungs[0].worked[0].unchecked).toBe(true)
    expect(rep.remaining.map((d) => d.code)).toContain('CALC_MISMATCH')
  })
  it('a repaired solution with the same problem replaces the old one', () => {
    const raw = { rungs: [{ rung: 3, explanation: 'e', worked: [{ problem: 'p', steps: [], answer: '4' }, { problem: 'q', steps: [], answer: '1' }] }] }
    const out = applyPatches(raw, [{ op: 'addWorked', rung: 3, worked: { problem: 'p', steps: [], answer: '3' } }]).raw
    expect(out.rungs[0].worked.map((w: any) => w.answer)).toEqual(['3', '1'])
  })
})
