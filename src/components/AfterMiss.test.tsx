// @vitest-environment jsdom
// After a miss in a review the right answer and the reason follow, when the server gives them. The fake below keeps the server's rule (server/release.test.ts tests the real one).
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
  const due = ok || ++k.misses >= 2
  return { ok, feedback: '', belief: ok ? '' : k.item.optionWhy?.[a.choice ?? -1] ?? '', reference: due ? k.item.referenceAnswer : '', afterwards: due ? k.item.afterwards : '' }
}
beforeEach(() => { m.order = []; m.fail = null; m.marks = []; vi.mocked(gradeItem).mockImplementation(serve as any) })
afterEach(() => { cleanup(); vi.mocked(gradeItem).mockReset() })

const course = { id: 'c', title: 'C', intent: {}, concepts: [{ id: 'c.a', title: 'Speed' }] } as unknown as Course
const onEvidence = () => vi.fn((_: Evidence) => { m.order.push('counted'); expect(hidden()).toBe(true) }) // nothing of the key is on the screen when the answer is counted
const hidden = () => !/Full answer|Because force changes motion/.test(document.body.textContent ?? '')
const mixed = async (ev = onEvidence()) => { render(<MixedReview courses={[]} evidence={[]} demo={false} onEvidence={ev} onHome={() => {}} />); await screen.findByText('What does a larger push do?'); return ev }
const stick = async (ev = onEvidence(), onOpen = vi.fn()) => { render(<Stick list={[{ courseId: 'c', conceptId: 'c.a', title: 'Speed', rung: 0, from: 0, at: 0, days: 8 }]} courses={[course]} evidence={[]} onEvidence={ev} onOpen={onOpen} onDone={() => {}} />); await screen.findByText('What does a larger push do?'); return ev }
const pick = (label: string, button: string) => { fireEvent.click(screen.getByLabelText(label)); fireEvent.click(screen.getByText(button)) }

