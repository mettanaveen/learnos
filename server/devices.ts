// For tests only: several devices and tabs with the real save, merge and sync code (src/db.ts, src/localdata.ts, server/datafile.ts). Only the browser itself is replaced: its database is
// kept in memory here. Every tab loads its own copy of the app, so what a tab remembers is really its own, and is gone after a reload.
import fs from 'node:fs'
import { vi } from 'vitest'
import Dexie from 'dexie'
import { dataDir, loadSnapshot, patchSnapshot, saveSnapshot, snapshotMeta } from './datafile.ts'

type Rec = Record<string, any>
const KEYS: Record<string, (r: Rec) => any> = { courses: (r) => r.id, packs: (r) => r.conceptId, progress: (r) => r.conceptId, meta: (r) => r.key, projects: (r) => r.id, tombstones: (r) => `${r.kind}|${r.id}`, evidence: (r) => r.id, kept: (r) => r.key }
const idOf = (k: unknown) => (Array.isArray(k) ? k.join('|') : k)
const copy = <T>(v: T): T => (v === undefined ? v : structuredClone(v))
const quota = () => new DOMException('The browser has no room.', 'QuotaExceededError')

export interface Browser { name: string; tables: Record<string, Map<any, Rec>>; next: number; full: boolean; online: boolean; local: Rec; tabs: Tab[] }
export interface Tab { browser: Browser; db: any; app: typeof import('../src/db.ts'); disk: typeof import('../src/localdata.ts'); saving: typeof import('../src/saving.ts'); notes: typeof import('../src/notes.ts'); projects: typeof import('../src/projects.ts'); teach: typeof import('../src/engine/teachlog.ts'); reports: typeof import('../src/reports.ts'); reload: boolean; seen: Rec; session: Rec; heard?: () => void; during?: () => Promise<void> }

const storage = (data: Rec = {}): Rec => Object.assign(Object.create({
  getItem(k: string) { return Object.hasOwn(this, k) ? (this as Rec)[k] : null }, setItem(k: string, v: string) { (this as Rec)[k] = String(v) }, removeItem(k: string) { delete (this as Rec)[k] },
}), data)
export const newBrowser = (name: string): Browser => ({ name, tables: Object.fromEntries(Object.keys(KEYS).map((t) => [t, new Map()])), next: 1, full: false, online: true, local: storage({ 'learnos.device': name }), tabs: [] })

// ---- the part of Dexie the app uses ----
function connect(tab: Tab) {
  const { db, browser: b } = tab
  let depth = 0, touched = false
  const tell = () => { touched = false; b.tabs.forEach((t) => t.heard?.()) } // Dexie tells every tab of the browser
  const change = async <T>(f: () => T): Promise<T> => { const r = f(); touched = true; if (!depth) tell(); return r }
  const stops = (t: string) => { const h = db._allTables[t].hook; return h }
  const store = (t: string, row: Rec, add = false) => {
    if (b.full) throw quota()
    const rec = copy(row), h = stops(t)
    if (t === 'evidence' && rec.id === undefined) rec.id = b.next++
    const k = KEYS[t](rec), old = b.tables[t].get(k)
    if (old && add) throw new Error(`ConstraintError ${t} ${k}`)
    if (!old) h.creating.fire.call({}, k, rec)
    else for (const [path, v] of Object.entries(h.updating.fire.call({}, (Dexie as any).getObjectDiff(old, rec), k, copy(old)) ?? {})) (Dexie as any).setByKeyPath(rec, path, v)
    b.tables[t].set(k, rec)
    return k
  }
  const list = (t: string, rows: () => Rec[]): any => ({
    toArray: async () => rows().map(copy), count: async () => rows().length, primaryKeys: async () => rows().map(KEYS[t]), first: async () => copy(rows()[0]),
    filter: (f: (r: Rec) => boolean) => list(t, () => rows().filter(f)), reverse: () => list(t, () => rows().reverse()), toCollection: () => list(t, rows),
    sortBy: async (f: string) => rows().map(copy).sort((x, y) => (x[f] < y[f] ? -1 : 1)), orderBy: (f: string) => list(t, () => rows().sort((x, y) => (x[f] < y[f] ? -1 : 1))),
    where: (f: string) => ({ equals: (v: unknown) => list(t, () => rows().filter((r) => r[f] === v)) }),
    delete: async () => change(() => rows().forEach((r) => b.tables[t].delete(KEYS[t](r)))),
  })
  const api = Object.fromEntries(Object.keys(KEYS).map((t) => [t, {
    schema: db._allTables[t].schema,
    ...list(t, () => [...b.tables[t].values()]),
    get: async (k: unknown) => copy(b.tables[t].get(idOf(k))), put: (r: Rec) => change(() => store(t, r)), add: (r: Rec) => change(() => store(t, r, true)), bulkAdd: (rs: Rec[]) => change(() => rs.forEach((r) => store(t, r, true))),
    update: async (k: unknown, m: Rec) => { const old = b.tables[t].get(idOf(k)); if (!old) return 0; await change(() => store(t, { ...old, ...m })); return 1 },
    delete: (k: unknown) => change(() => { b.tables[t].delete(idOf(k)) }), bulkDelete: (ks: unknown[]) => change(() => ks.forEach((k) => b.tables[t].delete(idOf(k)))), clear: () => change(() => b.tables[t].clear()),
  }]))
  for (const t of Object.keys(api)) Object.defineProperty(db, t, { value: api[t], configurable: true })
  db.table = (t: string) => api[t]
  let turn: Promise<unknown> = Promise.resolve() // one transaction after the other, as in the browser; the app has none inside another
  db.transaction = (...a: any[]) => { const r = turn.then(() => transact(a.at(-1))); turn = r.catch(() => {}); return r }
  const transact = async (work: () => Promise<unknown>) => {
    const before = Object.fromEntries(Object.entries(b.tables).map(([t, m]) => [t, new Map(m)]))
    depth++
    try { const r = await work(); depth--; if (touched) tell(); return r } catch (e) { depth--; touched = false; b.tables = before; throw e }
  }
}

