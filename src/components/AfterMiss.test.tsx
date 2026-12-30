// @vitest-environment jsdom
// After a miss in a review come hints, one more each time, and never the answer. It follows only a right try. The fake below is worse than the server (server/release.test.ts tests the real
// one): it sends the answer with every miss, and the screen must still not show it.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Course, Evidence, Item } from '../types.ts'
import { gradeItem } from '../api.ts'
import ExamCheck from './ExamCheck.tsx'
import MixedReview from './MixedReview.tsx'
import Stick from './Stick.tsx'

const m = vi.hoisted(() => ({ item: null as any, order: [] as string[], fail: null as any, marks: [] as any[] }))
vi.mock('../db.ts', async (o) => ({ ...(await o<any>()), listPacks: async () => [], getPack: async () => ({ id: 'c.a', rungs: [{ rung: 0, items: m.item && m.item.exam ? [] : [m.item] }] }), getExam: async () => [], addExam: async (...a: any[]) => (m.marks = a[1]) }))
vi.mock('../engine/review.ts', async (o) => ({ ...(await o<any>()), dueQueue: () => [], mixedReview: () => [{ courseId: 'c', conceptId: 'c.a', title: 'Speed', rung: 0, item: m.item }] }))
vi.mock('../api.ts', async (o) => ({ ...(await o<any>()), getConcept: async () => ({ rungs: [{ rung: 0, items: [m.item] }] }), gradeItem: vi.fn() }))

const keys = new Map<string, { item: any; misses: number }>()
const seal = (over: object = {}) => {
  const { correctIndex, answerNumber, optionWhy, afterwards, referenceAnswer, ...open } = { kind: 'transfer', type: 'mcq', prompt: 'What does a larger push do?', options: ['Adds speed', 'Takes speed', 'Nothing at all'], correctIndex: 0, answerNumber: undefined, optionWhy: ['', 'Thinks a push uses speed up.', ''], referenceAnswer: 'Adds speed', hints: [], afterwards: 'Because force changes motion.', ...over }
  const keyId = `k${keys.size}`
  keys.set(keyId, { item: { correctIndex, answerNumber, optionWhy, afterwards, referenceAnswer }, misses: 0 })
  return { ...open, id: keyId, keyId, afterwards: '', referenceAnswer: '' } as unknown as Item
}
const serve = async (item: Item, a: { choice?: number | null; answer?: string }) => {
  if (m.fail) throw m.fail
  m.order.push('graded')
  const k = keys.get(item.keyId!)!
  const ok = item.type === 'mcq' ? a.choice === k.item.correctIndex : Number(a.answer) === k.item.answerNumber
  return { ok, feedback: '', belief: ok ? '' : k.item.optionWhy?.[a.choice ?? -1] ?? '', reference: k.item.referenceAnswer, afterwards: k.item.afterwards }
}
beforeEach(() => { m.order = []; m.fail = null; m.marks = []; vi.mocked(gradeItem).mockImplementation(serve as any) })
afterEach(() => { cleanup(); vi.mocked(gradeItem).mockReset() })

const course = { id: 'c', title: 'C', intent: {}, concepts: [{ id: 'c.a', title: 'Speed' }] } as unknown as Course
const onEvidence = () => vi.fn((_: Evidence) => { m.order.push('counted'); expect(hidden()).toBe(true) }) // nothing of the key is on the screen when the answer is counted
const hidden = () => !/Full answer|Because force changes motion/.test(document.body.textContent ?? '')
const mixed = async (ev = onEvidence()) => { render(<MixedReview courses={[]} evidence={[]} demo={false} onEvidence={ev} onHome={() => {}} />); await screen.findByText('What does a larger push do?'); return ev }
const stick = async (ev = onEvidence(), onOpen = vi.fn()) => { render(<Stick list={[{ courseId: 'c', conceptId: 'c.a', title: 'Speed', rung: 0, from: 0, at: 0, days: 8 }]} courses={[course]} evidence={[]} onEvidence={ev} onOpen={onOpen} onDone={() => {}} />); await screen.findByText('What does a larger push do?'); return ev }
const pick = (label: string, button: string) => { fireEvent.click(screen.getByLabelText(label)); fireEvent.click(screen.getByText(button)) }

