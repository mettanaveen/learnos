// @vitest-environment jsdom
// Issue 94: every step of a lesson replaces the one before it, so the pressed button is gone. The keyboard and the screen reader go on to the heading of the new part.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { CardState, ConceptPack, Item, Rung } from '../types.ts'

vi.mock('../db.ts', async (orig) => ({
  ...(await orig<typeof import('../db.ts')>()),
  getTeach: vi.fn(async () => ({ versions: [], beliefs: [], breaks: '', updatedAt: 0 })),
  putTeach: vi.fn(async () => {}),
}))
vi.mock('../api.ts', async (orig) => ({
  ...(await orig<typeof import('../api.ts')>()),
  getBridge: vi.fn(async () => ''), getImages: vi.fn(async () => []), readUrl: vi.fn(async () => ({})),
  gradeItem: vi.fn(async () => ({ ok: true, feedback: 'Good.', afterwards: '' })),
  reexplain: vi.fn(async () => ({ style: 'a story', method: 'story', text: 'ANOTHER TEXT', beliefs: [], breaks: '' })),
}))
import ConceptCard from './ConceptCard.tsx'
import { gradeItem, reexplain } from '../api.ts'

const mcq = (id: string, prompt: string): Item => ({ id, keyId: `k-${id}`, kind: 'core', type: 'mcq', prompt, options: ['one', 'two'], referenceAnswer: '', hints: ['h1', 'h2', 'h3'], afterwards: '' }) as Item
const pack = (items: Item[]): ConceptPack => ({ id: 'c1', title: 'T', context: '', needsFirst: [], rungs: [{ rung: 0, label: 'Basics', predict: 'What happens?', explanation: 'The idea.', example: '', items } as Rung], misconceptions: [], wonder: '', readNext: [] })
const at = (o: Partial<CardState>): CardState => ({ rung: 0, phase: 'explain', guess: '', explainShown: null, tried: [], idx: 0, batchStart: 0, hints: 0, answerDraft: '', choice: null, result: null, wrongs: 0, dismissed: [], note: '', ink: {}, diag: null, bridge: null, ...o })
const card = (initial: CardState | null, p: ConceptPack | null) => (
  <ConceptCard intent={{ level: 'x', stage: 'high', subject: 's', region: 'r', topic: 't', goal: 'g' }} conceptTitle="Rates" conceptId="c1" pack={p} loading={!p} loadError={null} evidence={[]} demo={false}
    onEvidence={() => {}} onMore={async () => 0} onRetry={() => {}} onRenew={async () => {}} initial={initial} onProgress={() => {}} onHome={() => {}} onCourse={() => {}} ceiling={3} depth="basic" prereqs={[]} onGoTo={() => {}} />
)
const mount = (initial: CardState | null = null, items = [mcq('i1', 'Is $x$ larger?'), mcq('i2', 'Second?')]) => render(card(initial, pack(items)))
const press = async (name: string | RegExp) => { const b = screen.getByRole('button', { name }); b.focus(); await act(async () => { fireEvent.click(b) }) }
const heading = (name: string | RegExp) => screen.getByRole('heading', { name })
beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('focus between the steps of a lesson', () => {
  it('goes to the heading of the new part: guess, idea, overview', async () => {
    mount()
    await press('Start the lesson')
    expect(document.activeElement).toBe(heading('Rates'))
    await press('I don’t know yet')
    expect(screen.getByText('The idea.')).toBeTruthy()
    expect(document.activeElement).toBe(heading('Rates'))
    await press('Overview')
    expect(document.activeElement).toBe(heading('Overview: Rates'))
  })
  it('goes to the question, and after the last one to the summary', async () => {
    mount(at({}), [mcq('i1', 'Only one?')])
    await press('Got it, try questions')
    expect(document.activeElement?.textContent).toContain('Question 1 of 1')
    fireEvent.click(screen.getByRole('radio', { name: 'one' }))
    await press('Check')
    await press('Next')
    expect(document.activeElement).toBe(heading('Good work so far'))
  })
  it('goes to the stopping place on Pause, and back to the lesson on Keep going', async () => {
    mount(at({}))
    await press('Pause')
    expect(document.activeElement).toBe(heading('Good place to stop'))
    await press('Keep going')
    expect(document.activeElement).toBe(heading('Rates'))
    cleanup()
    mount(at({ phase: 'practice' }))
    await press('Pause'); await press('Keep going')
    expect(document.activeElement?.textContent).toContain('Question 1 of 2')
  })
  it('goes to the new explanation when another way was asked for', async () => {
    mount(at({}))
    await press('Explain another way')
    expect(screen.getByText('ANOTHER TEXT')).toBeTruthy()
    expect(document.activeElement).toBe(heading('A different way to see it'))
  })
  it('goes back to the pressed button when nothing came of it', async () => {
    vi.mocked(reexplain).mockRejectedValueOnce(new Error('No answer from the AI.'))
    mount(at({}))
    await press('Explain another way')
    expect(screen.getByRole('alert').textContent).toBe('No answer from the AI.')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Explain another way' }))
  })
  it('goes to the last hint once there is no hint button left', async () => {
    mount(at({ phase: 'practice' }))
    for (;;) { const b = screen.queryByRole('button', { name: /hint$/ }); if (!b) break; b.focus(); fireEvent.click(b) }
    expect(document.activeElement?.tagName).toBe('LI')
    expect(document.activeElement).toBe(document.querySelector('.hints li:last-child'))
  })
  it('never leaves a field someone is typing in', async () => {
    let done: (r: unknown) => void = () => {}
    vi.mocked(reexplain).mockReturnValueOnce(new Promise((ok) => { done = ok }) as never)
    mount(at({}))
    await press('Explain another way')
    const note = screen.getByLabelText('Notes in your own words')
    note.focus()
    await act(async () => { done({ style: 'a story', method: 'story', text: 'ANOTHER TEXT', beliefs: [], breaks: '' }) })
    expect(screen.getByText('ANOTHER TEXT')).toBeTruthy()
    expect(document.activeElement).toBe(note)
  })
  it('does not move on the first load, nor when the lesson arrives', () => {
    const r = render(card(null, null))
    r.rerender(card(null, pack([mcq('i1', 'Q')])))
    expect(screen.getByRole('button', { name: 'Start the lesson' })).toBeTruthy()
    expect(document.activeElement).toBe(document.body)
    cleanup()
    mount(at({}))
    expect(document.activeElement).toBe(document.body)
  })
})

describe('the choices of a question', () => {
  it('are one group, named by the question', () => {
    mount(at({ phase: 'practice' }), [mcq('i1', 'Which one is larger?')])
    const g = screen.getByRole('group', { name: 'Which one is larger?' })
    expect(g.tagName).toBe('FIELDSET')
    expect(g.querySelectorAll('input[type=radio]')).toHaveLength(2)
    expect(screen.getAllByText('Which one is larger?')).toHaveLength(1) // shown and read once
    expect(gradeItem).not.toHaveBeenCalled()
  })
})
