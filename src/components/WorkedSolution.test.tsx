// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { WorkedSolution } from './ConceptCard.tsx'
import type { Worked } from '../types.ts'

afterEach(cleanup)
const w: Worked = {
  problem: 'p', answer: '30', writeAs: '30',
  steps: [{ do: 'Find the area.', why: 'w', expr: '3*4', result: 12 }, { do: 'Multiply by the rate.', why: 'w', expr: 's1*5', result: 60 }, { do: 'Halve it.', why: 'w', expr: 's2/2', result: 30 }],
}
describe('WorkedSolution carry-through', () => {
  it('lets the learner change step 1 and see the final answer move', () => {
    render(<WorkedSolution w={w} n={0} />)
    expect(screen.getByText('What if a step is off?')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Wrong step'), { target: { value: '0' } })
    expect(screen.getByText(/Final answer: 30 becomes 33/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Wrong step'), { target: { value: '2' } })
    expect(screen.getByText(/does not change/)).toBeTruthy()
  })
  it('warns only when the answer disagrees with its calculation', () => {
    render(<WorkedSolution w={{ ...w, unchecked: true }} n={0} />)
    expect(screen.getByRole('note').textContent).toContain('does not match')
    cleanup(); render(<WorkedSolution w={w} n={0} />)
    expect(screen.queryByRole('note')).toBeNull()
  })
  it('shows nothing extra for text-only steps (old lessons)', () => {
    render(<WorkedSolution w={{ ...w, steps: w.steps.map((s) => ({ do: s.do, why: s.why })) }} n={0} />)
    expect(screen.queryByText('What if a step is off?')).toBeNull()
  })
})
describe('one step asks why before it shows the reason', () => {
  const s3 = { ...w, steps: [{ do: 'Read the numbers.', why: '' }, { do: 'Find the area.', why: 'Rows times columns.' }, { do: 'Multiply by the rate.', why: 'Each unit costs the same.' }] }
  it('hides one reason and shows it on a press, also with an empty box; the other steps stay as they were', () => {
    render(<WorkedSolution w={s3} n={0} />)
    expect(screen.queryByText(/Rows times columns/)).toBeNull()
    expect(screen.getByText(/Each unit costs the same/)).toBeTruthy()
    expect(screen.getAllByText('Why does this step work?')).toHaveLength(1)
    expect(screen.getByLabelText('Why does this step work?').closest('li')!.textContent).toContain('Find the area.')
    fireEvent.click(screen.getByRole('button', { name: 'Show the reason' }))
    expect(screen.getByText(/Rows times columns/)).toBeTruthy()
    expect(document.activeElement?.textContent).toContain('Rows times columns')
    expect(screen.queryByRole('button', { name: 'Show the reason' })).toBeNull()
  })
  it('keeps what was written next to the reason', () => {
    render(<WorkedSolution w={s3} n={0} />)
    fireEvent.change(screen.getByLabelText('Why does this step work?'), { target: { value: 'It is a rectangle.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show the reason' }))
    expect((screen.getByLabelText('Why does this step work?') as HTMLTextAreaElement).value).toBe('It is a rectangle.')
  })
  it('asks nothing when a solution has no reason', () => {
    render(<WorkedSolution w={{ ...w, steps: [{ do: 'Read the numbers.', why: '' }, { do: 'Add them.', why: ' ' }] }} n={0} />)
    expect(screen.queryByText('Why does this step work?')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Show the reason' })).toBeNull()
  })
})
