// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const { h, step } = vi.hoisted(() => {
  const h = { hosted: false, log: [] as string[], fail: '' }
  return { h, step: (name: string) => async () => { h.log.push(name); if (h.fail === name) throw new Error('blocked') } }
})
vi.mock('./keys.ts', () => ({ get HOSTED() { return h.hosted } }))
vi.mock('./db.ts', () => ({ db: { delete: step('courses'), close: () => {}, open: async () => {} } }))
vi.mock('./engine/docstore.ts', () => ({ eraseDocs: step('files'), pauseDocs: () => {} }))
vi.mock('./localdata.ts', () => ({ haltSaving: step('halt'), resumeSaving: () => { h.log.push('resume') } }))
import { wipeEverything } from './erase.ts'
import { keepTrying, unsaved } from './saving.ts'

const answer = (status: number, body: object = {}) => vi.stubGlobal('fetch', vi.fn(async () => { h.log.push('computer'); return new Response(JSON.stringify(body), { status }) }))
const reload = vi.fn()
beforeEach(() => { Object.assign(h, { hosted: false, log: [], fail: '' }); reload.mockClear(); vi.stubGlobal('location', { reload }); vi.stubGlobal('BroadcastChannel', undefined); localStorage.setItem('learnos.name', 'A'); localStorage.setItem('other', 'x'); answer(200) })
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

it('stops saving, erases the copy on the computer, then everything in the browser, and only then loads again', async () => {
  await keepTrying('progress:c.1', 'waiting', () => Promise.reject(new Error('full')))
  await wipeEverything()
  expect(h.log).toEqual(['halt', 'computer', 'courses', 'files']); expect(reload).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem('learnos.name')).toBeNull(); expect(localStorage.getItem('other')).toBe('x')
  expect(unsaved('progress:c.1')).toBeUndefined()
})
it.each([['courses', 'your courses and progress'], ['files', 'the text of your files']])('names what is left when %s cannot be erased, and still erases the rest', async (part, name) => {
  h.fail = part
  await expect(wipeEverything()).rejects.toThrow(`Not everything was erased. Still in this browser: ${name}.`)
  expect(h.log).toEqual(['halt', 'computer', 'courses', 'files']); expect(reload).not.toHaveBeenCalled()
})
it('a file the computer could not delete is reported, not passed over', async () => {
  answer(500, { code: 'ERASE_FAILED', error: 'Still in the folder data: learnos-data.json.' })
  await expect(wipeEverything()).rejects.toThrow('Not everything was erased. Still in the folder data: learnos-data.json.')
  expect(reload).not.toHaveBeenCalled(); expect(h.log).not.toContain('resume')
})
it.each([500, 403])('an answer of %i erases nothing, says so and goes on saving', async (status) => {
  answer(status)
  await expect(wipeEverything()).rejects.toThrow('Nothing was erased')
  expect(h.log).toEqual(['halt', 'computer', 'resume']); expect(localStorage.getItem('learnos.name')).toBe('A')
})
it('hosted, on a server without a copy, or after an erase on another device, only this browser is erased', async () => {
  h.hosted = true
  await wipeEverything()
  h.hosted = false
  await wipeEverything({ onlyHere: true })
  expect(h.log).not.toContain('computer')
  answer(404)
  await wipeEverything()
  expect(reload).toHaveBeenCalledTimes(3)
})
