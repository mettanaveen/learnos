// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NOW, saved } from '../checkrows.fixture.ts'
import { forgetCleared, rememberSkipped } from '../engine/complete.ts'
import { PROOF } from '../engine/shown.ts'
import Contents from './Contents.tsx'
import FieldView from './FieldView.tsx'
import Book from './Book.tsx'

vi.mock('./Projects.tsx', () => ({ default: () => null }))
vi.mock('../db.ts', async (o) => ({ ...(await o<any>()), getPack: async () => null, getCourseProgress: async () => ({}), listProjects: async () => [] }))
const noop = () => {}
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as any
afterEach(() => { cleanup(); forgetCleared('c.2') })
const d = saved(), c = d.courses[0], ev = [...d.evidence.slice(0, 5)]
it('after one step of a topic no screen says that the topic is understood', async () => {
  const shows = [<Contents key="c" course={c} evidence={ev} demo={false} onOpen={noop} onCourse={noop} onBook={noop} />, <FieldView key="f" field="Physics" courses={[c]} evidence={ev} demo={false} onOpenCourse={noop} />]
  for (const s of shows) { const { container } = render(s); expect(container.textContent).toContain('0 of 3 topics understood, 1 in part'); expect(container.textContent).not.toMatch(/covered/); cleanup() }
})
it('Contents says "Skipped" for a skipped topic', () => {
  rememberSkipped('c.2', NOW)
  render(<Contents course={c} evidence={ev} demo={false} onOpen={noop} onCourse={noop} onBook={noop} />)
  expect(screen.getByRole('button', { name: /Topic c\.2.*Skipped/ })).toBeTruthy()
})
it('the book and its copies end with what they prove', async () => {
  const texts: Blob[] = []
  URL.createObjectURL = (b: any) => { texts.push(b); return 'blob:x' }; URL.revokeObjectURL = noop; HTMLAnchorElement.prototype.click = noop
  render(<Book course={c} evidence={ev} demo={false} onBack={noop} onOpen={noop} />)
  expect(screen.getByText(PROOF)).toBeTruthy(); expect(screen.getByText('Understood to Notice, step 1 of 3')).toBeTruthy()
  for (const b of ['Export as Markdown', 'Export as LaTeX', 'Publish as a web page']) fireEvent.click(screen.getByText(b))
  await vi.waitFor(() => expect(texts).toHaveLength(3))
  for (const t of texts) expect(await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsText(t) })).toContain(PROOF)
})