const again = (label: string) => pick(label, 'Check again')
const hints = () => screen.queryAllByText(/^Hint/).length
it('mixed review: the first miss counts, each further one brings one more hint, and no miss ever shows the answer', async () => {
  m.item = seal({ hints: ['Think of a ball.', 'It rolls.', 'Compare before and after.', 'A fourth.'] })
  const ev = await mixed()
  pick('Takes speed', 'Check')
  await screen.findByText(/^Try again with the hint/)
  expect(screen.getByText(/Thinks a push uses speed up/)).toBeTruthy()
  expect(hints()).toBe(1); expect(hidden()).toBe(true)
  expect(screen.getByText('Finish')).toBeTruthy() // nobody has to try again
  for (const n of [2, 3, 3, 3]) { again('Nothing at all'); await waitFor(() => expect(screen.queryByText('Checking…')).toBeNull()); await waitFor(() => expect(hints()).toBe(n)); expect(hidden()).toBe(true); expect(screen.getByText(/This topic comes back later/)).toBeTruthy() }
  expect(screen.getByText(/Those are all the hints/)).toBeTruthy(); expect(screen.queryByText('A fourth.')).toBeNull()
  expect(ev).toHaveBeenCalledTimes(1); expect(ev.mock.calls[0][0]).toMatchObject({ correct: false, answer: 'Takes speed' })
  fireEvent.click(screen.getByText('Finish'))
  expect(screen.getByText(/Done — 0 of 1 right/)).toBeTruthy()
})
it('a right second try shows the answer and why, and the first one still counts', async () => {
  m.item = seal()
  const ev = await mixed()
  pick('Takes speed', 'Check')
  await screen.findByText(/^Try again/); again('Adds speed')
  await screen.findByText(/Yes, that works/)
  expect(screen.getByText(/Your first answer is the one that counts/)).toBeTruthy(); expect(screen.getByText(/Because force changes motion/)).toBeTruthy()
  expect(ev).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Finish'))
  expect(screen.getByText(/Done — 0 of 1 right/)).toBeTruthy()
})
it('did it stick: the same way, with the lesson one press away', async () => {
  m.item = seal()
  const onOpen = vi.fn()
  const ev = await stick(onEvidence(), onOpen)
  pick('Takes speed', 'Check')
  await screen.findByText('It slipped.')
  again('Takes speed')
  await screen.findByText(/Try again, or go on/); expect(hidden()).toBe(true)
  expect(ev).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Go over it')); expect(onOpen).toHaveBeenCalledWith('c', 'c.a')
})
it('“I don’t remember” brings a hint, not the answer', async () => {
  m.item = seal({ hints: ['Think of a ball.'] })
  const ev = await stick()
  fireEvent.click(screen.getByText('I don’t remember'))
  await screen.findByText('Think of a ball.')
  expect(gradeItem).not.toHaveBeenCalled()
  for (let k = 0; k < 3; k++) { again('Takes speed'); await waitFor(() => expect(gradeItem).toHaveBeenCalledTimes(k + 1)); await waitFor(() => expect(screen.queryByText('Checking…')).toBeNull()); expect(hidden()).toBe(true) }
  expect(ev).toHaveBeenCalledTimes(1)
})
it('a number question asks again for a number, and an unreadable one is no try', async () => {
  m.item = seal({ type: 'number', options: undefined, correctIndex: undefined, optionWhy: undefined, answerNumber: 24, answerUnit: 'm', referenceAnswer: '24 m' })
  await mixed()
  const type = (v: string, b: string) => { fireEvent.change(screen.getByLabelText(/Your answer/), { target: { value: v } }); fireEvent.click(screen.getByText(b)) }
  type('31', 'Check'); await screen.findByText(/^Try again/)
  type('many', 'Check again'); await screen.findByText(/Type a number/); expect(gradeItem).toHaveBeenCalledTimes(1)
  type('30', 'Check again'); await screen.findByText(/Try again, or go on/); expect(document.body.textContent).not.toMatch(/24/)
  type('24', 'Check again'); await screen.findByText('24 m')
})
it('no connection: the try is kept and can be sent again; a retired question says where the idea is', async () => {
  m.item = seal()
  await mixed()
  pick('Takes speed', 'Check')
  await screen.findByText(/^Try again/)
  m.fail = new Error('You are offline.')
  again('Nothing at all')
  await screen.findByText('You are offline.')
  expect((screen.getByLabelText('Nothing at all') as HTMLInputElement).checked).toBe(true)
  m.fail = Object.assign(new Error('expired'), { code: 'KEY_GONE' })
  fireEvent.click(screen.getByText('Check again'))
  await screen.findByText(/retired, so it can no longer be checked/)
  expect(screen.queryByText('Check again')).toBeNull(); expect(screen.getByText('Finish')).toBeTruthy()
})
it('an older saved question that holds its own key follows the same rule, also when one of its hints is the answer', async () => {
  m.item = { id: 'old', kind: 'core', type: 'mcq', prompt: 'What does a larger push do?', options: ['Adds speed', 'Takes speed'], correctIndex: 0, referenceAnswer: '', hints: ['Look at the speed.', 'A push adds speed.'], afterwards: 'Because force changes motion.' }
  vi.mocked(gradeItem).mockImplementation((async (it: Item, a: any) => ({ ok: a.choice === it.correctIndex, feedback: '', afterwards: '' })) as any)
  await mixed()
  pick('Takes speed', 'Check')
  await screen.findByText(/^Try again/)
  for (let k = 0; k < 3; k++) { again('Takes speed'); await screen.findByText(/Try again, or go on/); expect(hidden()).toBe(true); expect(screen.queryByText('A push adds speed.')).toBeNull() }
  again('Adds speed')
  await screen.findByText(/Full answer/); expect(screen.getByText(/Because force/)).toBeTruthy()
})
it('practice exam: a missed question can be tried again with hints, and is never given away', async () => {
  m.item = seal(); m.item.exam = true
  render(<ExamCheck course={course} evidence={[{ conceptId: 'c.a', rung: 0, at: Date.now() } as Evidence]} />)
  fireEvent.click(screen.getByLabelText('Speed')); fireEvent.click(screen.getByText('Generate exam'))
  fireEvent.click(await screen.findByLabelText('Takes speed'))
  fireEvent.click(screen.getByText('Submit all answers'))
  await screen.findByText('0 of 1 correct')
  expect(m.marks).toHaveLength(1); expect(m.marks[0].ok).toBe(false)
  fireEvent.click(screen.getByText('Try it again with hints'))
  for (let k = 0; k < 3; k++) { again('Nothing at all'); await screen.findByText(/Another practice exam asks something new/); expect(hidden()).toBe(true) }
  expect(JSON.stringify({ ...sessionStorage })).toContain('missed')
  again('Adds speed'); await screen.findByText(/Full answer/)
  expect(screen.getByText('0 of 1 correct')).toBeTruthy(); expect(m.marks).toHaveLength(1) // a later try changes no result
})
