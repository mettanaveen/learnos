// @vitest-environment jsdom
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CardState, ConceptPack, Course, Evidence } from '../types.ts'
import { counting, isAside, sameAnswer } from '../engine/aside.ts'
import ConceptCard from './ConceptCard.tsx'
import MixedReview from './MixedReview.tsx'
import Stick from './Stick.tsx'
import You from './You.tsx'

const m = vi.hoisted(() => ({ pack: null as any, made: vi.fn(), grade: vi.fn() }))
vi.mock('../db.ts', async (o) => ({ ...(await o<any>()), listPacks: async () => [m.pack], getPack: async () => m.pack, getAim: async () => '', getTeach: async () => ({ versions: [], beliefs: [], breaks: '', updatedAt: 0 }), putTeach: async () => {} }))
vi.mock('../api.ts', async (o) => ({ ...(await o<any>()), getConcept: m.made, gradeItem: m.grade, getImages: async () => [], readUrl: async () => ({}) }))
const DAY = 86400_000
const item = (n: number) => ({ id: `i${n}`, keyId: `i${n}`, kind: 'core', type: 'mcq', prompt: `Question ${n}?`, options: ['A', 'B'], hints: ['h'], referenceAnswer: '', afterwards: '' })
const right = (n: number, at = Date.now() - 9 * DAY): Evidence => ({ itemId: `i${n}`, conceptId: 'c.a', rung: 0, kind: n === 1 ? 'why' : 'core', correct: true, hintsUsed: 0, session: 's', at: at + n, answer: 'A', ms: 9000 })
const course = { id: 'c', title: 'C', subject: 'S', intent: {}, concepts: [{ id: 'c.a', title: 'Alpha', prereqs: [] }] } as unknown as Course
beforeEach(() => { m.pack = { id: 'c.a', title: 'Alpha', context: '', needsFirst: [], misconceptions: [], wonder: '', readNext: [], rungs: [{ rung: 0, label: 'Basics', predict: 'p', explanation: 'E', example: '', items: [1, 2, 3, 4, 5].map(item) }] }; m.grade.mockReset(); m.made.mockReset(); m.grade.mockResolvedValue({ ok: false, feedback: '', afterwards: 'Because.', reference: 'A' }) })
afterEach(cleanup)

// The part of the app around these screens: one list of answers, split into those that count and those set aside.
let all: Evidence[] = []
function World({ start, show, fail }: { start: Evidence[]; show: (p: any) => React.ReactNode; fail?: string }) {
  const [list, setList] = useState(start)
  useEffect(() => { all = list }, [list])
  return <>{show({ evidence: counting(list), aside: list.filter(isAside), onEvidence: (e: Evidence) => setList((l) => [...l, e]),
    onAside: async (e: Evidence, on: boolean, note: object) => { if (fail) throw new Error(fail); setList((l) => l.map((x) => (sameAnswer(x, e) ? { ...x, aside: { ...x.aside, ...note, on, n: (x.aside?.n ?? 0) + 1, at: Date.now() } } : x))) } })}</>
}
const miss = async (n: number) => { await screen.findByText(`Question ${n}?`); fireEvent.click(screen.getByLabelText('B')); fireEvent.click(screen.getByText('Check')); await screen.findByText('Not quite yet.'); await twice() }
const twice = async () => { fireEvent.click(screen.getByLabelText('B')); fireEvent.click(await screen.findByText(/^Check( again)?$/)); await screen.findByText(/or go on/) } // the link comes with the second miss

