// @vitest-environment jsdom
// The owner's rule: somebody who misses gets hints, never the answer. The server below breaks the rule on purpose and sends the answer with every miss; no screen may show it.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CardState, ConceptPack, Evidence, Practical } from '../types.ts'
import { gradeItem } from '../api.ts'
import ConceptCard from './ConceptCard.tsx'
import FormulaCard from './FormulaCard.tsx'
import SpotMistake from './SpotMistake.tsx'

vi.mock('../db.ts', async (o) => ({ ...(await o<any>()), getAim: async () => '', getTeach: async () => ({ versions: [], beliefs: [], breaks: '', updatedAt: 0 }), putTeach: async () => {} }))
vi.mock('../api.ts', async (o) => ({ ...(await o<any>()), gradeItem: vi.fn(), getImages: async () => [], readUrl: async () => ({}) }))
beforeEach(() => { vi.mocked(gradeItem).mockReset().mockImplementation((async (_: unknown, a: any) => ({ ok: a.choice === 0, feedback: '', belief: '', reference: 'Zebra force', afterwards: 'Because of the Quokka law.' })) as any) })
afterEach(cleanup)
const secret = /Full answer|Zebra force\b.*Quokka|Quokka/
const page = () => document.body.textContent ?? ''

const item = { id: 'i1', keyId: 'i1', kind: 'core', type: 'mcq', prompt: 'Question 1?', options: ['Zebra force', 'Lion pull'], hints: ['Hint one.', 'Hint two.', 'Hint three.'], referenceAnswer: '', afterwards: '' }
const lesson = (over: object = {}) => ({ id: 'c.a', title: 'Alpha', context: '', needsFirst: [], misconceptions: [], wonder: '', readNext: [], rungs: [{ rung: 0, label: 'Basics', predict: 'p', explanation: 'E', example: '', items: [item], ...over }] }) as unknown as ConceptPack
const state = (over: Partial<CardState> = {}): CardState => ({ rung: 0, phase: 'practice', guess: '', explainShown: null, tried: [], idx: 0, batchStart: 0, hints: 0, answerDraft: '', choice: null, result: null, wrongs: 0, dismissed: [], note: '', ink: {}, diag: null, bridge: null, ...over })
const card = (initial: CardState, pack = lesson(), evidence: Evidence[] = [], onEvidence = vi.fn()) => { render(<ConceptCard intent={{ level: 'x', stage: 'high', subject: 's', region: 'r', topic: 't', goal: 'g' }} conceptTitle="Alpha" conceptId="c.a" pack={pack} loading={false} loadError={null} demo={false} evidence={evidence} onEvidence={onEvidence} onMore={async () => 0} onRetry={() => {}} onRenew={async () => {}} initial={initial} onProgress={() => {}} onHome={() => {}} onCourse={() => {}} onGoTo={() => {}} prereqs={[]} depth="basic" ceiling={2} />); return onEvidence }

