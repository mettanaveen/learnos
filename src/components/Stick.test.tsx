// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import Stick from './Stick.tsx'

const item = (id: string, prompt: string) => ({ id, keyId: id, kind: 'transfer', type: 'mcq', prompt, options: ['A', 'B'], hints: ['secret hint'], referenceAnswer: '', afterwards: '' })
const m = vi.hoisted(() => ({ items: [] as any[], made: vi.fn(), grade: vi.fn() }))
vi.mock('../db.ts', async (o) => ({ ...(await o<any>()), getPack: async () => ({ id: 'c.a', rungs: [{ rung: 1, items: m.items }] }) }))
vi.mock('../api.ts', async (o) => ({ ...(await o<any>()), getConcept: m.made, gradeItem: m.grade }))
afterEach(() => { cleanup(); m.made.mockReset(); m.grade.mockReset() })

const course = { id: 'c', title: 'C', intent: {}, concepts: [{ id: 'c.a', title: 'Alpha' }] } as any
const go = (p: object = {}) => {
  const onEvidence = vi.fn(), onOpen = vi.fn(), onDone = vi.fn()
  render(<Stick list={[{ courseId: 'c', conceptId: 'c.a', title: 'Alpha', rung: 1, from: 0, at: 0, days: 8 }]} courses={[course]} evidence={[{ itemId: 'old', conceptId: 'c.a', rung: 1, kind: 'core', correct: false, hintsUsed: 0, at: 1, session: 's', answer: 'my old idea' }]} onEvidence={onEvidence} onOpen={onOpen} onDone={onDone} {...p} />)
  return { onEvidence, onOpen, onDone }
}

it('uses a saved unanswered question, offers no hint, and shows the old answer beside the new one', async () => {
  m.items = [item('new', 'Fresh?')]; m.grade.mockResolvedValue({ ok: true, feedback: '', afterwards: 'Because.' })
  const { onEvidence } = go()
  await screen.findByText('Fresh?')
  expect(screen.getByRole('group', { name: 'Fresh?' })).toBeTruthy() // the choices are named by their question
  expect(m.made).not.toHaveBeenCalled()
  expect(screen.queryByText(/hint$/i)).toBeNull(); expect(screen.queryByText('secret hint')).toBeNull()
  expect(screen.queryByText(/my old idea/)).toBeNull() // not before they answer
  fireEvent.click(screen.getByLabelText('B')); fireEvent.click(screen.getByText('Check'))
  await screen.findByText('It stuck.')
  expect(screen.getByText(/8 days later/)).toBeTruthy(); expect(screen.getByText(/my old idea/)).toBeTruthy()
  expect(onEvidence).toHaveBeenCalledTimes(1)
  expect(onEvidence.mock.calls[0][0]).toMatchObject({ conceptId: 'c.a', itemId: 'new', rung: 1, correct: true, hintsUsed: 0, source: 'stick' })
})
it('writes a new question when every saved one was answered; a failure records nothing and can be retried', async () => {
  m.items = [item('old', 'Seen')]; m.made.mockRejectedValueOnce(new Error('No connection')).mockResolvedValueOnce({ rungs: [{ rung: 1, items: [item('x', 'seen'), item('y', 'Brand new')] }] })
  const { onEvidence } = go()
  await screen.findByText('No connection')
  fireEvent.click(screen.getByText('Try again'))
  await screen.findByText('Brand new')
  expect(onEvidence).not.toHaveBeenCalled()
})
it('“I don’t remember” counts as a slip and leads back to the lesson', async () => {
  m.items = [item('new', 'Fresh?')]
  const { onEvidence, onOpen } = go()
  await screen.findByText('Fresh?')
  fireEvent.click(screen.getByText('I don’t remember'))
  await screen.findByText('It slipped.')
  expect(m.grade).not.toHaveBeenCalled(); expect(onEvidence.mock.calls[0][0]).toMatchObject({ correct: false, source: 'stick' })
  fireEvent.click(screen.getByText('Go over it')); expect(onOpen).toHaveBeenCalledWith('c', 'c.a')
})
it('a grading failure keeps the answer and records nothing', async () => {
  m.items = [item('new', 'Fresh?')]; m.grade.mockRejectedValue(new Error('Offline'))
  const { onEvidence } = go()
  await screen.findByText('Fresh?')
  fireEvent.click(screen.getByLabelText('A')); fireEvent.click(screen.getByText('Check'))
  await waitFor(() => expect(screen.getByText('Offline')).toBeTruthy())
  expect(onEvidence).not.toHaveBeenCalled(); expect((screen.getByLabelText('A') as HTMLInputElement).checked).toBe(true)
})
it('a retired question is not offered again: the next saved one, then a new one', async () => {
  m.items = [item('r1', 'Retired one'), item('r2', 'Retired two')]
  m.grade.mockRejectedValue(Object.assign(new Error('expired'), { code: 'KEY_GONE' }))
  m.made.mockResolvedValue({ rungs: [{ rung: 1, items: [item('n', 'Written now')] }] })
  const { onEvidence } = go()
  const answer = async (prompt: string) => { await screen.findByText(prompt); fireEvent.click(screen.getByLabelText('A')); fireEvent.click(screen.getByText('Check')) }
  const first = (await screen.findByText(/^Retired (one|two)$/)).textContent!
  await answer(first)
  await answer(first === 'Retired one' ? 'Retired two' : 'Retired one')
  await screen.findByText('Written now')
  expect(m.made.mock.calls[0][5]).toEqual(expect.arrayContaining(['Retired one', 'Retired two'])) // still told not to repeat them
  expect(onEvidence).not.toHaveBeenCalled()
})
