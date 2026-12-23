import { expect, it } from 'vitest'
import type { Item } from '../src/types.ts'
import { numberSlip } from '../src/engine/grade.ts'
import { gradeSealed, peekKey, sealItem } from './seal.ts'

const never = async () => { throw new Error('no model call') }
const mcq = (optionWhy: string[]): any => sealItem({ kind: 'core', type: 'mcq', prompt: 'A larger push does what to the speed gained?', options: ['It grows', 'It shrinks', 'It stays level'], correctIndex: 0, referenceAnswer: 'It grows', hints: ['a', 'b', 'c'], afterwards: 'Because force changes motion.', optionWhy })
const at = (s: any, text: string) => s.options.indexOf(text)

it('a first wrong choice names the likely idea, and nothing of the answer', async () => {
  const s = mcq(['', 'Thinks a push uses speed up.', 'Thinks a push has no effect.'])
  const g = await gradeSealed(s.keyId, at(s, 'It shrinks'), '', never)
  expect(g).toMatchObject({ ok: false, belief: 'Thinks a push uses speed up.', afterwards: '', reference: '' })
  expect((await gradeSealed(s.keyId, at(s, 'It grows'), '', never)).belief).toBeUndefined()
})
it('an idea that points at the right choice is withheld', async () => {
  for (const why of ['Thinks it shrinks, but it grows.', 'Thinks a push slows things when it speeds them up.', 'Forgets that actually more push means more speed.']) {
    const s = mcq(['', why, ''])
    expect((await gradeSealed(s.keyId, at(s, 'It shrinks'), '', never)).belief, why).toBeUndefined()
  }
})
it('bad choices and lessons without notes give no idea', async () => {
  const s = mcq(['', 'Thinks a push uses speed up.', 'x'])
  for (const c of [null, 9, -1, '1', 1.5]) expect((await gradeSealed(s.keyId, c, '', never)).belief).toBeUndefined()
  const old = mcq([])
  expect(peekKey(old.keyId)?.optionWhy).toBeUndefined()
  expect((await gradeSealed(old.keyId, at(old, 'It shrinks'), '', never)).belief).toBeUndefined()
})
it('a wrong number gets the check that fits it, without the answer', async () => {
  const item = { type: 'number', answerNumber: 24, answerUnit: 'm', prompt: 'How far?', referenceAnswer: '24 m', hints: [], id: 'n', kind: 'core', afterwards: '' } as Item
  expect(numberSlip(item, '-24')).toMatch(/sign/)
  expect(numberSlip(item, '24000')).toMatch(/powers of ten/)
  expect(numberSlip(item, '12')).toMatch(/twice/)
  expect(numberSlip(item, '0.0417')).toMatch(/divided/)
  for (const x of ['31', '24', '', 'abc']) expect(numberSlip(item, x), x).toBe('')
  const s: any = sealItem({ ...item, hints: ['a', 'b', 'c'] })
  const g = await gradeSealed(s.keyId, null, '-24', never)
  expect(g.feedback).toMatch(/sign/); expect(JSON.stringify(g)).not.toContain('24')
})
