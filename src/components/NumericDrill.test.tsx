// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import NumericDrill from './NumericDrill.tsx'
import { masteryProb } from '../engine/mastery.ts'

afterEach(() => vi.restoreAllMocks())

describe('NumericDrill plot', () => {
  it('shows no plot, dot or answer until the question is answered correctly', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0) // a = 2, so the answer is 7
    const drill = { expr: 'a * 2 + 3', vars: { a: { min: 2, max: 20, step: 1 } }, question: 'Find the result when a = {a}.', unit: '', unitCheck: 'ok' } as never
    const { container } = render(<NumericDrill drill={drill} conceptId="c" rung={1} evidence={[]} onEvidence={() => {}} />)
    const before = container.innerHTML
    expect(screen.queryByText('Plot it')).toBeNull()
    expect(container.querySelector('svg, circle, [aria-label*="marked"], [title]')).toBeNull()
    expect(before).not.toMatch(/marked point|result = 7/)
    fireEvent.change(container.querySelector('input')!, { target: { value: '99' } })
    fireEvent.click(screen.getByText('Check'))
    expect(screen.queryByText('Plot it')).toBeNull()
    expect(container.querySelector('svg')).toBeNull()
    fireEvent.change(container.querySelector('input')!, { target: { value: '7' } })
    fireEvent.click(screen.getByText('Check'))
    fireEvent.click(screen.getByText('Plot it'))
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/marked point a = 2, result = 7/)
  })
})

describe('NumericDrill unit', () => {
  const show = () => {
    vi.spyOn(Math, 'random').mockReturnValue(0) // v = 50, so the answer is 5000 m
    const onEvidence = vi.fn()
    const drill = { expr: 'v * 100', vars: { v: { min: 50, max: 60, step: 1 } }, question: 'How far at {v} m/s in 100 s?', unit: 'm', unitCheck: 'ok' } as never
    const { container, unmount } = render(<NumericDrill drill={drill} conceptId="c" rung={1} evidence={[]} onEvidence={onEvidence} />)
    const type = (value: string) => { fireEvent.change(container.querySelector('input')!, { target: { value } }); fireEvent.click(container.querySelector('button.primary')!) }
    return { type, onEvidence, unmount, text: () => container.textContent }
  }
  it.each([['5000', true], ['5000 m', true], ['5 km', true], ['5000 km', false], ['5000 s', false]])('%s is %s', (typed, ok) => {
    const d = show()
    d.type(typed)
    expect(d.onEvidence.mock.calls[0][0]).toMatchObject({ correct: ok })
    expect(d.text()).toContain(ok ? 'Right.' : 'Not quite.')
    d.unmount()
  })
  it('saves its answer as a drill, so the estimate does not treat it as a choice of four', () => {
    const d = show()
    d.type('5000')
    const saved = d.onEvidence.mock.calls[0][0]
    expect(saved.format).toBe('drill')
    expect(masteryProb([saved], 'c')).toBeGreaterThan(masteryProb([{ ...saved, format: 'mcq' }], 'c'))
    d.unmount()
  })
  it.each([['five', 'Type a number'], ['5000 furlongs', 'Use m, or type only the number.']])('%s is asked again and not counted', (typed, says) => {
    const d = show()
    d.type(typed)
    expect(d.text()).toContain(says)
    expect(d.onEvidence).not.toHaveBeenCalled()
    d.type('5000')
    expect(d.text()).not.toContain(says)
    d.unmount()
  })
})
