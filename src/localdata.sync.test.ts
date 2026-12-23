import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mergeBackups } from './merge.ts'

// The browser's data in memory; a write reports itself like Dexie does (storagemutated).
let mine: any, changed: ((p?: unknown) => void) | undefined
const h = vi.hoisted(() => ({ listen: undefined as undefined | ((p?: unknown) => void) }))
vi.mock('dexie', () => ({ default: { on: Object.assign((_e: string, f?: any) => { if (f) h.listen = f; return { unsubscribe: () => { h.listen = undefined } } }, {}) } }))
const during = { import: undefined as undefined | (() => void) }
vi.mock('./db.ts', () => ({
  TABLES: ['progress'], db: { table: () => ({ count: async () => mine.tables.progress.length }) }, moveOldLocal: async () => false, validateBackup: (b: unknown) => b,
  exportAll: async () => structuredClone(mine),
  importAll: async (b: any, o: any) => { during.import?.(); mine = structuredClone(o?.mergeIf?.() ? mergeBackups(mine, b) : b); h.listen?.() },
}))
const store = new Map<string, string>()
const g = globalThis as any
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }
g.sessionStorage = { getItem: () => null, setItem: () => {} }
const reloads = vi.fn()
g.location = { reload: () => reloads() }
g.window = { setTimeout, clearTimeout, addEventListener: () => {}, removeEventListener: () => {} }
g.document = { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} }
import { saveToDisk, startAutosave, syncNow, takeDiskCopy } from './localdata.ts'

const row = (id: string, at = 5) => ({ conceptId: id, state: {}, updatedAt: at })
const snap = (...rows: any[]) => ({ app: 'learnos', schema: 2, tables: { progress: rows }, local: {} })
const write = (id: string) => { mine.tables.progress.push(row(id)); changed!() }
const ids = (b: any) => b.tables.progress.map((r: any) => r.conceptId).sort()
const dirty = () => store.has('learnos.dirty')
let posts: any[], onPost: () => void | Promise<void>, disk: any
let stop = () => {}
beforeEach(() => {
  stop(); store.clear(); reloads.mockClear(); posts = []; onPost = () => {}; during.import = undefined
  mine = snap(row('a')); disk = { savedBy: 'other', savedAt: '2099-01-01T00:00:00Z', snapshot: snap(row('b')) }
  vi.stubGlobal('fetch', async (u: string, init?: any) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(init.body)); await onPost(); return { ok: true, json: async () => ({ savedAt: '2099-02-01T00:00:00Z' }) } }
    return { ok: true, json: async () => (String(u).includes('meta=1') ? { exists: true, savedBy: disk.savedBy, savedAt: disk.savedAt } : { exists: true, ...disk }) }
  })
  stop = startAutosave(); changed = h.listen
})

describe('the "unsaved" mark', () => {
  it('stays when an answer is given while the merged copy is uploaded', async () => {
    store.set('learnos.dirty', '1')
    onPost = () => write('answer')
    expect(await syncNow()).toBe(true)
    expect(ids(posts[0])).toEqual(['a', 'b'])
    expect(ids(mine)).toContain('answer')
    expect(dirty()).toBe(true)
    disk = { ...disk, savedAt: '2099-03-01T00:00:00Z', snapshot: snap(row('b')) } // the other device saves again
    onPost = () => {}
    await syncNow()
    expect(ids(mine)).toContain('answer')
    expect(dirty()).toBe(false)
  })
  it('stays when an answer is given while a save finds, merges and uploads another copy', async () => {
    store.set('learnos.dirty', '1')
    onPost = () => write('answer')
    await saveToDisk()
    expect(dirty()).toBe(true)
    expect(reloads).toHaveBeenCalled()
  })
  it('stays when an answer is given between taking the other copy and the reload', async () => {
    const run = syncNow()
    while (!ids(mine).includes('b')) await new Promise((r) => setTimeout(r, 1))
    write('answer')
    await run
    expect(dirty()).toBe(true)
  })
  it('is gone after a copy was taken or loaded and nothing else changed', async () => {
    await syncNow()
    expect(ids(mine)).toEqual(['b']); expect(dirty()).toBe(false); expect(posts).toHaveLength(0)
    store.set('learnos.dirty', '1')
    await takeDiskCopy()
    expect(dirty()).toBe(false)
  })
  it('an answer given just before the other copy is put in is merged, not replaced', async () => {
    during.import = () => { during.import = undefined; write('late') }
    await syncNow()
    expect(ids(mine)).toEqual(['a', 'b', 'late'])
  })
  it('a change that arrives while a sync finds nothing new is saved afterwards', async () => {
    disk.savedBy = 'x'; store.set('learnos.diskSavedAt', disk.savedAt)
    const run = syncNow()
    write('c')
    await saveToDisk() // its turn comes while the sync is still looking
    await run
    await vi.waitFor(() => expect(posts).toHaveLength(1))
    expect(ids(posts[0])).toEqual(['a', 'c'])
  })
})
