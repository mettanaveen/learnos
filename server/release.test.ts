import { expect, it } from 'vitest'
import { gradeSealed, sealItem } from './seal.ts'

// When the server lets go of an answer: only after a right one. However often somebody misses, nothing of the key leaves (the owner's rule: hints, never the answer).
const no = async () => ({ verdict: 'incorrect', feedback: 'The reason is Zebra force.' }) // a grader that quotes the key
const base = { kind: 'core', hints: ['a', 'b', 'c'], afterwards: 'Afterword Quokka.' }
const cases: [string, any, [unknown, string], [unknown, string]][] = [
  ['choice', { ...base, type: 'mcq', prompt: 'Which animal?', options: ['Zebra force', 'Lion pull', 'Tiger push'], correctIndex: 0, optionWhy: ['', 'It is Zebra force really.', 'It is Zebra force really.'], referenceAnswer: 'Zebra force' }, ['Lion pull', ''], ['Zebra force', '']],
  ['number', { ...base, type: 'number', prompt: 'How long?', answerNumber: 7341, answerUnit: 'm', referenceAnswer: '7341 m' }, [null, '12'], [null, '7341']],
  ['text', { ...base, type: 'text', prompt: 'Why?', referenceAnswer: 'Zebra force' }, [null, 'No idea at all'], [null, 'Zebra force']],
]
const key = /zebra|quokka|7341/i
const idx = (s: any, c: unknown) => (typeof c === 'string' ? s.options.indexOf(c) : c)

for (const [name, raw, wrong, right] of cases) {
  it(`${name}: no key with the question, and none with any miss`, async () => {
    const s: any = sealItem(raw)
    expect(JSON.stringify({ ...s, options: undefined })).not.toMatch(key)
    expect(s.correctIndex).toBeUndefined(); expect(s.answerNumber).toBeUndefined()
    const first = await gradeSealed(s.keyId, idx(s, wrong[0]), wrong[1], no)
    expect(first).toMatchObject({ ok: false, reference: '', afterwards: '' })
    expect(JSON.stringify(first)).not.toMatch(key)
    for (let k = 0; k < 8; k++) {
      const more = await gradeSealed(s.keyId, idx(s, wrong[0]), wrong[1], no)
      expect(more).toMatchObject({ ok: false, reference: '', afterwards: '' }); expect(JSON.stringify(more)).not.toMatch(key)
    }
  })
  it(`${name}: a right answer brings the full answer`, async () => {
    const s: any = sealItem(raw)
    const g = await gradeSealed(s.keyId, idx(s, right[0]), right[1], async () => ({ verdict: 'correct', feedback: '' }))
    expect(g.ok).toBe(true); expect(g.reference).toMatch(key); expect(g.afterwards).toBe('Afterword Quokka.')
  })
}
it('a hint of a written question that is its answer is replaced', () => {
  const s: any = sealItem({ ...base, type: 'text', prompt: 'Why does ice float?', referenceAnswer: 'Ice is less dense than liquid water', hints: ['Compare the two weights.', 'Ice is less dense than liquid water.', 'Think of density: ice is less dense, water is liquid.'] })
  expect(s.hints[0]).toBe('Compare the two weights.'); expect(s.hints.join(' ')).not.toMatch(/less dense/)
})
it('a grader that failed counts no miss: the next miss is still the first', async () => {
  const s: any = sealItem(cases[2][1])
  await expect(gradeSealed(s.keyId, null, 'No idea', async () => { throw new Error('offline') })).rejects.toThrow()
  expect(await gradeSealed(s.keyId, null, 'No idea', no)).toMatchObject({ reference: '', afterwards: '' })
})
