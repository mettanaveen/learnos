// Setting an answer aside, with the real database and sync code (see devices.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
process.env.LEARNOS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'learnos-aside-'))
import { counting, isAside } from '../src/engine/aside.ts'
import type { Evidence } from '../src/types.ts'
import { closeTab, emptyDisk, front, newBrowser, openTab, reopen, type Browser, type Tab } from './devices.ts'

const T = 1_800_000_000_000
let tabs: Tab[] = []
const open = async (b: Browser) => { const t = await openTab(b); tabs.push(t); front(t); return t }
const e = (itemId: string, correct: boolean, more: object = {}): Evidence => ({ itemId, conceptId: 'c1.a', rung: 0, kind: 'core', correct, hintsUsed: 0, session: 's', at: T + Number(itemId) * 1000, answer: `my ${itemId}`, ...more })
const rows = async (t: Tab) => (await t.app.loadAllEvidence()).sort((a, b) => a.at - b.at)
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] }) })
beforeEach(() => { tabs.forEach(closeTab); tabs = []; emptyDisk(); vi.setSystemTime(T + 60_000) })
afterAll(() => { vi.useRealTimers(); fs.rmSync(process.env.LEARNOS_DATA_DIR!, { recursive: true, force: true }) })

it('is stored on the answer itself, with the question, and can be undone', async () => {
  const t = await open(newBrowser('laptop'))
  await t.app.addEvidence(e('1', false))
  expect(isAside(await t.app.setAside(e('1', false), true, { q: 'Why?' }))).toBe(true)
  await t.app.setAside(e('1', false), true, { why: 'Same meaning.' })
  expect((await rows(t))[0].aside).toMatchObject({ on: true, q: 'Why?', why: 'Same meaning.' })
  await t.app.setAside(e('1', false), false)
  const all = await rows(t)
  expect(all).toHaveLength(1); expect(counting(all)).toHaveLength(1); expect(all[0]).toMatchObject({ correct: false, answer: 'my 1' })
})
it('a right answer, a second one on the topic, and an answer that is not saved are refused, also when another tab set the first aside', async () => {
  const b = newBrowser('laptop'), t = await open(b), other = await open(b)
  front(t)
  for (const x of [e('1', false), e('2', false), e('3', true)]) await t.app.addEvidence(x)
  await other.app.setAside(e('1', false), true)
  await expect(t.app.setAside(e('2', false), true)).rejects.toThrow(/another answer on this topic/)
  await expect(t.app.setAside(e('3', true), true)).rejects.toThrow()
  await expect(t.app.setAside(e('9', false), true)).rejects.toThrow(/not saved/)
  expect((await rows(t)).filter(isAside).map((x) => x.itemId)).toEqual(['1'])
})
it('the same question cannot be answered again to replace the set-aside answer', async () => {
  const t = await open(newBrowser('laptop'))
  await t.app.addEvidence(e('1', false)); await t.app.setAside(e('1', false), true)
  expect(await t.app.addEvidence(e('1', true, { at: T + 90_000 }))).toBeUndefined()
})
it('full storage: nothing changes and the learner hears of it', async () => {
  const b = newBrowser('laptop'), t = await open(b)
  await t.app.addEvidence(e('1', false)); b.full = true
  await expect(t.app.setAside(e('1', false), true)).rejects.toThrow()
  expect((await rows(t)).some(isAside)).toBe(false)
})
it('two devices: set aside on one, undone on the other, there once on both; a backup brings it back; erasing the course takes it away', async () => {
  const A = newBrowser('laptop'), B = newBrowser('tablet')
  let a = await open(A)
  await a.app.putCourse({ id: 'c1', concepts: [{ id: 'c1.a', title: 'A', prereqs: [] }], addedFromClass: {}, createdAt: T, lastActiveAt: T, intent: {} } as any)
  await a.app.addEvidence(e('1', false)); await a.disk.saveToDisk()
  let b = await open(B)
  await a.app.exportAll()
  front(a); await a.app.setAside(e('1', false), true); await a.app.addEvidence(e('2', true)); await a.disk.saveToDisk()
  vi.setSystemTime(T + 120_000)
  front(b); await b.app.addEvidence(e('3', true)); await b.disk.syncNow(); await b.disk.saveToDisk()
  const again = async (t: Tab) => { const n = await reopen(t); tabs = tabs.map((x) => (x === t ? n : x)); front(n); return n }
  b = await again(b); a = await again(a)
  for (const t of [a, b]) { const all = await rows(t); expect(all.map((x) => x.itemId)).toEqual(['1', '2', '3']); expect(all.map(isAside)).toEqual([true, false, false]) }
  front(b); const file = await b.app.exportAll()
  await b.app.setAside(e('1', false), false); await b.disk.saveToDisk()
  a = await again(a)
  expect((await rows(a)).some(isAside)).toBe(false)
  await a.app.importAll(JSON.parse(JSON.stringify(file)))
  expect((await rows(a)).map(isAside)).toEqual([true, false, false])
  await a.app.deleteCourse('c1')
  expect(await rows(a)).toEqual([])
})
it('a topic is not cleared by an answer that is set aside, and is by the answers that count', async () => {
  const t = await open(newBrowser('laptop')), { hasClearedFlag } = await import('../src/engine/complete.ts')
  for (const x of [e('1', true, { kind: 'why' }), e('2', false), e('3', false), e('4', true)]) await t.app.addEvidence(x)
  await t.app.setAside(e('2', false), true)
  expect(await t.app.db.meta.get('cleared:c1.a')).toBeUndefined()
  await t.app.addEvidence(e('5', true)) // 3 of the 4 that count are right
  expect((await t.app.db.meta.get('cleared:c1.a'))?.value).toBe(true)
  void hasClearedFlag
})