// ---- the page around the app ----
const g = globalThis as Rec
export function front(tab: Tab) {
  g.localStorage = tab.browser.local; g.sessionStorage = tab.session; g.indexedDB = {}
  g.location = { reload: () => { tab.reload = true }, search: '' }
  g.window = { setTimeout: () => 0, clearTimeout: () => {}, addEventListener: () => {}, removeEventListener: () => {}, alert: () => {}, prompt: () => null }
  g.document = { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} }
  g.fetch = async (url: string, init?: Rec) => {
    if (!tab.browser.online) throw new TypeError('offline')
    const reply = (status: number, json: unknown) => ({ ok: status < 400, status, json: async () => copy(json) })
    try {
      if (url.includes('datapatch')) return reply(200, patchSnapshot(JSON.parse(init!.body)))
      if (init?.method === 'POST') { const r = saveSnapshot(JSON.parse(init.body), { base: init.headers['x-learnos-base'] }); await tab.during?.(); return reply(200, r) }
      if (url.includes('meta=1')) return reply(200, snapshotMeta())
      const d = loadSnapshot()
      return reply(200, d ? { exists: true, ...d } : { exists: false })
    } catch (e: any) { if (!e.status) throw e; return reply(e.status, { code: e.code, error: e.message }) }
  }
}
export async function openTab(browser: Browser, session: Rec = storage()): Promise<Tab> {
  const tab = { browser, session, reload: false, seen: {} } as unknown as Tab
  front(tab)
  vi.resetModules()
  const on = (Dexie as Rec).on
  ;(Dexie as Rec).on = Object.assign((_e: string, f?: () => void) => { if (f) tab.heard = f; return { unsubscribe: () => {} } }, on)
  try {
    tab.app = await import('../src/db.ts'); tab.db = tab.app.db
    connect(tab)
    tab.disk = await import('../src/localdata.ts'); tab.saving = await import('../src/saving.ts'); tab.notes = await import('../src/notes.ts'); tab.projects = await import('../src/projects.ts'); tab.teach = await import('../src/engine/teachlog.ts'); tab.reports = await import('../src/reports.ts')
    tab.disk.startAutosave()
  } finally { (Dexie as Rec).on = on }
  browser.tabs.push(tab)
  // as App does: first a look for damaged rows, then the copy on the computer, then what is here
  await tab.disk.checkSaved()
  for (let n = 0; n < 4; n++) { if (!(await tab.disk.restoreFromDisk()) && !(await tab.disk.syncOnStart())) { if (!tab.reload) break } return reopen(tab) }
  await tab.app.migrateOnce().catch(() => {}); await tab.app.engineReady()
  return tab
}
export const closeTab = (tab: Tab) => { front(tab); tab.saving.dropUnsaved(() => true); tab.heard = undefined; const i = tab.browser.tabs.indexOf(tab); if (i >= 0) tab.browser.tabs.splice(i, 1) }
export const reopen = async (tab: Tab) => { const at = tab.browser.tabs.indexOf(tab); closeTab(tab); const t = await openTab(tab.browser, tab.session); const i = tab.browser.tabs.indexOf(t); tab.browser.tabs.splice(i, 1); tab.browser.tabs.splice(at, 0, t); return t }
export const emptyDisk = () => { for (const n of fs.existsSync(dataDir()) ? fs.readdirSync(dataDir()) : []) fs.rmSync(`${dataDir()}/${n}`, { recursive: true, force: true }) }