it('the lesson: every miss opens one more hint, none shows the answer, and going on is always possible', async () => {
  const ev = card(state())
  for (const n of [1, 2, 3, 3, 3]) {
    fireEvent.click(screen.getByLabelText('Lion pull')); fireEvent.click(screen.getByText('Check'))
    await screen.findByText('Not quite yet.')
    await waitFor(() => expect(screen.queryAllByText(/^Hint (one|two|three)\./)).toHaveLength(n))
    expect(page()).not.toMatch(secret)
    if (n > 1) { expect(screen.getByText(/go on: a new question on this idea comes later/)).toBeTruthy(); expect(screen.getByText('Next')).toBeTruthy() }
  }
  expect(screen.getByText(/Those are all the hints/)).toBeTruthy()
  expect(ev).toHaveBeenCalledTimes(1); expect(ev.mock.calls[0][0]).toMatchObject({ correct: false }) // no credit for what follows
  fireEvent.click(screen.getByLabelText('Zebra force')); fireEvent.click(screen.getByText('Check'))
  await screen.findByText(/Quokka/); expect(ev).toHaveBeenCalledTimes(1)
})
it('a place saved by an older version, with the answer in it, does not show it', () => {
  card(state({ wrongs: 2, choice: 1, result: { ok: false, reference: 'Zebra force', afterwards: 'Because of the Quokka law.' } as any }))
  expect(screen.getByText('Not quite yet.')).toBeTruthy(); expect(page()).not.toMatch(secret)
})
const practical = (over: object = {}): Practical => ({ formula: 'P = V * I', symbols: [{ sym: 'P', meaning: 'power', unit: 'W' }, { sym: 'V', meaning: 'voltage', unit: 'V' }, { sym: 'I', meaning: 'current', unit: 'A' }], why: '', derivation: [], factors: [{ name: 'Voltage', effect: 'More of it gives more power.' }, { name: 'All', effect: 'It is V * I in short.' }], ...over })
it('the worked example that the learner finishes: a miss opens the next line, never the answer', () => {
  const right = Array.from({ length: 6 }, (_, k) => ({ itemId: `x${k}`, conceptId: 'c.a', rung: 0, kind: 'core', correct: true, hintsUsed: 0, session: 's', at: k + 1 }) as Evidence)
  card(state({ phase: 'explain' }), lesson({ practical: practical({ example: { problem: 'Find it.', steps: ['Write the numbers down.', 'Multiply 6 by 7.', 'So it is 42.'], answer: 42, unit: 'W', calc: '6*7' } }) }), right)
  const box = screen.getByText('A worked example').closest('details')!
  const input = box.querySelector('input')!
  for (const v of ['5', '6', '7', '8']) { fireEvent.change(input, { target: { value: v } }); fireEvent.click([...box.querySelectorAll('button')].find((b) => b.textContent === 'Check')!); expect(box.textContent).toMatch(/Not quite/); expect(box.textContent).not.toMatch(/42|Answer:/) }
  fireEvent.change(input, { target: { value: '42' } }); fireEvent.click([...box.querySelectorAll('button')].find((b) => b.textContent === 'Check')!)
  expect(box.textContent).toMatch(/Answer: 42/)
})
const formula = (p: Practical) => { const ev = vi.fn(), done = vi.fn(); render(<FormulaCard pack={lesson({ practical: p })} rung={0} onEvidence={ev} onDone={done} />); return { ev, done } }
it('a formula card: a miss brings hints, not the formula, and counts once', () => {
  const { ev, done } = formula(practical({ formula: 'p = v * i', drill: { question: 'Power from {v} and {i}?', expr: 'v*i', vars: { v: { min: 2, max: 9, step: 1 }, i: { min: 2, max: 9, step: 1 } }, unit: 'W' } }))
  const type = (t: string) => { fireEvent.change(screen.getByLabelText(/^Write it with/), { target: { value: t } }); fireEvent.click(screen.getByText(/^Check/)) }
  for (const w of ['v+i', 'v-i', 'v/i']) { type(w); expect(screen.getByText(/Not the same yet/)).toBeTruthy(); expect(page()).toMatch(/voltage/); expect(page()).not.toMatch(/v\s*\*\s*i/i) }
  fireEvent.click(screen.getByText('Go on')); expect(done).toHaveBeenCalled()
  type('i*v'); expect(screen.getByText(/Your first answer is the one that counts/)).toBeTruthy()
  expect(ev).toHaveBeenCalledTimes(1); expect(ev.mock.calls[0][0]).toMatchObject({ correct: false })
})
it('a formula card without a check: somebody who cannot recall it gets hints, not the formula', () => {
  const { ev } = formula(practical())
  fireEvent.click(screen.getByText('I can’t recall it'))
  expect(page()).toMatch(/voltage/); expect(page()).not.toMatch(/V \* I/); expect(ev.mock.calls[0][0]).toMatchObject({ correct: false })
  expect(screen.getByText('Go on')).toBeTruthy()
})
it('"Is this answer right?": a miss brings a hint, never which line or what is right', () => {
  const step = (expr: string, result: number) => ({ text: 'Step', expr, result, unit: 'N', verified: true })
  const numerical = { problem: 'Find the force.', steps: [step('6*7', 42), step('s1+1', 43)], answer: 43, unit: 'N', sensitivity: [] }
  const line = (expr: string, result: number) => ({ expr, result, unit: 'N' })
  render(<SpotMistake numerical={numerical} planted={{ wrong: 0, lines: [line('6*7', 420), line('(420)+1', 421)], right: [line('6*7', 42), line('(42)+1', 43)] }} />)
  for (let n = 0; n < 4; n++) { fireEvent.click(screen.getByLabelText('No mistake')); fireEvent.click(screen.getByText('Check')); expect(page()).toMatch(/Not quite yet/); expect(page()).not.toMatch(/\b42\b|\b43\b|is wrong\./) }
})
