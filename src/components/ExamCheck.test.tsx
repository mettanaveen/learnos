// @vitest-environment jsdom
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Course, Evidence, Item } from '../types.ts'
import ExamCheck from './ExamCheck.tsx'
import { getConcept, gradeItem } from '../api.ts'

vi.mock('../api.ts', () => ({ getConcept: vi.fn(), gradeItem: vi.fn() }))
const saved = vi.hoisted(() => ({ marks: [] as any[] }))
vi.mock('../db.ts', () => ({ getPack: async () => null, getExam: async () => saved.marks, addExam: async (_: string, m: unknown[]) => (saved.marks = [...saved.marks, ...m]) }))

const course = { id: 'k', title: 'Test', concepts: ['a', 'b', 'c'].map((x) => ({ id: `k.${x}`, title: `Topic ${x}` })) } as Course
const ev = (id: string, days: number, correct = true) => ({ conceptId: id, itemId: id + days, rung: 0, kind: 'core', correct, hintsUsed: 0, session: 's', at: Date.now() - days * 864e5 }) as Evidence
const evidence = [ev('k.a', 1), ev('k.b', 9), ev('k.c', 2, false)]
let n = 0
const fresh = (over: Partial<Item> = {}) => ({ id: `i${++n}`, kind: 'transfer', type: 'mcq', options: ['yes', 'no'], prompt: `Question ${n}?`, keyId: `key${n}`, hints: [], ...over }) as unknown as Item
const pack = (...items: Item[]) => ({ rungs: [{ rung: 0, items }] }) as any
const exam = (p: Partial<Parameters<typeof ExamCheck>[0]> = {}) => render(<StrictMode><ExamCheck course={course} evidence={evidence} {...p} /></StrictMode>)
const begin = async (questions: string, clock?: string) => {
  fireEvent.change(screen.getByLabelText('Questions'), { target: { value: questions } })
  if (clock) fireEvent.change(screen.getByLabelText('Clock'), { target: { value: clock } })
  fireEvent.click(screen.getByText('Generate exam'))
  await screen.findByText('Submit all answers')
}
const radios = (name: string) => screen.getAllByLabelText(name) as HTMLInputElement[]
beforeEach(() => {
  n = 0; saved.marks = []; sessionStorage.clear()
  vi.mocked(getConcept).mockReset().mockImplementation(async () => pack(fresh()))
  vi.mocked(gradeItem).mockReset().mockImplementation(async (_i, a) => ({ ok: a.choice === 0, feedback: '', afterwards: '' }))
})
afterEach(() => { cleanup(); vi.useRealTimers() })

