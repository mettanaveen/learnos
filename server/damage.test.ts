// Damaged rows, with the real database and sync code (see devices.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
process.env.LEARNOS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'learnos-damage-'))
import { NOW, saved } from '../src/checkrows.fixture.ts'
import { closeTab, emptyDisk, front, newBrowser, openTab, reopen, type Browser, type Tab } from './devices.ts'

let tabs: Tab[] = []
const open = async (b: Browser) => { const t = await openTab(b); tabs.push(t); front(t); return t }
const again = async (t: Tab) => { const n = await reopen(t); tabs = tabs.map((x) => (x === t ? n : x)); front(n); return n }
const file = (f: (d: any) => void = () => {}): any => { const tables = saved(); f(tables); return { app: 'learnos', schema: 2, exportedAt: '', tables, local: { 'learnos.name': 'A' } } }
const raw = (b: Browser, t: string, key: unknown, change: (r: any) => void) => { const m = b.tables[t], k = [...m.keys()].find((x) => x === key || m.get(x)!.itemId === key), r = structuredClone(m.get(k)!); change(r); m.set(k, r) }
const count = (b: Browser, t: string) => b.tables[t].size
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] }) })
beforeEach(() => { tabs.forEach(closeTab); tabs = []; emptyDisk(); vi.setSystemTime(NOW + 60_000) })
afterAll(() => { vi.useRealTimers(); fs.rmSync(process.env.LEARNOS_DATA_DIR!, { recursive: true, force: true }) })

it('restore: the damaged rows are set aside and kept, the others come in, and the learner is told before', async () => {
  const b = newBrowser('laptop'), t = await open(b)
  const bk = t.app.validateBackup(file((d) => { delete d.packs[0].pack.rungs; delete d.evidence[0].itemId }))
  expect(t.app.damageOf(bk)).toBe('2 saved items were damaged. Set aside: 1 answer, 1 lesson.')
  await t.app.importAll(bk)
  expect([count(b, 'courses'), count(b, 'packs'), count(b, 'evidence')]).toEqual([1, 1, 4])
  expect((await t.app.keptApart()).map((r: any) => r.t).sort()).toEqual(['evidence', 'packs'])
  expect(t.app.damageOf(t.app.validateBackup(file()))).toBe('')
})
it('a file in which no course is left is refused, and nothing changes', async () => {
  const b = newBrowser('laptop'), t = await open(b)
  await t.app.importAll(file())
  expect(() => t.app.validateBackup(file((d) => { delete d.courses[0].concepts }))).toThrow(/courses/)
  expect(count(b, 'courses')).toBe(1)
})
it('the copy from before a restore can be taken back, and then taken back again', async () => {
  const b = newBrowser('laptop'), t = await open(b)
  await t.app.importAll(file()); expect(await t.app.beforeAt()).toBe(0) // there was nothing before
  await t.app.importAll(file((d) => { d.courses[0].title = 'Other'; d.evidence = [] }))
  expect(await t.app.beforeAt()).toBeGreaterThan(0); expect(count(b, 'evidence')).toBe(0)
  await t.app.goBack()
  expect(count(b, 'evidence')).toBe(5); expect((await t.app.listCourses())[0].title).toBe('Forces')
  await t.app.goBack()
  expect((await t.app.listCourses())[0].title).toBe('Other')
  expect((await t.app.exportAll()).tables).not.toHaveProperty('kept') // it never travels
})
it('full storage: a refused restore changes nothing', async () => {
  const b = newBrowser('laptop'), t = await open(b)
  await t.app.importAll(file()); b.full = true
  await expect(t.app.importAll(file((d) => { d.courses[0].title = 'Other' }))).rejects.toThrow()
  expect((await t.app.listCourses())[0].title).toBe('Forces'); expect(count(b, 'evidence')).toBe(5)
})
it('damage already in this browser is found at the start, once, and no edit is stamped', async () => {
  const b = newBrowser('laptop'), t = await open(b)
  await t.app.importAll(file()); const at = b.tables.courses.get('c')!.updatedAt
  raw(b, 'courses', 'c', (r) => { r.concepts[1] = null }); raw(b, 'evidence', 'c.1-r0-1', (r) => { r.at = 'x' }); raw(b, 'progress', 'c.1', (r) => { r.state = null })
  vi.setSystemTime(NOW + 120_000)
  expect(await t.app.repairHere()).toBe('3 saved items were damaged. Set aside: 1 answer, 1 place in a lesson. Repaired, with the damaged part left empty: 1 course.')
  expect(b.tables.courses.get('c')).toMatchObject({ updatedAt: at, concepts: [{ id: 'c.1' }, { id: 'c.3' }] })
  expect(await t.app.repairHere()).toBe(''); expect(await t.app.keptApart()).toHaveLength(3)
})
it('sync: a good row here is not lost to a damaged one in the other copy, and the good one goes back', async () => {
  const A = newBrowser('laptop'), B = newBrowser('tablet')
  let a = await open(A); await a.app.importAll(file()); await a.disk.saveToDisk()
  const b = await open(B) // takes the copy at its start
  expect(count(B, 'courses')).toBe(1)
  raw(B, 'courses', 'c', (r) => { delete r.concepts }); raw(B, 'packs', 'c.1', (r) => { r.pack.rungs[0].items = 'x' }); raw(B, 'evidence', 'c.1-r0-1', (r) => { delete r.correct })
  vi.setSystemTime(NOW + 180_000); await b.app.addEvidence({ ...saved().evidence[3], itemId: 'new', at: NOW + 170_000 }); await b.disk.saveToDisk()
  a = await again(a)
  expect([count(A, 'courses'), count(A, 'evidence')]).toEqual([1, 6]); expect(A.tables.packs.get('c.1')!.pack.rungs[0].items).toHaveLength(4)
  const c = await open(newBrowser('phone'))
  expect([count(c.browser, 'courses'), count(c.browser, 'evidence')]).toEqual([1, 6])
})
it('damage found here at the start: the good row in the copy on the computer comes back', async () => {
  const A = newBrowser('laptop'); let a = await open(A)
  await a.app.importAll(file()); await a.disk.saveToDisk()
  raw(A, 'courses', 'c', (r) => { r.concepts[1] = null }); raw(A, 'packs', 'c.2', (r) => { r.pack = null }); raw(A, 'evidence', 'c.1-r0-1', (r) => { r.at = 'x' })
  a = await again(a)
  expect(A.tables.courses.get('c')!.concepts).toHaveLength(3); expect([count(A, 'packs'), count(A, 'evidence')]).toEqual([2, 5])
})
it('a deleted course is gone from what was kept as well', async () => {
  const b = newBrowser('laptop'), t = await open(b)
  await t.app.importAll(file()); await t.app.importAll(file((d) => { d.packs[0].pack = null }))
  await t.app.deleteCourse('c')
  expect(JSON.stringify([...b.tables.kept.values()])).not.toMatch(/Forces|c\.1/)
})
