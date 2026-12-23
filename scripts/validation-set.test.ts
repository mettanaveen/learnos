// Validation set: the quality checks must PASS known-good lessons and CATCH known-bad ones.
// A case a check fails to catch is it.skip with a "gap:" comment (production code is not changed here).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { checkConcept, checkOutline, checkText } from './golden-checks.ts'
import { calcMatches, evalWith } from '../src/engine/calc.ts'
import { reversedRelation, supports } from '../src/engine/cites.ts'
import { gradeNumber } from '../src/engine/grade.ts'
import { leaksAny, overlapsReference } from '../src/engine/leak.ts'
process.env.LEARNOS_KEYS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'learnos-val-')), 'keys.json')
const { sealItem, gradeSealed, peekKey } = await import('../server/seal.ts')

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'reference')
const SUBJECTS = ['mechanics', 'chemistry', 'calculus', 'statistics', 'economics']
const refs: Record<string, any[]> = Object.fromEntries(SUBJECTS.map((s) => [s, JSON.parse(fs.readFileSync(path.join(dir, s + '.json'), 'utf8'))]))
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))
const never = async () => { throw new Error('model must not be called') }
const EXPL = 'Speed tells us how much distance is covered in each unit of time, so a bus that goes faster covers the same road in less time and a slower one needs longer to arrive.'
// a lesson as the client sees it: sealed items (no keys) inside one rung
const wrap = (items: any[], extra: object = {}) => ({ title: 'Lesson', context: 'Everyday life', rungs: [{ rung: 0, label: 'Notice', predict: 'What will happen?', example: 'A bus ride.', explanation: EXPL, items, ...extra }] })
const seal = (raw: any) => { const s: any = sealItem(clone(raw)); if (!s) throw new Error('sealItem dropped ' + raw.prompt); return s }
const lessonOf = (subject: string) => wrap(refs[subject].slice(0, 2).map((p) => seal(p.item)))
const mcq = (options: string[], extra: object = {}) => ({ type: 'mcq', kind: 'core', prompt: 'Which one is right here?', options, correctIndex: 0, hints: ['think', 'again', 'once more'], afterwards: 'because', ...extra })
const num = (answerNumber: number, answerUnit: string | null, extra: object = {}) => ({ type: 'number', kind: 'core', prompt: 'How large is the value?', answerNumber, answerUnit, hints: ['a', 'b'], afterwards: 'x', ...extra })
const mutate = (fn: (l: any) => void) => { const l: any = lessonOf('mechanics'); fn(l); return l }

describe('GOOD: reference lessons pass every structural check', () => {
  it.each(SUBJECTS)('%s lesson passes checkConcept and checkText', (s) => {
    const l = lessonOf(s)
    expect(checkConcept(l)).toEqual([])
    expect(checkText(l)).toEqual([])
  })
  it('every reference problem is kept by sealItem and its raw prompt/hints/options are clean text', () => {
    for (const p of SUBJECTS.flatMap((s) => refs[s]).filter((p) => !p.formula)) { expect(sealItem(clone(p.item)), p.id).not.toBeNull(); expect(checkText({ prompt: p.item.prompt, hints: p.item.hints, options: p.item.options }), p.id).toEqual([]) }
  })
  it('a good outline passes checkOutline', () => {
    const concepts = ['Rest and motion', 'Speed', 'Velocity', 'Acceleration'].map((title, i) => ({ id: 'c' + i, title, oneLine: 'One line.', prereqs: i ? ['c' + (i - 1)] : [] }))
    expect(checkOutline({ ok: true, title: 'Motion', intent: { level: 'L', stage: 's', subject: 'Physics', region: 'IN' }, concepts })).toEqual([])
  })
})

