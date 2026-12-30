// @vitest-environment jsdom
// In a mixed review, two alike topics come together with a question about the difference, and "Is this answer right?" follows: optional, not counted, hints after a miss.
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Course, Evidence } from '../types.ts'
import { cleanNumerical } from '../engine/numerical.ts'
import MixedReview from './MixedReview.tsx'

const numerical = cleanNumerical({ problem: 'How large is the force?', unit: 'N', answer: 900, steps: [{ text: 'Multiply', expr: '1200*3', result: 3600, unit: 'N' }, { text: 'Divide', expr: 's1/4', result: 900, unit: 'N' }] })
const pack = (id: string) => ({ id, rungs: [{ rung: 0, practical: { numerical }, items: [{ id: `${id}.q`, kind: 'core', type: 'mcq', prompt: `About ${id}`, options: ['yes', 'no'], correctIndex: 0, referenceAnswer: '', hints: [], afterwards: '' }] }] })
vi.mock('../db.ts', async (o) => ({ ...(await o<any>()), listPacks: async () => [pack('c.a'), pack('c.b')] }))
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const course = { id: 'c', subject: 'physics', title: 'C', intent: {}, concepts: [{ id: 'c.a', title: 'Alpha', prereqs: [], links: [{ to: 'c.b', kind: 'contrast' }] }, { id: 'c.b', title: 'Beta', prereqs: [] }] } as unknown as Course
const evidence: Evidence[] = ['c.a', 'c.b'].flatMap((conceptId) => [0, 1, 2].map((n) => ({ itemId: `${conceptId}.old${n}`, conceptId, rung: 0, kind: n === 2 ? 'transfer' as const : 'core' as const, correct: true, hintsUsed: 0, session: 's', at: n + 1 })))
const answer = async (next: string) => { fireEvent.click(screen.getByLabelText('yes')); fireEvent.click(screen.getByText('Check')); return screen.findByRole('button', { name: next }) }
const page = () => document.body.textContent ?? ''

async function round() {
  const onEvidence = vi.fn()
  render(<MixedReview courses={[course]} evidence={evidence} demo onEvidence={onEvidence} onHome={() => {}} />)
  await screen.findByText(/^About/)
  const first = await answer('Next')
  expect(page()).not.toMatch(/easy to mix up/)
  fireEvent.click(first)
  const last = await answer('Finish')
  expect(page()).toMatch(/These two are easy to mix up: (Alpha and Beta|Beta and Alpha)\. What told you/)
  fireEvent.click(last)
  return onEvidence
}

it('a planted mistake: misses bring hints, never the answer, and nothing is counted', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5) // line 2, ten times too large
  const onEvidence = await round()
  expect(screen.getByText('One more: is this answer right?')).toBeTruthy()
  expect(page()).toMatch(/One line may be wrong/)
  for (const n of [1, 2, 3, 3]) {
    fireEvent.click(screen.getByLabelText('No mistake')); fireEvent.click(screen.getByText('Check'))
    expect(screen.getAllByText(/^Hint:/)).toHaveLength(n)
    expect(page()).not.toMatch(/done right|= 900\b/)
  }
  fireEvent.click(screen.getByLabelText(/^Line 2\./)); fireEvent.click(screen.getByText('Check'))
  expect(screen.getByText('Yes, this line is wrong.')).toBeTruthy()
  expect(page()).toMatch(/done right.*= 900/); expect(page()).not.toMatch(/= 9000/)
  expect(onEvidence).toHaveBeenCalledTimes(2) // the two questions only
  expect(screen.getByText('Back to Home')).toBeTruthy()
})
it('no mistake gives the same first hint, and it can be skipped', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
  await round()
  fireEvent.click(screen.getByLabelText(/^Line 1\./)); fireEvent.click(screen.getByText('Check'))
  expect(screen.getByText('Hint: Work out each line yourself, from the top.')).toBeTruthy()
  fireEvent.click(screen.getByText('Skip'))
  expect(screen.queryByText('One more: is this answer right?')).toBeNull()
  expect(screen.getByText(/Done — 2 of 2 right/)).toBeTruthy()
})
