// @vitest-environment jsdom
// A look at the explanation during a question counts as one hint for that question, if it was not answered yet.
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CardState, ConceptPack, Evidence, Item } from '../types.ts'

vi.mock('../db.ts', async (orig) => ({ ...(await orig<typeof import('../db.ts')>()), getTeach: vi.fn(async () => ({ versions: [], beliefs: [], breaks: '', updatedAt: 0 })), putTeach: vi.fn(async () => {}) }))
vi.mock('../api.ts', async (orig) => ({ ...(await orig<typeof import('../api.ts')>()), getImages: vi.fn(async () => []), readUrl: vi.fn(async () => ({})) }))
import ConceptCard from './ConceptCard.tsx'

afterEach(cleanup)
const q = (n: number): Item => ({ id: `i${n}`, kind: 'core', type: 'mcq', prompt: `Q${n}`, options: ['yes', 'no'], correctIndex: 0, referenceAnswer: '', hints: ['Think.'], afterwards: '' })
const pack: ConceptPack = { id: 'c1', title: 'T', context: '', needsFirst: [], misconceptions: [], wonder: '', readNext: [], rungs: [{ rung: 0, label: 'Basics', predict: 'p', explanation: 'Text.', example: '', items: [q(1), q(2)] }, { rung: 1, label: 'More', predict: 'p', explanation: 'More text.', example: '', items: [q(3)] }] }
const start: CardState = { rung: 0, phase: 'practice', guess: '', explainShown: null, tried: [], idx: 0, batchStart: 0, hints: 0, answerDraft: '', choice: null, result: null, wrongs: 0, dismissed: [] }

function mount(initial = start, before: Evidence[] = []) {
  const got: Evidence[] = [...before], saved: CardState[] = []
  const view = () => <ConceptCard intent={{ level: 'x', stage: 'high', subject: 's', region: 'r', topic: 't', goal: 'g' }} conceptTitle="T" conceptId="c1" pack={pack} loading={false} loadError={null} evidence={[...got]} demo={false}
    onEvidence={(e) => { got.push(e); r.rerender(view()) }} onMore={async () => 0} onRetry={() => {}} onRenew={async () => {}} initial={initial} onProgress={(s) => saved.push(s)} onHome={() => {}} onCourse={() => {}} ceiling={3} depth="basic" prereqs={[]} onGoTo={() => {}} />
  const r: ReturnType<typeof render> = render(view())
  return { got, saved }
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const look = () => { press('Show explanation'); press('Got it, try questions') }
const answer = async (option: 'yes' | 'no', n: number, got: Evidence[]) => {
  fireEvent.click(screen.getByLabelText(option)); press('Check')
  await waitFor(() => expect(got).toHaveLength(n))
}

it('a look before answering counts as one hint, for that question only', async () => {
  const { got } = mount()
  expect(screen.getByText('Counts as one hint')).toBeTruthy()
  look()
  expect(screen.queryByText('Think.')).toBeNull() // no hint text is opened
  await answer('yes', 1, got)
  expect(got[0].hintsUsed).toBe(1)
  expect(screen.queryByText('Counts as one hint')).toBeNull()
  press('Next')
  await answer('yes', 2, got)
  expect(got[1].hintsUsed).toBe(0)
})
it('a hint and a look count as two', async () => {
  const { got } = mount()
  press('Give me a hint')
  look()
  await answer('yes', 1, got)
  expect(got[0].hintsUsed).toBe(2)
})
it('the look is kept after going to another step and back', async () => {
  const passed: Evidence[] = [0, 1, 2].map((n) => ({ itemId: `old${n}`, conceptId: 'c1', rung: 0, kind: n === 2 ? 'transfer' : 'core', correct: true, hintsUsed: 0, answer: '', session: 's', at: n, ms: 1 }))
  const { got, saved } = mount({ ...start, rung: 1 }, passed) // the second step is open because the first is passed
  look()
  fireEvent.click(screen.getByRole('button', { name: /Basics/ })); press('More')
  expect(saved.at(-1)!.rung).toBe(1)
  if (screen.queryByRole('button', { name: 'I don’t know yet' })) press('I don’t know yet')
  press('Got it, try questions')
  await answer('yes', 4, got)
  expect(got[3].hintsUsed).toBe(1)
})
it('a hint is kept after going to another step and back', async () => {
  const passed: Evidence[] = [0, 1, 2].map((n) => ({ itemId: `old${n}`, conceptId: 'c1', rung: 0, kind: n === 2 ? 'transfer' : 'core', correct: true, hintsUsed: 0, answer: '', session: 's', at: n, ms: 1 }))
  const { got, saved } = mount({ ...start, rung: 1 }, passed)
  press('Give me a hint')
  look()
  fireEvent.click(screen.getByRole('button', { name: /Basics/ })); press('More')
  if (screen.queryByRole('button', { name: 'I don’t know yet' })) press('I don’t know yet')
  press('Got it, try questions')
  expect(screen.getByText('Think.')).toBeTruthy() // the hint that was opened is there again
  expect(saved.at(-1)!.hints).toBe(1)
  await answer('yes', 4, got)
  expect(got[3].hintsUsed).toBe(2)
})
it('a hint is still counted after a reload on the other step', async () => {
  const passed: Evidence[] = [0, 1, 2].map((n) => ({ itemId: `old${n}`, conceptId: 'c1', rung: 0, kind: n === 2 ? 'transfer' : 'core', correct: true, hintsUsed: 0, answer: '', session: 's', at: n, ms: 1 }))
  const first = mount({ ...start, rung: 1 }, passed)
  press('Give me a hint')
  fireEvent.click(screen.getByRole('button', { name: /Basics/ }))
  const place = first.saved.at(-1)!
  cleanup()
  const { got } = mount(place, passed)
  press('More')
  if (screen.queryByRole('button', { name: 'I don’t know yet' })) press('I don’t know yet')
  press('Got it, try questions')
  await answer('yes', 4, got)
  expect(got[3].hintsUsed).toBe(1)
})
it('a look after the first answer counts nothing', async () => {
  const { got } = mount()
  await answer('no', 1, got)
  expect(screen.queryByText('Counts as one hint')).toBeNull()
  look()
  expect(got.map((e) => e.hintsUsed)).toEqual([0])
})
it('the look is still counted after a reload', async () => {
  const first = mount()
  look()
  const place = first.saved.at(-1)!
  cleanup()
  const { got } = mount(place)
  await answer('yes', 1, got)
  expect(got[0].hintsUsed).toBe(1)
})
