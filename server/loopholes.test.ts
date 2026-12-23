import { describe, expect, it } from 'vitest'
import { clientError, parseJson } from './api.ts'
import { sealItem } from './seal.ts'
import { CONCEPT_CORE } from './prompts.ts'
import { gradeNumber } from '../src/engine/grade.ts'
import { pickProfile, type Row } from '../src/engine/profile.ts'
import { FALLBACK_PATTERN } from '../src/engine/errortags.ts'

describe('replies from weaker models', () => {
  it('keeps LaTeX written with one backslash', () => {
    expect(parseJson('{"a":"$\\frac{1}{2} \\times \\nu = \\alpha$"}').a).toBe('$\\frac{1}{2} \\times \\nu = \\alpha$')
    expect(parseJson('{"latex":"E = h\\nu"}').latex).toBe('E = h\\nu')
  })
  it('leaves correct escapes alone', () => {
    const good = { a: 'where\nu = 3 and $\\frac{1}{2}$\n**Next** "x" \u00e9', b: 'C:\\temp', c: 'one\ne.g. two\tthree' }
    expect(parseJson(JSON.stringify(good))).toEqual(good)
    expect(parseJson('{"a":"\\u00e9"}').a).toBe('é')
  })
  it.each([
    ['a price, then a line break', 'cost is $5\ne.g. rent'],
    ['a shell variable, then a line break', '$total = 5;\ni = 2'],
    ['two prices, then a line break', 'from $5 to $10\nu is the unit'],
  ])('a dollar sign that is not maths leaves line breaks alone: %s', (_n, text) => expect(parseJson(JSON.stringify({ a: text })).a).toBe(text))
  it('reads one-backslash LaTeX inside $$...$$, and stops at the closing sign', () => {
    expect(parseJson('{"a":"$$E=h\\nu$$"}').a).toBe('$$E=h\\nu$$')
    expect(parseJson('{"a":"$h\\nu$ here\\ne.g. light"}').a).toBe('$h\\nu$ here\ne.g. light')
  })
  it('ignores a think block and text with braces after the JSON', () => {
    expect(parseJson('<think>use {x}</think>\n{"a":"}"} Hope {this} helps')).toEqual({ a: '}' })
    expect(parseJson('\`\`\`json\n{"a":1}\n\`\`\`')).toEqual({ a: 1 })
  })
  it('names a timeout', () => expect(clientError(Object.assign(new Error('x'), { name: 'TimeoutError' })).body.code).toBe('TIMEOUT'))
})

it('the lesson writer is told to serve the learner\'s goal', () => expect(CONCEPT_CORE).toContain('intent.goal'))

describe('a choice question is checked against its own calculation', () => {
  const q = (correctIndex: number, calc?: string) => sealItem({ type: 'mcq', kind: 'core', prompt: 'A train covers 120 km in 2 h. How fast is it?', options: ['240 km/h', '60 km/h', '30 km/h'], correctIndex, calc })
  it('drops a wrong key, keeps a right one', () => { expect(q(0, '120/2')).toBeNull(); expect(q(1, '120/2')).not.toBeNull(); expect(q(1)).not.toBeNull() })
})

describe('numbers as people write them', () => {
  const ok = (typed: string, n: number, unit = '') => gradeNumber({ type: 'number', prompt: '', answerNumber: n, answerUnit: unit } as any, typed)
  it.each([['3×10³', 3000, 'J'], ['10³', 1000, ''], ['1 000', 1000, ''], ['1 200 000 J', 1200000, 'J'], ['½', 0.5, ''], ['2½', 2.5, ''], ['π/2 rad', 90, '°'], ['180 degrees', Math.PI, 'rad'], ['10⁻³ m', 0.001, 'm']])('%s is read', (t, n, u) => expect(ok(t as string, n as number, u as string)).toBe(true))
  it.each([['π rad', 90, '°'], ['1 rad', 1, '°'], ['5 000', 500, ''], ['4 or 500', 4500, '']])('%s stays wrong', (t, n, u) => expect(ok(t as string, n as number, u as string)).toBe(false))
})

describe('mistakes carried to the next lesson', () => {
  const row = (conceptId: string, title: string, field: string): Row => ({ conceptId, title, course: 'c', field, standing: 'progress', last: 1 })
  const state = (conceptId: string, pattern: string, beliefs?: string[]) => ({ conceptId, updatedAt: 1, state: { diag: { pattern, reteach: '', focus: [], ...(beliefs ? { beliefs } : {}) } } })
  it('sends the belief, never the filler, and only from the same field', () => {
    const rows = [row('a', 'Derivatives', 'Maths'), row('b', 'Limits', 'Maths'), row('c', 'Yeast', 'Baking')]
    const p = pickProfile(rows, [state('a', 'You skip a step', ['You think the slope is the height']), state('b', FALLBACK_PATTERN), state('c', 'You rush the dough')], { conceptId: 'd', title: 'Integrals', field: 'Maths' })
    expect(p.patterns).toEqual(['You think the slope is the height'])
  })
})
