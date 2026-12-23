// @vitest-environment jsdom
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { CardState, ConceptPack } from '../types.ts'

vi.mock('../db.ts', async (orig) => ({
  ...(await orig<typeof import('../db.ts')>()),
  getTeach: vi.fn(async () => ({ versions: [], beliefs: [], breaks: '', updatedAt: 0 })),
  putTeach: vi.fn(async () => {}),
}))
vi.mock('../api.ts', async (orig) => ({ ...(await orig<typeof import('../api.ts')>()), getBridge: vi.fn(async () => ''), getImages: vi.fn(async () => []), readUrl: vi.fn(async () => ({})) }))
import ConceptCard from './ConceptCard.tsx'
const mount = (st: CardState | null, ev: any[] = []) => {
  const save = vi.fn((_s: CardState) => {})
  const items = ['Q1', 'Q2', 'Q3', 'Q4'].map((q, i) => ({ id: `i${i + 1}`, keyId: `k${i + 1}`, kind: 'core', type: 'text', prompt: q, referenceAnswer: '', hints: [], afterwards: '' }))
  const pack: ConceptPack = { id: 'c1', title: 'T', context: '', needsFirst: [], rungs: [{ rung: 0, label: 'Basics', predict: 'p', explanation: 'THE EXPLANATION', example: '', items: items as any }], misconceptions: [], wonder: '', readNext: [] }
  render(<StrictMode><ConceptCard intent={{ level: 'x', stage: 'high', subject: 's', region: 'r', topic: 't', goal: 'g' }} conceptTitle="T" conceptId="c1" pack={pack} loading={false} loadError={null} evidence={ev} demo={false}
    onEvidence={() => {}} onMore={async () => 2} onRetry={() => {}} onRenew={async () => {}} initial={st} onProgress={save} onHome={() => {}} onCourse={() => {}} ceiling={3} depth="basic" prereqs={[]} onGoTo={() => {}} /></StrictMode>)
  return save
}
const answered = (n: number) => Array.from({ length: n }, (_, i) => ({ itemId: `i${i + 1}`, conceptId: 'c1', rung: 0, kind: 'core', correct: true, hintsUsed: 0, session: 's', at: i + 1 }))
const saved = (over: Partial<CardState> = {}): CardState => ({ rung: 0, phase: 'practice', guess: 'my guess', explainShown: null, tried: [], idx: 2, batchStart: 0, hints: 0, answerDraft: '', choice: null, result: null, wrongs: 0, dismissed: [], note: '', ink: {}, diag: null, bridge: null, ...over })
const { note: _n, ink: _i, diag: _d, bridge: _b, ...older } = saved()
const write = (t: string) => fireEvent.change(screen.getByLabelText('Notes in your own words'), { target: { value: t } })
afterEach(cleanup)

describe('opening a lesson is not an edit', () => {
  it.each([
    ['saved before', saved(), 2], ['never opened', null, 0], ['saved by an older version', older as CardState, 2],
    ['moved on to the question the answers point at', saved({ idx: 1 }), 2], ['answers on record, no saved place', null, 2], ['every question answered', saved({ idx: 3 }), 4],
  ] as [string, CardState | null, number][])('saves nothing: %s', (_t, st, n) => {
    expect(mount(st, answered(n))).not.toHaveBeenCalled()
  })
  it('the first change after opening is saved, even after the place moved by itself', () => {
    const save = mount(saved({ idx: 1 }), answered(2))
    write('mine')
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0]).toMatchObject({ note: 'mine', idx: 2 })
  })
  it('going back to the text it opened with is saved too', () => {
    const save = mount(saved({ note: 'a' }), answered(2))
    write('ab'); write('a')
    expect(save.mock.calls.map((c) => c[0].note)).toEqual(['ab', 'a'])
  })
  it('only a changed note gets a new version', () => {
    const save = mount(saved({ note: 'a', noteV: { x: 5 } }), answered(2))
    fireEvent.change(screen.getByRole('textbox', { name: /answer/i }), { target: { value: 'draft' } })
    expect(save.mock.calls.at(-1)![0]).toMatchObject({ note: 'a', noteV: { x: 5 }, answerDraft: 'draft' })
    write('b')
    const v = save.mock.calls.at(-1)![0].noteV!
    expect(v.x).toBe(5); expect(Object.keys(v)).toHaveLength(2)
  })
})