describe('GOOD: small hand-written items are kept and grade correctly', () => {
  it.each([
    ['0.5 A', true], ['500 mA', true], ['0.5', true], ['5 A', false], ['0.5 s', false], ['1 A', false],
  ])('answer 0.5 A: typed "%s" -> %s', (typed, ok) => expect(gradeNumber(num(0.5, 'A') as any, typed)).toBe(ok))
  it.each([['2 km', true], ['2000 m', true], ['2000', true], ['2 s', false], ['20 m', false]])('answer 2000 m: typed "%s" -> %s', (typed, ok) => expect(gradeNumber(num(2000, 'm') as any, typed)).toBe(ok))
  it('mcq: kept, key server-side, right and wrong choice graded', async () => {
    const s = seal(mcq(['Paris', 'Rome', 'Madrid'], { correctIndex: 1 }))
    expect(JSON.stringify(s)).not.toContain('correctIndex')
    expect((await gradeSealed(s.keyId, 1, undefined, never)).ok).toBe(true)
    expect((await gradeSealed(s.keyId, 0, undefined, never)).ok).toBe(false)
  })
  it('number: kept; "12 m/s" right, "12 s" wrong', async () => {
    const s = seal(num(12, 'm/s'))
    expect((await gradeSealed(s.keyId, undefined, '12 m/s', never)).ok).toBe(true)
    expect((await gradeSealed(s.keyId, undefined, '12 s', never)).ok).toBe(false)
  })
  it('text: kept, graded by the checker; a good feedback is passed through', async () => {
    const s = seal({ type: 'text', kind: 'why', prompt: 'Why does ice float on water?', referenceAnswer: 'Ice is less dense than liquid water.', hints: ['density'], afterwards: 'x' })
    const r = await gradeSealed(s.keyId, undefined, 'it is lighter', async () => ({ verdict: 'incorrect', feedback: 'Compare how closely the molecules are packed.' }))
    expect(r.feedback).toBe('Compare how closely the molecules are packed.')
  })
  it('a worked calculation that is right passes', () => expect(checkConcept(wrap([seal(num(3, 'm'))], { practical: { example: { calc: '1+2', answer: 3 } } }))).toEqual([]))
  it('a supported citation with the same direction is accepted', () => expect(supports('Warming increases the sea level rise.', 'Ocean warming increases the sea level rise measured.')).toBe(true))
})

describe('BAD: text defects are flagged', () => {
  it.each([
    ['raw HTML tag', (l: any) => { l.rungs[0].explanation += ' <b>bold</b>' }, /raw HTML/],
    ['markdown bold', (l: any) => { l.rungs[0].label = '**Notice**' }, /markdown/],
    ['markdown code tick', (l: any) => { l.rungs[0].example = 'use `v = d/t`' }, /markdown/],
    ['placeholder TODO', (l: any) => { l.rungs[0].predict = 'TODO write this' }, /placeholder/],
    ['placeholder undefined', (l: any) => { l.context = 'about undefined' }, /placeholder/],
    ['placeholder NaN', (l: any) => { l.rungs[0].items[0].hints[0] = 'the answer is NaN' }, /placeholder/],
    ['template braces', (l: any) => { l.title = 'Hello {{name}}' }, /placeholder/],
    ['http (not https) link in text', (l: any) => { l.rungs[0].example = 'see http://example.com/x' }, /non-https/],
    ['http grounding link', (l: any) => { l.grounding = [{ title: 'x', url: 'http://example.com' }] }, /not https/],
    ['ftp link in text', (l: any) => { l.rungs[0].example = 'get ftp://example.com/file' }, /non-https/],
  ])('%s', (_n, fn, re) => expect(checkConcept(mutate(fn)).join('|')).toMatch(re))
})

describe('BAD: structure, keys and worked calculations', () => {
  it.each([
    ['correctIndex leaked to client', (l: any) => { l.rungs[0].items[0].correctIndex = 1 }, /answer leak.*correctIndex/],
    ['answerNumber leaked to client', (l: any) => { l.rungs[0].items[0].answerNumber = 64 }, /answer leak.*answerNumber/],
    ['referenceAnswer leaked to client', (l: any) => { l.rungs[0].items[0].referenceAnswer = 'x' }, /answer leak.*referenceAnswer/],
    ['wrong worked arithmetic', (l: any) => { l.rungs[0].practical = { example: { calc: '2*3', answer: 9 } } }, /does not equal answer/],
    ['drill with unknown variable', (l: any) => { l.rungs[0].practical = { drill: { question: 'u?', expr: 'u+z', vars: { u: { min: 1, max: 5, step: 1 } }, unit: 'm' } } }, /cannot be recomputed/],
    ['empty title', (l: any) => { l.title = '' }, /title missing/],
    ['missing context', (l: any) => { delete l.context }, /context missing/],
    ['empty explanation', (l: any) => { l.rungs[0].explanation = '  ' }, /explanation missing/],
    ['no rungs', (l: any) => { l.rungs = [] }, /rung count/],
    ['item without prompt', (l: any) => { l.rungs[0].items[0].prompt = '' }, /prompt missing/],
    ['item without keyId', (l: any) => { delete l.rungs[0].items[0].keyId }, /keyId missing/],
    ['mcq with equal options', (l: any) => { l.rungs[0].items.push({ keyId: 'z', kind: 'core', type: 'mcq', prompt: 'Pick', options: ['Same', 'same'], hints: [] }) }, /duplicate options/],
    ['number item without unit field', (l: any) => { delete l.rungs[0].items[0].answerUnit }, /missing answerUnit/],
  ])('%s', (_n, fn, re) => expect(checkConcept(mutate(fn)).join('|')).toMatch(re))
  it('calcMatches / evalWith reject a wrong worked result and an unevaluable expression', () => {
    expect(calcMatches('0.5*2*8^2', 64)).toBe(true)
    expect(calcMatches('0.5*2*8^2', 128)).toBe(false)
    expect(evalWith('u+z', { u: 1 })).toBeNull()
  })
  it('sealItem drops a number whose stated answer contradicts its calc', () => expect(sealItem(clone({ ...refs.mechanics[0].item, answerNumber: 128 }))).toBeNull())
})

