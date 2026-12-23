// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import axe from 'axe-core'
import type { Course } from '../types.ts'

let have: string[] = []
let extra: Record<string, object> = {}
vi.mock('../db.ts', () => ({ listPacks: async () => have.map((id) => ({ id, ...extra[id] })) }))
import RebuildCourse from './RebuildCourse.tsx'

const course = { id: 'c1', title: 'C', concepts: ['a', 'b', 'c', 'd'].map((id) => ({ id, title: `T${id}` })) } as unknown as Course
const err = (code: string) => Object.assign(new Error(code), { code })
const open = async () => { fireEvent.click(await screen.findByRole('button', { name: /Refresh opened lessons/ })); fireEvent.click(screen.getByRole('button', { name: /^Refresh \d+ lesson/ })) }

const txt = () => screen.getByRole('status').textContent ?? ''
beforeEach(() => { have = ['a', 'b', 'c']; extra = {} })
afterEach(cleanup)

describe('RebuildCourse', () => {
  it('counts only lessons with computed worked answers from before p24', async () => {
    const rungs = [{ worked: [{ calc: '1+1' }] }]
    extra = { a: { rungs, meta: { promptVersion: 'p23' } }, b: { rungs, meta: { promptVersion: 'p24' } }, c: { rungs: [{}] } }
    render(<RebuildCourse course={course} rebuildOne={async () => {}} />)
    expect((await screen.findByRole('note')).textContent).toContain('1 opened lesson may show a wrong worked answer')
  })
  it('shows N, is disabled at 0, and explains itself', async () => {
    have = []
    const r = render(<RebuildCourse course={course} rebuildOne={async () => {}} />)
    const b = await screen.findByRole('button', { name: /Refresh opened lessons/ })
    expect((b as HTMLButtonElement).disabled).toBe(true); expect(b.getAttribute('title')).toBe('Open a lesson first')
    r.unmount(); have = ['a', 'c']
    render(<RebuildCourse course={course} rebuildOne={async () => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Refresh opened lessons (2)' }))
    const t = screen.getByRole('group', { name: 'Refresh opened lessons' }).textContent!
    expect(t).toContain('2 lessons you have already opened'); expect(t).toContain('not opened are untouched'); expect(t).toContain('Versions'); expect(t).toContain('stop at any time')
    expect((await axe.run(document.body as HTMLElement)).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  })
  it('runs one at a time in course order, updates status, summarises, continues past failures', async () => {
    let live = 0, peak = 0
    const order: string[] = []
    const rebuildOne = vi.fn(async (id: string) => { live++; peak = Math.max(peak, live); order.push(id); await Promise.resolve(); live--; if (id === 'b') throw err('BAD_JSON') })
    render(<RebuildCourse course={course} rebuildOne={rebuildOne} />)
    await open()
    await waitFor(() => expect(txt()).toContain('Rebuilt 2 of 3. 1 failed.'))
    expect(order).toEqual(['a', 'b', 'c']); expect(peak).toBe(1)
    expect(screen.getByText(/Failed: Tb/)).toBeTruthy()
  })
  it('shows the live line and Stop finishes the current lesson then halts', async () => {
    let release!: () => void
    const rebuildOne = vi.fn((id: string) => id === 'a' ? new Promise<void>((r) => { release = r }) : Promise.resolve())
    render(<RebuildCourse course={course} rebuildOne={rebuildOne} />)
    await open()
    await waitFor(() => expect(txt()).toContain('Rebuilding 1 of 3: Ta'))
    expect((screen.getByRole('button', { name: /Refresh opened lessons/ }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    release()
    await waitFor(() => expect(txt()).toContain('Stopped after 1 of 3'))
    expect(rebuildOne).toHaveBeenCalledTimes(1)
  })
  it('a quota error stops the whole run', async () => {
    const rebuildOne = vi.fn(async (id: string) => { if (id === 'b') throw err('RATE') })
    render(<RebuildCourse course={course} rebuildOne={rebuildOne} />)
    await open()
    await waitFor(() => expect(txt()).toContain('Your AI key hit its limit. Try again later; 1 of 3 done.'))
    expect(rebuildOne).toHaveBeenCalledTimes(2)
  })
  it.each(['QUOTA', 'KEY_REFUSED', 'NO_CREDIT', 'COST_CAP', 'OFFLINE'])('%s stops the run too, and says why in its own words', async (code) => {
    const rebuildOne = vi.fn(async (id: string) => { if (id === 'b') throw Object.assign(new Error('What went wrong.'), { code }) })
    render(<RebuildCourse course={course} rebuildOne={rebuildOne} />)
    await open()
    await waitFor(() => expect(txt()).toContain('What went wrong. 1 of 3 done.'))
    expect(rebuildOne).toHaveBeenCalledTimes(2)
  })
})
