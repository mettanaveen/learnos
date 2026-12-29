import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { beforeReload, dropUnsaved, keepTrying, onWaiting, storeThen, unsaved } from './saving.ts'
import { db, getPack, getProgress, getTeach, markCleared, markTried, putTeach, saveCourse, savePack, saveProgress } from './db.ts'

const full = () => Promise.reject(new DOMException('full', 'QuotaExceededError'))
let seen: boolean[] = [], off = () => {}
beforeEach(() => {
  vi.spyOn(db, 'transaction').mockImplementation(((...a: any[]) => a[a.length - 1]()) as any); vi.spyOn(db.tombstones, 'get').mockResolvedValue(undefined as any)
  vi.useFakeTimers(); seen = []; off = onWaiting((w) => seen.push(w))
})
afterEach(() => { off(); dropUnsaved(() => true); vi.useRealTimers(); vi.restoreAllMocks() })

it('a failed save is shown, tried again, and the notice goes when it worked', async () => {
  let ok = false
  const write = vi.fn(() => (ok ? Promise.resolve() : full()))
  expect(await keepTrying('a', 'text', write)).toBe(false)
  expect(seen).toEqual([false, true]); expect(unsaved('a')).toBe('text')
  await vi.advanceTimersByTimeAsync(5000)
  expect(write).toHaveBeenCalledTimes(2)
  ok = true
  await vi.advanceTimersByTimeAsync(10_000)
  expect(write).toHaveBeenCalledTimes(3)
  expect(seen).toEqual([false, true, false]); expect(unsaved('a')).toBeUndefined()
  await vi.advanceTimersByTimeAsync(600_000)
  expect(write).toHaveBeenCalledTimes(3)
})
it('a later text for the same place replaces the waiting one, which is never written over it', async () => {
  const old = vi.fn(full), written: string[] = []
  await keepTrying('a', 'old', old)
  await keepTrying('a', 'new', async () => { written.push('new') })
  await vi.advanceTimersByTimeAsync(600_000)
  expect(old).toHaveBeenCalledTimes(1); expect(written).toEqual(['new']); expect(seen.at(-1)).toBe(false)
})
it('an old save that fails late does not come back after a newer one worked', async () => {
  let fail = (_e: Error) => {}
  const slow = keepTrying('a', 'old', () => new Promise((_ok, no) => { fail = no }))
  await keepTrying('a', 'new', async () => {})
  fail(new Error('full')); await slow
  expect(seen).toEqual([false]); expect(unsaved('a')).toBeUndefined()
})

it('a note that could not be saved is still there when the lesson is opened again, and keeps the time it was written', async () => {
  const at = Date.now(), rows: any[] = []
  let ok = false
  vi.spyOn(db.progress, 'get').mockImplementation((async () => undefined) as any)
  vi.spyOn(db.progress, 'put').mockImplementation((async (r: any) => { if (!ok) await full(); rows.push(r) }) as any)
  const state = { rung: 0, note: 'mine' } as any, told: any[] = []
  await saveProgress('c.1', state, (r) => told.push(r))
  expect(seen.at(-1)).toBe(true)
  expect((await getProgress('c.1'))?.note).toBe('mine')
  ok = true
  await vi.advanceTimersByTimeAsync(5000)
  expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ conceptId: 'c.1', updatedAt: at }); expect(told).toEqual(rows)
  expect(seen.at(-1)).toBe(false)
})
it('explanations, cleared topics and steps asked for are tried again too', async () => {
  let ok = false
  const rows = new Map<string, unknown>()
  vi.spyOn(db.meta, 'put').mockImplementation((async (r: any) => { if (!ok) await full(); rows.set(r.key, r.value) }) as any)
  vi.spyOn(db.meta, 'get').mockImplementation((async () => undefined) as any)
  const t = { versions: [{ rung: 0, method: '', text: 'T', at: 1, why: '', from: 'lesson' as const }], beliefs: [], breaks: '', updatedAt: 1 }
  await Promise.all([putTeach('c.1', t), markCleared('c.1'), markTried('c.1', [0, 1])])
  expect(seen.at(-1)).toBe(true)
  expect((await getTeach('c.1')).versions).toHaveLength(1)
  ok = true
  await vi.advanceTimersByTimeAsync(5000)
  expect([...rows.keys()].sort()).toEqual(['cleared:c.1', 'teach:c.1', 'tried:c.1']); expect(rows.get('tried:c.1')).toEqual([0, 1])
  expect(seen.at(-1)).toBe(false)
})
it('a lesson that could not be stored is given back to the app, and stored once there is room', async () => {
  const pack = { id: 'c1.k1', rungs: [{ rung: 0, items: [] }] } as any
  let ok = false
  const put = vi.spyOn(db.packs, 'put').mockImplementation((() => (ok ? Promise.resolve() : full())) as any)
  vi.spyOn(db.packs, 'get').mockImplementation((async () => undefined) as any)
  expect(await savePack(pack)).toBe(false)
  expect(seen.at(-1)).toBe(true); expect(await getPack('c1.k1')).toBe(pack)
  ok = true
  await vi.advanceTimersByTimeAsync(10_000)
  expect(put).toHaveBeenCalledTimes(2); expect(seen.at(-1)).toBe(false); expect(await getPack('c1.k1')).toBeNull()
})
it('two edits of a course made while storage is full are both stored once there is room', async () => {
  const stored = { id: 'c1', title: 'A', concepts: [{ id: 'c1.k1' }] } as any
  let ok = false, row = stored
  vi.spyOn(db.courses, 'get').mockImplementation((async () => row) as any)
  vi.spyOn(db.courses, 'put').mockImplementation((async (c: any) => { if (!ok) await full(); row = c }) as any)
  const one = { ...stored, title: 'B' }, two = { ...one, concepts: [...one.concepts, { id: 'c1.k2' }] }, told: any[] = []
  await saveCourse(one, stored, (c) => told.push(c)); await saveCourse(two, one, (c) => told.push(c))
  expect(seen.at(-1)).toBe(true)
  ok = true
  await vi.advanceTimersByTimeAsync(10_000)
  expect(row).toMatchObject({ title: 'B', concepts: [{ id: 'c1.k1' }, { id: 'c1.k2' }] }); expect(told).toEqual([row]); expect(seen.at(-1)).toBe(false)
})
it('the app reloads itself only after typed text is stored, also text typed while storing, and never waits for ever', async () => {
  const stored: string[] = [], reload = vi.fn(() => { stored.push('reload') })
  let box: string | undefined = 'one'
  const store = () => { const x = box; box = undefined; return x === undefined ? undefined : new Promise((ok) => setTimeout(() => { stored.push(x); if (x === 'one') box = 'two'; ok(0) }, 100)) }
  let stop = beforeReload(store)
  storeThen(reload)
  expect(reload).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(300)
  expect(stored).toEqual(['one', 'two', 'reload'])
  storeThen(reload); expect(reload).toHaveBeenCalledTimes(2) // nothing waits: at once
  stop()
  let asked = 0
  stop = beforeReload(() => (asked++ ? undefined : new Promise(() => {})))
  storeThen(reload); await vi.advanceTimersByTimeAsync(3000)
  expect(reload).toHaveBeenCalledTimes(3)
  stop()
})
