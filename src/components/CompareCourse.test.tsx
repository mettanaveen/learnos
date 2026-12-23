// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const compareCourse = vi.fn()
const readPdf = vi.fn()
vi.mock('../api.ts', () => ({ compareCourse: (...a: unknown[]) => compareCourse(...a) }))
vi.mock('../material.ts', async (orig) => ({ ...(await orig<typeof import('../material.ts')>()), readPdf: (f: File) => readPdf(f) }))
const { default: CompareCourse } = await import('./CompareCourse.tsx')

const course = { id: 'c', title: 'Signals', concepts: [{ id: 'a', title: 'Sampling' }] } as any
const box = () => screen.getByLabelText('Other course outline') as HTMLTextAreaElement
const file = () => screen.getByLabelText('Load the other outline from a file')
const go = () => screen.getByRole('button', { name: 'Compare' }) as HTMLButtonElement
const pick = (f: File) => fireEvent.change(file(), { target: { files: [f] } })
const txt = (name: string, body: string) => new File([body], name)
beforeEach(() => { compareCourse.mockReset().mockResolvedValue({ covered: [], missing: [] }); readPdf.mockReset(); render(<CompareCourse course={course} onAdd={vi.fn()} />) })
afterEach(cleanup)

it('a text file fills the box; nothing is sent until Compare is pressed', async () => {
  pick(txt('syllabus.md', '1. Sampling\n2. Fourier series\n3. Convolution'))
  await waitFor(() => expect(box().value).toContain('Fourier series'))
  expect(compareCourse).not.toHaveBeenCalled()
  fireEvent.change(box(), { target: { value: `${box().value}\n4. Filters` } })
  fireEvent.click(go())
  await waitFor(() => expect(compareCourse).toHaveBeenCalledTimes(1))
  expect(compareCourse.mock.calls[0][1]).toContain('4. Filters')
})
it('a PDF goes through the browser reader and passes its note on', async () => {
  readPdf.mockResolvedValue({ text: 'Sampling, Fourier series, Convolution', note: 'Only the first 60 pages were read.' })
  pick(txt('handbook.PDF', 'x'))
  await waitFor(() => expect(box().value).toContain('Convolution'))
  expect(screen.getByText('Only the first 60 pages were read.')).toBeTruthy()
})
it('a long file is cut to what the server reads, and says so', async () => {
  pick(txt('long.txt', 'topic '.repeat(1900)))
  await waitFor(() => expect(box().value.length).toBeGreaterThan(7000))
  expect(box().value.length).toBeLessThanOrEqual(8000)
  expect(screen.getByText(/Only the first part of the file fits/)).toBeTruthy()
})
it.each([
  ['an unknown type', () => txt('notes.docx', 'x'), /Use a \.txt/],
  ['an empty file', () => txt('empty.txt', '  '), /No text was found/],
  ['a broken PDF', () => { readPdf.mockRejectedValue(new Error('bad')); return txt('a.pdf', 'x') }, /could not be read/],
])('%s gives a plain message and keeps what was typed', async (_n, make, msg) => {
  fireEvent.change(box(), { target: { value: 'What I typed myself, long enough' } })
  pick(make())
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(msg))
  expect(box().value).toBe('What I typed myself, long enough')
  expect(go().disabled).toBe(false)
})
