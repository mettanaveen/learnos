// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Course, Evidence } from '../types.ts'
import { cleanFigure } from '../engine/figure.ts'
import ExamCheck from './ExamCheck.tsx'
import MixedReview from './MixedReview.tsx'
import TestOut from './TestOut.tsx'

// A question read from a graph needs its graph on every screen that asks it, not only in the lesson.
const m = vi.hoisted(() => ({ item: null as any }))
m.item = { id: 'g1', keyId: 'k', kind: 'transfer', type: 'mcq', prompt: 'Read the speed at 3 s from the graph.', options: ['5', '8'], referenceAnswer: '', hints: [], afterwards: '',
  figure: cleanFigure({ kind: 'data', chart: 'scatter', title: 'Speed over time', x: { label: 'time', unit: 's' }, y: { label: 'speed', unit: 'm/s' }, points: [[0, 1], [1, 3], [3, 8]] }) }
vi.mock('../db.ts', async (o) => ({ ...(await o<any>()), listPacks: async () => [], getPack: async () => null, testOutTried: async () => false, markTestOutTried: async () => {} }))
vi.mock('../engine/review.ts', async (o) => ({ ...(await o<any>()), dueQueue: () => [], mixedReview: () => [{ courseId: 'c', conceptId: 'c.a', title: 'Speed', rung: 0, item: m.item }] }))
vi.mock('../api.ts', async (o) => ({ ...(await o<any>()), getConcept: async () => ({ rungs: [{ rung: 0, items: [m.item] }] }), gradeItem: vi.fn() }))
afterEach(cleanup)
const graph = async () => { await screen.findByText(m.item.prompt); return screen.getAllByRole('img').map((x) => x.getAttribute('aria-label')).join() }

it('mixed review shows the graph', async () => {
  render(<MixedReview courses={[]} evidence={[]} demo={false} onEvidence={() => {}} onHome={() => {}} />)
  expect(await graph()).toContain('Speed over time')
})
it('test out shows the graph', async () => {
  const items = ['core', 'transfer', 'why'].map((kind, i) => ({ ...m.item, id: 'g' + i, kind }))
  render(<TestOut conceptId="c.a" title="Speed" evidence={[]} loadItems={async () => items} onEvidence={() => {}} onLesson={() => {}} />)
  fireEvent.click(screen.getByText(/Know this already/))
  expect(await graph()).toContain('Speed over time')
})
it('the practice exam shows the graph', async () => {
  render(<ExamCheck course={{ id: 'c', title: 'C', concepts: [{ id: 'c.a', title: 'Speed' }] } as Course} evidence={[{ conceptId: 'c.a', rung: 0, at: Date.now() } as Evidence]} />)
  fireEvent.click(screen.getByLabelText('Speed'))
  fireEvent.click(screen.getByText('Generate exam'))
  expect(await graph()).toContain('Speed over time')
})
