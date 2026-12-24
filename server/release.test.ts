import { expect, it } from 'vitest'
import { gradeSealed, sealItem } from './seal.ts'

// When the server lets go of an answer: after a right one, or after the second miss it graded itself. Reviews and tests count the first answer, so nothing of the key may leave before that.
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
  it(`${name}: no key with the question, none with the first miss, all of it with the second`, async () => {
    const s: any = sealItem(raw)
    expect(JSON.stringify({ ...s, options: undefined })).not.toMatch(key)
    expect(s.correctIndex).toBeUndefined(); expect(s.answerNumber).toBeUndefined()
    const first = await gradeSealed(s.keyId, idx(s, wrong[0]), wrong[1], no)
    expect(first).toMatchObject({ ok: false, reference: '', afterwards: '' })
    expect(JSON.stringify(first)).not.toMatch(key)
    const second = await gradeSealed(s.keyId, idx(s, wrong[0]), wrong[1], no)
    expect(second.ok).toBe(false); expect(second.reference).toMatch(key); expect(second.afterwards).toBe('Afterword Quokka.')
  })
  it(`${name}: a right answer brings the full answer`, async () => {
    const s: any = sealItem(raw)
    const g = await gradeSealed(s.keyId, idx(s, right[0]), right[1], async () => ({ verdict: 'correct', feedback: '' }))
    expect(g.ok).toBe(true); expect(g.reference).toMatch(key); expect(g.afterwards).toBe('Afterword Quokka.')
  })
}
it('a grader that failed counts no miss: the next miss is still the first', async () => {
  const s: any = sealItem(cases[2][1])
  await expect(gradeSealed(s.keyId, null, 'No idea', async () => { throw new Error('offline') })).rejects.toThrow()
  expect(await gradeSealed(s.keyId, null, 'No idea', no)).toMatchObject({ reference: '', afterwards: '' })
})
