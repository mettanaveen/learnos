// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import TestOut from './TestOut.tsx'

const db = vi.hoisted(() => ({ tried: false }))
vi.mock('../db.ts', () => ({ testOutTried: async () => db.tried, markTestOutTried: async () => { db.tried = true }, undoTestOutTried: async () => { db.tried = false }, markTestedOut: async () => {} }))
vi.mock('../api.ts', () => ({ gradeItem: () => Promise.reject(Object.assign(new Error('expired'), { code: 'KEY_GONE' })) }))
afterEach(cleanup)

it('retired questions do not use up the one check', async () => {
  const items = ['core', 'transfer', 'why'].map((kind, i) => ({ id: 'q' + i, kind, type: 'mcq', prompt: 'Pick ' + i, options: ['A', 'B'], referenceAnswer: '', hints: [], afterwards: '' })) as any
  const onEvidence = vi.fn()
  render(<TestOut conceptId="c" title="T" evidence={[]} loadItems={async () => items} onEvidence={onEvidence} onLesson={() => {}} />)
  fireEvent.click(screen.getByText(/Know this already/))
  fireEvent.click(await screen.findByLabelText('A'))
  expect(screen.getByRole('group', { name: 'Pick 0' })).toBeTruthy() // the choices are named by their question
  fireEvent.click(screen.getByText('Check'))
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('does not count'))
  expect(db.tried).toBe(false)
  expect(onEvidence).not.toHaveBeenCalled()
})