it('mixed review: the first miss counts, one more try shows the right answer and why', async () => {
  m.item = seal()
  const ev = await mixed()
  pick('Takes speed', 'Check')
  await screen.findByText(/Try once more/)
  expect(screen.getByText(/Thinks a push uses speed up/)).toBeTruthy()
  expect(hidden()).toBe(true)
  expect(screen.getByText('Finish')).toBeTruthy() // nobody has to try again
  pick('Nothing at all', 'Check again')
  await screen.findByText(/Full answer/)
  expect(screen.getByText('Adds speed')).toBeTruthy(); expect(screen.getByText(/Because force changes motion/)).toBeTruthy()
  expect(ev).toHaveBeenCalledTimes(1); expect(ev.mock.calls[0][0]).toMatchObject({ correct: false, answer: 'Takes speed' })
  expect(m.order).toEqual(['graded', 'counted', 'graded'])
  fireEvent.click(screen.getByText('Finish'))
  expect(screen.getByText(/Done — 0 of 1 right/)).toBeTruthy()
})
it('a right second try shows the answer too, and the first one still counts', async () => {
  m.item = seal()
  const ev = await mixed()
  pick('Takes speed', 'Check')
  await screen.findByText(/Try once more/)
  pick('Adds speed', 'Check again')
  await screen.findByText(/Yes, that works/)
  expect(screen.getByText(/Your first answer is the one that counts/)).toBeTruthy(); expect(screen.getByText(/Because force changes motion/)).toBeTruthy()
  expect(ev).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Finish'))
  expect(screen.getByText(/Done — 0 of 1 right/)).toBeTruthy()
})
it('a question missed before is due already: the answer comes at once, without another try', async () => {
  m.item = seal()
  keys.get(m.item.keyId)!.misses = 1
  await mixed()
  pick('Takes speed', 'Check')
  await screen.findByText(/Full answer/)
  expect(screen.queryByText('Check again')).toBeNull()
})
it('did it stick: the same way, with the lesson one press away', async () => {
  m.item = seal()
  const onOpen = vi.fn()
  const ev = await stick(onEvidence(), onOpen)
  pick('Takes speed', 'Check')
  await screen.findByText('It slipped.')
  expect(hidden()).toBe(true)
  pick('Takes speed', 'Check again')
  await screen.findByText(/Full answer/); expect(screen.getByText(/Because force changes motion/)).toBeTruthy()
  expect(ev).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Go over it')); expect(onOpen).toHaveBeenCalledWith('c', 'c.a')
})
it('“I don’t remember” asks for two tries first, and says so', async () => {
  m.item = seal()
  const ev = await stick()
  fireEvent.click(screen.getByText('I don’t remember'))
  await screen.findByText(/two tries/)
  expect(gradeItem).not.toHaveBeenCalled() // no empty answer is sent to get at the key
  pick('Takes speed', 'Check again')
  await screen.findByText(/Try once more/); expect(hidden()).toBe(true)
  pick('Nothing at all', 'Check again')
  await screen.findByText(/Full answer/)
  expect(ev).toHaveBeenCalledTimes(1)
})
it('a number question asks again for a number, and an unreadable one is no try', async () => {
  m.item = seal({ type: 'number', options: undefined, correctIndex: undefined, optionWhy: undefined, answerNumber: 24, answerUnit: 'm', referenceAnswer: '24 m' })
  await mixed()
  fireEvent.change(screen.getByLabelText(/Your answer/), { target: { value: '31' } }); fireEvent.click(screen.getByText('Check'))
  await screen.findByText(/Try once more/)
  fireEvent.change(screen.getByLabelText(/Your answer/), { target: { value: 'many' } }); fireEvent.click(screen.getByText('Check again'))
  await screen.findByText(/Type a number/); expect(gradeItem).toHaveBeenCalledTimes(1)
  fireEvent.change(screen.getByLabelText(/Your answer/), { target: { value: '30' } }); fireEvent.click(screen.getByText('Check again'))
  await screen.findByText('24 m')
})
it('no connection: the try is kept and can be sent again; a retired question says where the idea is', async () => {
  m.item = seal()
  await mixed()
  pick('Takes speed', 'Check')
  await screen.findByText(/Try once more/)
  m.fail = new Error('You are offline.')
  pick('Nothing at all', 'Check again')
  await screen.findByText('You are offline.')
  expect((screen.getByLabelText('Nothing at all') as HTMLInputElement).checked).toBe(true)
  m.fail = Object.assign(new Error('expired'), { code: 'KEY_GONE' })
  fireEvent.click(screen.getByText('Check again'))
  await screen.findByText(/retired, so its answer can no longer be shown/)
  expect(screen.queryByText('Check again')).toBeNull(); expect(screen.getByText('Finish')).toBeTruthy()
})
it('an older saved question that holds its own key follows the same rule', async () => {
  m.item = { id: 'old', kind: 'core', type: 'mcq', prompt: 'What does a larger push do?', options: ['Adds speed', 'Takes speed'], correctIndex: 0, referenceAnswer: '', hints: [], afterwards: 'Because force changes motion.' }
  vi.mocked(gradeItem).mockImplementation((async (it: Item, a: any) => ({ ok: a.choice === it.correctIndex, feedback: '', afterwards: '' })) as any)
  await mixed()
  pick('Takes speed', 'Check')
  await screen.findByText(/Try once more/); expect(hidden()).toBe(true)
  pick('Takes speed', 'Check again')
  await screen.findByText(/Full answer/); expect(screen.getByText('Adds speed')).toBeTruthy(); expect(screen.getByText(/Because force/)).toBeTruthy()
})
it('practice exam: each missed question can be gone over after everything is submitted', async () => {
  m.item = seal(); m.item.exam = true
  render(<ExamCheck course={course} evidence={[{ conceptId: 'c.a', rung: 0, at: Date.now() } as Evidence]} />)
  fireEvent.click(screen.getByLabelText('Speed')); fireEvent.click(screen.getByText('Generate exam'))
  fireEvent.click(await screen.findByLabelText('Takes speed'))
  expect(hidden()).toBe(true)
  fireEvent.click(screen.getByText('Submit all answers'))
  await screen.findByText('0 of 1 correct')
  expect(m.marks).toHaveLength(1); expect(m.marks[0].ok).toBe(false)
  fireEvent.click(screen.getByText('See the right answer'))
  expect(hidden()).toBe(true)
  pick('Nothing at all', 'Check again')
  await screen.findByText(/Full answer/); expect(screen.getByText(/Because force changes motion/)).toBeTruthy()
  await waitFor(() => expect(screen.getByText('0 of 1 correct')).toBeTruthy()) // the second try changes no result
  expect(m.marks).toHaveLength(1)
})
