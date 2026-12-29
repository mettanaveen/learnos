// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { saved } from '../checkrows.fixture.ts'
import ErrorBoundary from './ErrorBoundary.tsx'
import Figure from './Figure.tsx'
import Settings from './Settings.tsx'

const m = vi.hoisted(() => ({ before: 0, apart: [] as any[], goBack: vi.fn(async () => {}), importAll: vi.fn(async () => ''), forget: vi.fn(async () => {}) }))
vi.mock('../db.ts', async (o) => ({ ...(await o<any>()), beforeAt: async () => m.before, keptApart: async () => m.apart, goBack: m.goBack, importAll: m.importAll, forgetApart: m.forget }))
const noop = () => {}
beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ gemini: [], openrouter: null, nvidia: null, custom: null, search: null })))); vi.spyOn(console, 'error').mockImplementation(noop)
  Object.assign(m, { before: 0, apart: [] }); vi.clearAllMocks()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
const Bad = (): never => { throw new Error('boom') }
const settings = () => render(<Settings open onClose={noop} demo={false} onDemo={noop} name="" onName={noop} aiLine="" onKeysChanged={noop} />)
const file = (f: (d: any) => void) => { const tables = saved(); f(tables); return new File([JSON.stringify({ app: 'learnos', schema: 2, tables })], 'b.json') }

it('the error page does not say that all is well, and opens Settings although the app cannot be drawn', async () => {
  render(<ErrorBoundary><Bad /></ErrorBoundary>)
  expect(document.body.textContent).not.toMatch(/not affected/)
  expect(screen.queryByText(/copy from before/)).toBeNull()
  fireEvent.click(screen.getByText('Open Settings'))
  expect(await screen.findByLabelText('Restore from a file')).toBeTruthy()
})
it('the error page offers the copy from before, when there is one', async () => {
  m.before = Date.parse('2026-12-23T10:00:00')
  render(<ErrorBoundary><Bad /></ErrorBoundary>)
  fireEvent.click(await screen.findByRole('button', { name: /Go back to the copy from before/ }))
  await waitFor(() => expect(m.goBack).toHaveBeenCalled())
})
it('around one screen it uses the ways of the app, and goes away with the screen', async () => {
  const home = vi.fn(), open = vi.fn()
  const { rerender } = render(<ErrorBoundary at="card" onHome={home} onSettings={open}><Bad /></ErrorBoundary>)
  fireEvent.click(screen.getByText('Go to my courses')); fireEvent.click(screen.getByText('Open Settings'))
  expect(home).toHaveBeenCalled(); expect(open).toHaveBeenCalled()
  rerender(<ErrorBoundary at="home" onHome={home} onSettings={open}><p>Home again</p></ErrorBoundary>)
  expect(screen.getByText('Home again')).toBeTruthy()
})
it('a figure that cannot be drawn leaves the lesson standing', () => {
  render(<><p>Lesson</p><Figure figure={{ kind: 'matrix' } as any} /><Figure figure={{ kind: 'function', x: null } as any} /></>)
  expect(screen.getByText('Lesson')).toBeTruthy(); expect(screen.getAllByText('This figure could not be drawn.')).toHaveLength(2)
})
it('restore: says what is damaged before anything happens; a whole file says nothing', async () => {
  settings()
  const pick = (f: File) => fireEvent.change(screen.getByLabelText('Restore from a file'), { target: { files: [f] } })
  pick(file((d) => { delete d.packs[0].pack.rungs; delete d.evidence[0].itemId }))
  expect(await screen.findByText(/2 saved items were damaged. Set aside: 1 answer, 1 lesson./)).toBeTruthy()
  expect(screen.getByText(/This file has 1 course, .*4 answers/)).toBeTruthy(); expect(m.importAll).not.toHaveBeenCalled()
  pick(file(noop)); await screen.findByText(/5 answers/); expect(screen.queryByText(/damaged/)).toBeNull()
})
it('Settings: the copy from before and the damaged items can be found', async () => {
  m.before = Date.parse('2026-12-23T10:00:00'); m.apart = [{ t: 'packs', row: { a: 1 }, at: 5 }]
  settings()
  expect(await screen.findByText(/1 damaged item is kept apart/)).toBeTruthy(); expect(screen.getByText('Download it')).toBeTruthy()
  fireEvent.click(screen.getByText('Delete it')); await waitFor(() => expect(m.forget).toHaveBeenCalled())
  fireEvent.click(screen.getByRole('button', { name: /Go back to the copy from before/ })); await waitFor(() => expect(m.goBack).toHaveBeenCalled())
})