describe('BAD: sealItem options', () => {
  it.each([['1 m', '100 cm'], ['1 km', '1000 m'], ['2 kg', '2000 g']])('equal options %s vs %s are dropped', (a, b) => expect(sealItem(mcq([a, b, '3 m']))).toBeNull())
  it('a wrong option written twice is merged, item kept', () => expect(sealItem(mcq(['Same', 'same', 'Other'], { correctIndex: 2 }))).not.toBeNull())
  it('duplicate that is the correct one is dropped', () => expect(sealItem(mcq(['Same', 'same', 'Other']))).toBeNull())
  it.each(['Both of the above', 'A and B', 'All of the above'])('"%s" keeps its place (never shuffled)', (last) => {
    const prev = process.env.LEARNOS_KEEP_ORDER
    process.env.LEARNOS_KEEP_ORDER = '0'
    try {
      for (let i = 0; i < 20; i++) {
        const s: any = sealItem(mcq(['Alpha', 'Beta', last], { correctIndex: 2 }))
        expect(s.options).toEqual(['Alpha', 'Beta', last])
        expect(peekKey(s.keyId)!.correctIndex).toBe(2)
      }
    } finally { process.env.LEARNOS_KEEP_ORDER = prev }
  })
})

describe('BAD: grading and leaks', () => {
  it.each([['5 s', 'm', 5], ['10', 'm', 5], ['500 m', 'km', 5], ['5 kg', 'm', 5]])('gradeNumber rejects "%s" for %s (answer %s)', (typed, unit, ans) => expect(gradeNumber(num(ans, unit) as any, typed)).toBe(false))
  it('gradeNumber accepts the right value with the right unit', () => expect(gradeNumber(num(5, 'm') as any, '5 m')).toBe(true))
  const ref = 'Ice is less dense than liquid water so it floats on top'
  it('feedback restating the reference answer is caught by overlapsReference', () => expect(overlapsReference('It floats because ice is less dense than liquid water.', ref)).toBe(true))
  it('a hint naming the correct mcq option is caught by leaksAny', () => expect(leaksAny('The answer is Madrid, of course.', [{ type: 'mcq', options: ['Paris', 'Madrid'], correctIndex: 1 } as any])).toBe(true))
  it('gradeSealed replaces such feedback on a first miss', async () => {
    const s = seal({ type: 'text', kind: 'why', prompt: 'Why does ice float?', referenceAnswer: ref, hints: [], afterwards: 'x' })
    const r = await gradeSealed(s.keyId, undefined, 'dunno', async () => ({ verdict: 'incorrect', feedback: 'It floats because ice is less dense than liquid water.' }))
    expect(r.feedback).not.toMatch(/less dense/)
    expect(r.reference).toBe('')
  })
  it('a hint that gives the number away is caught', () => expect(leaksAny('The answer is 64 m.', [{ type: 'number', answerNumber: 64, answerUnit: 'm' } as any])).toBe(true))
  it('unrelated feedback is not flagged (no false alarm)', () => expect(overlapsReference('Check your units first.', ref)).toBe(false))
})

describe('BAD: citations', () => {
  it.each([
    ['reversed direction', 'Higher taxes increases consumer spending in the economy.', 'Higher taxes reduces consumer spending in the economy.'],
    ['reversed fall/raise', 'Exercise lowers blood pressure in adults.', 'Exercise raises blood pressure in adults.'],
  ])('%s is flagged', (_n, claim, source) => { expect(reversedRelation(claim, source)).toBe(true); expect(supports(claim, source)).toBe(false) })
  it.each([
    ['no keyword overlap', 'Mitochondria produce energy for the cell through respiration.', 'The stock market closed higher on Tuesday after earnings.'],
    ['empty extract', 'Photosynthesis converts light energy into sugar.', ''],
  ])('%s is not supported', (_n, claim, source) => expect(supports(claim, source)).toBe(false))
  it('a matching direction is not marked reversed', () => expect(reversedRelation('Temperature increases the reaction rate.', 'Temperature increases the reaction rate in most cases.')).toBe(false))
})