it('mixed review: the miss is set aside at once, leaves the result, and can be counted again', async () => {
  render(<World start={[right(1), right(2), right(3)]} show={(p) => <MixedReview courses={[course]} demo onHome={() => {}} {...p} />} />)
  await miss(4)
  fireEvent.click(screen.getByText('I think this is marked wrong'))
  await screen.findByText('Set aside. It does not count.')
  expect(all.filter(isAside)).toMatchObject([{ itemId: 'i4', correct: false, aside: { q: 'Question 4?' } }])
  fireEvent.change(screen.getByLabelText(/What is wrong with it/), { target: { value: 'B means the same' } }); fireEvent.click(screen.getByText('Save the note'))
  await screen.findByText(/B means the same/)
  fireEvent.click(screen.getByText('Count it after all'))
  await screen.findByText('I think this is marked wrong'); expect(all.some(isAside)).toBe(false)
  fireEvent.click(screen.getByText('I think this is marked wrong')); await screen.findByText('Set aside. It does not count.')
  fireEvent.click(screen.getByText('Finish'))
  expect(screen.getByText('Done — 0 of 0 right, 1 set aside')).toBeTruthy()
})
it('no link after the first miss, after a right answer, or when nothing was answered', async () => {
  m.grade.mockResolvedValueOnce({ ok: false, feedback: '', afterwards: '', reference: '' })
  render(<World start={[right(1), right(2), right(3)]} show={(p) => <MixedReview courses={[course]} demo onHome={() => {}} {...p} />} />)
  await screen.findByText('Question 4?'); fireEvent.click(screen.getByLabelText('B')); fireEvent.click(screen.getByText('Check'))
  await screen.findByText(/^Try again/); expect(screen.queryByText('I think this is marked wrong')).toBeNull()
  cleanup()
  m.grade.mockResolvedValue({ ok: true, feedback: '', afterwards: 'Because.', reference: 'A' })
  const list = [{ courseId: 'c', conceptId: 'c.a', title: 'Alpha', rung: 0, from: 0, at: 0, days: 8 }]
  render(<World start={[right(1), right(2), right(3)]} show={(p) => <Stick list={list} courses={[course]} onOpen={() => {}} onDone={() => {}} {...p} />} />)
  await screen.findByText('Question 4?'); fireEvent.click(screen.getByText('I don’t remember'))
  await screen.findByText(/^Try again/); fireEvent.click(screen.getByLabelText('A')); fireEvent.click(screen.getByText('Check again'))
  await screen.findByText(/Full answer/); expect(screen.queryByText('I think this is marked wrong')).toBeNull()
})
it('a second one on the same topic is refused with the reason, and a refused save too', async () => {
  const before = { ...right(3), correct: false, aside: { on: true, n: 1, at: Date.now() - 1000 } }
  render(<World start={[right(1), right(2), right(5), before]} show={(p) => <MixedReview courses={[course]} demo onHome={() => {}} {...p} />} />)
  await miss(4) // never the one that was set aside
  fireEvent.click(screen.getByText('I think this is marked wrong'))
  expect((await screen.findByRole('alert')).textContent).toMatch(/another answer on this topic/); expect(all.filter(isAside)).toHaveLength(1)
  cleanup()
  render(<World start={[right(1), right(2), right(3)]} fail="No room." show={(p) => <MixedReview courses={[course]} demo onHome={() => {}} {...p} />} />)
  await miss(4); fireEvent.click(screen.getByText('I think this is marked wrong'))
  expect((await screen.findByRole('alert')).textContent).toBe('No room.')
})
it('the lesson: set aside after the second miss, and reopening goes on with the next question', async () => {
  const st: CardState = { rung: 0, phase: 'practice', guess: '', explainShown: null, tried: [], idx: 0, batchStart: 0, hints: 0, answerDraft: '', choice: null, result: null, wrongs: 0, dismissed: [], note: '', ink: {}, diag: null, bridge: null }
  const card = (initial: CardState | null) => (p: any) => <ConceptCard intent={{ level: 'x', stage: 'high', subject: 's', region: 'r', topic: 't', goal: 'g' }} conceptTitle="Alpha" conceptId="c.a" pack={m.pack as ConceptPack} loading={false} loadError={null} demo={false} onMore={async () => 0} onRetry={() => {}} onRenew={async () => {}} initial={initial} onProgress={() => {}} onHome={() => {}} onCourse={() => {}} ceiling={3} depth="basic" prereqs={[]} onGoTo={() => {}} {...p} />
  render(<World start={[]} show={card(st)} />)
  await miss(1)
  fireEvent.click(screen.getByText('I think this is marked wrong'))
  await screen.findByText('Set aside. It does not count.')
  const kept = all
  cleanup()
  render(<World start={kept} show={card(null)} />)
  await screen.findByText('Question 2?')
})
it('You: lists what was set aside, with the way back and the new question', async () => {
  const onBack = vi.fn(), now = Date.now()
  const old = { ...right(4, now - 3 * DAY), correct: false, answer: 'my words', aside: { on: true, n: 1, at: now - 2 * DAY, q: 'Question 4?', why: 'unfair' } }
  render(<World start={[right(1), old]} show={(p) => <You courses={[course]} active={[course]} demo={false} onStick={() => {}} name="" onName={() => {}} onOpen={() => {}} onHome={() => {}} onBack={onBack} {...p} />} />)
  const box = screen.getByRole('region', { name: 'Set aside' })
  for (const t of [/Question 4\?/, /my words/, /unfair/]) expect(box.textContent).toMatch(t)
  fireEvent.click(screen.getByText('Answer the new question')); expect(onBack).toHaveBeenCalledWith('c.a')
  fireEvent.click(screen.getByText('Count it after all'))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Set aside' })).toBeNull())
})
it('the new question is never the one set aside, and its answer is an ordinary one', async () => {
  const gone = { ...right(4), correct: false, aside: { on: true, n: 1, at: Date.now() - 2 * DAY, q: 'Question 5?' } } // a copy of the same words under another id
  m.made.mockResolvedValue({ rungs: [{ rung: 0, items: [{ ...item(5), id: 'copy' }, { ...item(9), prompt: 'In another form?' }] }] })
  render(<World start={[right(1), right(2), right(3), gone]} show={(p) => <Stick back list={[{ courseId: 'c', conceptId: 'c.a', title: 'Alpha', rung: 0, from: 0, at: 0, days: 2 }]} courses={[course]} onOpen={() => {}} onDone={() => {}} {...p} />} />)
  await screen.findByText('In another form?')
  expect(screen.queryByText(/It slipped/)).toBeNull()
  fireEvent.click(screen.getByLabelText('B')); fireEvent.click(screen.getByText('Check'))
  await screen.findByText('Not quite yet.'); await twice()
  expect(all.at(-1)).toMatchObject({ itemId: 'i9', correct: false }); expect(all.at(-1)!.source).toBeUndefined()
  fireEvent.click(screen.getByText('I think this is marked wrong'))
  expect((await screen.findByRole('alert')).textContent).toMatch(/new question/)
})