it.each(['5', '10', '15'])('%s questions, spread over every topic studied', async (count) => {
  exam(); await begin(count)
  expect(radios('yes')).toHaveLength(Number(count))
  const asked = vi.mocked(getConcept).mock.calls.map((c) => c[2].id)
  for (const k of course.concepts) expect(asked.filter((id) => id === k.id).length).toBeGreaterThanOrEqual(Math.floor(Number(count) / 3))
  expect(asked[0]).toBe('k.c') // the weakest first
})
it('only the chosen topics are asked about, and no question twice', async () => {
  exam(); fireEvent.click(screen.getByLabelText(/^Topic b/)); await begin('5')
  expect(new Set(vi.mocked(getConcept).mock.calls.map((c) => c[2].id))).toEqual(new Set(['k.b']))
  expect(vi.mocked(getConcept).mock.calls.at(-1)![5]).toEqual(['Question 1?', 'Question 2?', 'Question 3?', 'Question 4?'])
})
it('more than one new question from one call is used', async () => {
  vi.mocked(getConcept).mockImplementation(async () => pack(fresh(), fresh(), fresh()))
  exam(); fireEvent.click(screen.getByLabelText(/^Topic b/)); await begin('5')
  expect(radios('yes')).toHaveLength(5); expect(getConcept).toHaveBeenCalledTimes(2)
})
it('a question that cannot be written is left out, and the exam says so', async () => {
  let k = 0
  vi.mocked(getConcept).mockImplementation(async () => { k++; if (k === 2) throw Error('busy'); return k === 4 ? pack(fresh({ kind: 'core' })) : pack(fresh()) })
  exam(); await begin('5')
  expect(radios('yes')).toHaveLength(3)
  expect(screen.getByText(/2 of 5 questions could not be written and are left out/)).toBeTruthy()
})
it('when no question can be written, it says why and nothing is lost', async () => {
  vi.mocked(getConcept).mockRejectedValue(Error('Your AI is not answering.'))
  exam(); fireEvent.change(screen.getByLabelText('Questions'), { target: { value: '15' } }); fireEvent.click(screen.getByText('Generate exam'))
  expect((await screen.findByRole('alert')).textContent).toContain('Your AI is not answering.')
  expect(vi.mocked(getConcept).mock.calls.length).toBeLessThanOrEqual(3) // it does not go on asking a dead service
  expect(screen.getByText('Generate exam')).toBeTruthy()
})
it('questions without an answer can be handed in and count as missed', async () => {
  exam(); await begin('5')
  expect((screen.getByText('Submit all answers') as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(radios('yes')[0]); fireEvent.click(radios('no')[1])
  expect(screen.getByText(/3 questions have no answer yet\. They count as missed/)).toBeTruthy()
  fireEvent.click(screen.getByText('Submit all answers'))
  await screen.findByText('1 of 5 correct')
  expect(gradeItem).toHaveBeenCalledTimes(2)
  expect(saved.marks.map((m) => m.ok)).toEqual([true, false, false, false, false])
  expect(screen.getAllByText(/^Try it again with hints/).map((e) => e.textContent)).toEqual(['2. Topic b', '3. Topic a', '4. Topic c', '5. Topic b'].map((t) => `Try it again with hints: ${t}`))
})
it('the result is given by topic, with a way back to the topics that went wrong', async () => {
  const onOpen = vi.fn()
  exam({ onOpen }); await begin('5')
  radios('yes').forEach((r, i) => fireEvent.click(i === 0 ? radios('no')[0] : r)) // the first is on topic c
  fireEvent.click(screen.getByText('Submit all answers'))
  await screen.findByText('4 of 5 correct')
  expect(screen.getByText('Topic c · 1 of 2')).toBeTruthy()
  expect(screen.getAllByText(/^Go over/)).toHaveLength(1)
  fireEvent.click(screen.getByText('Go over Topic c')); expect(onOpen).toHaveBeenCalledWith('k.c')
})
it('a reload in the middle keeps the questions, the answers and the time', async () => {
  exam(); await begin('5', '15')
  fireEvent.click(radios('no')[2])
  expect(screen.getByRole('timer').textContent).toContain('15 minutes left')
  cleanup()
  vi.useFakeTimers({ now: Date.now() + 5 * 60_000 + 30_000, toFake: ['Date'] })
  exam()
  expect(radios('no').map((r) => r.checked)).toEqual([false, false, true, false, false])
  expect(screen.getByRole('timer').textContent).toContain('10 minutes left')
  expect(getConcept).toHaveBeenCalledTimes(5)
})
it('when the time is up the answers are closed, and can still be handed in', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  exam(); await begin('5', '15'); fireEvent.click(radios('yes')[0])
  await act(() => vi.advanceTimersByTimeAsync(15 * 60_000 + 1000))
  expect(screen.getByText(/Time is up/)).toBeTruthy()
  expect(radios('yes')[1].closest('fieldset')!.disabled).toBe(true)
  fireEvent.click(screen.getByText('Submit all answers'))
  await screen.findByText('1 of 5 correct')
})
it('time is up with nothing answered, or an unreadable number: it can still be handed in', async () => {
  vi.mocked(getConcept).mockImplementation(async () => pack(fresh({ type: 'number', options: undefined })))
  vi.useFakeTimers({ shouldAdvanceTime: true })
  exam(); await begin('5', '15'); fireEvent.change(screen.getAllByLabelText(/Your answer/)[0], { target: { value: 'many' } })
  await act(() => vi.advanceTimersByTimeAsync(15 * 60_000 + 1000))
  fireEvent.click(screen.getByText('Submit all answers'))
  await screen.findByText('0 of 5 correct')
})
it('without a clock there is none', async () => { exam(); await begin('5'); expect(screen.queryByRole('timer')).toBeNull() })
it('marking that fails halfway keeps the answers, and does not mark the same answer twice', async () => {
  let k = 0
  vi.mocked(gradeItem).mockImplementation(async () => { if (++k === 3) throw Error('offline'); return { ok: true, feedback: '', afterwards: '' } })
  exam(); await begin('5'); radios('yes').forEach((r) => fireEvent.click(r))
  fireEvent.click(screen.getByText('Submit all answers'))
  await screen.findByText(/Your answers are still here/)
  expect(saved.marks).toEqual([]); expect(radios('yes').every((r) => r.checked)).toBe(true)
  fireEvent.click(screen.getByText('Submit all answers'))
  await screen.findByText('5 of 5 correct')
  expect(gradeItem).toHaveBeenCalledTimes(6)
})
it('a question the server can no longer mark is left out of the result', async () => {
  let k = 0
  vi.mocked(gradeItem).mockImplementation(async () => { if (++k === 1) throw Object.assign(Error('expired'), { code: 'KEY_GONE' }); return { ok: true, feedback: '', afterwards: '' } })
  exam(); await begin('5'); radios('yes').forEach((r) => fireEvent.click(r))
  fireEvent.click(screen.getByText('Submit all answers'))
  await screen.findByText('4 of 4 correct'); expect(saved.marks).toHaveLength(4)
  expect(screen.getByText(/1 question could no longer be marked and is left out/)).toBeTruthy()
})
it('leaving the page stops the writing', async () => {
  let go = (_: any) => {}
  vi.mocked(getConcept).mockImplementation(() => new Promise((ok) => { go = ok }))
  exam(); fireEvent.click(screen.getByText('Generate exam'))
  await waitFor(() => expect(getConcept).toHaveBeenCalledTimes(1))
  cleanup(); await act(async () => go(pack(fresh())))
  expect(getConcept).toHaveBeenCalledTimes(1)
})
it('the result is still there after a reload, and a damaged saved exam is ignored', async () => {
  exam(); await begin('5'); radios('yes').forEach((r) => fireEvent.click(r))
  fireEvent.click(screen.getByText('Submit all answers')); await screen.findByText('5 of 5 correct')
  cleanup(); exam(); expect(screen.getByText('5 of 5 correct')).toBeTruthy(); expect(saved.marks).toHaveLength(5)
  fireEvent.click(screen.getByText('Another check')); expect(screen.getByText('Generate exam')).toBeTruthy()
  for (const bad of ['{', 'null', '{"batch":[{}]}', '{"batch":[],"result":[{}],"missed":3}']) { cleanup(); sessionStorage.setItem('learnos.exam:k', bad); exam(); expect(screen.getByText('Generate exam')).toBeTruthy() }
})
it('leaving while it is being marked: the result is there on return, and it cannot be handed in twice', async () => {
  let go = () => {}
  const held = new Promise<void>((ok) => { go = ok })
  vi.mocked(gradeItem).mockImplementation(async () => { await held; return { ok: true, feedback: '', afterwards: '' } })
  exam(); await begin('5'); radios('yes').forEach((r) => fireEvent.click(r))
  fireEvent.click(screen.getByText('Submit all answers')); await waitFor(() => expect(gradeItem).toHaveBeenCalled())
  cleanup(); go(); await waitFor(() => expect(saved.marks).toHaveLength(5))
  exam(); expect(screen.getByText('5 of 5 correct')).toBeTruthy(); expect(screen.queryByText('Submit all answers')).toBeNull()
})
it('coming back while it is still being marked: it cannot be handed in again, and the result appears by itself', async () => {
  let go = () => {}
  const held = new Promise<void>((ok) => { go = ok })
  vi.mocked(gradeItem).mockImplementation(async () => { await held; return { ok: true, feedback: '', afterwards: '' } })
  exam(); await begin('5'); radios('yes').forEach((r) => fireEvent.click(r))
  fireEvent.click(screen.getByText('Submit all answers')); await waitFor(() => expect(gradeItem).toHaveBeenCalled())
  cleanup(); exam()
  expect((screen.getByText('Grading…') as HTMLButtonElement).disabled).toBe(true)
  go()
  await screen.findByText('5 of 5 correct')
  expect(saved.marks).toHaveLength(5); expect(gradeItem).toHaveBeenCalledTimes(5)
})
