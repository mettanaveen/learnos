import Dexie from 'dexie'
import { db, exportAll, importAll, moveOldLocal, repairHere, TABLES } from './db.ts'
import { learnOffset, loadOffset, offsetValue } from './clock.ts'
import { HOSTED } from './keys.ts'
import { storeThen } from './saving.ts'
import { adoptHead, canProtect, isEnvelope, isUnlocked, NeedSecret, openValue, protectionOn, sealObject } from './protect.ts'

// Local mode only: a copy of the learner's data is kept in a file on this computer (server/datafile.ts), so clearing browser data
// or opening the app from another address loses nothing. The browser database stays the working copy and wins when both exist.
// API keys are never part of it (exportAll leaves them out).
const URL_ = '/api/data'
const hdr = { 'content-type': 'application/json' }

// Which browser saved last, and when the disk copy we last saw was written. Two devices (laptop and tablet) share the one disk copy:
// when it was saved by another device after our last sync, we ask before replacing anything in either direction.
// crypto.randomUUID is missing on plain http (not a secure context, e.g. a tablet on the home network), so fall back to getRandomValues, then Math.random.
const newId = () => {
  const c = globalThis.crypto
  if (c?.randomUUID) return c.randomUUID()
  const b = c?.getRandomValues ? c.getRandomValues(new Uint8Array(16)) : Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256))
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}
export const dev = () => { let d = localStorage.getItem('learnos.device'); if (!d) { d = newId(); localStorage.setItem('learnos.device', d) } return d }
// A failed save is shown (DiskNotice), not swallowed. '' = last save fine.
const errListeners = new Set<(e: string) => void>()
let saveErr = ''
const setSaveErr = (v: string) => { saveErr = v; errListeners.forEach((f) => f(v)) }
export const onSaveError = (f: (e: string) => void) => { errListeners.add(f); if (saveErr) f(saveErr); return () => { errListeners.delete(f) } }
let plainOnce = false // set only by "turn off protection": the one save allowed to replace an encrypted disk copy with plain JSON
export const allowPlainOnce = () => { plainOnce = true }
const SEEN = 'learnos.diskSavedAt'
const seen = () => localStorage.getItem(SEEN) ?? ''
// "This device changed something since it last agreed with the copy on the computer." Kept per device (never in the snapshot).
const DIRTY = 'learnos.dirty'
// Each change writes a new mark (tabs share it), so the mark is only cleared when nothing changed since the export that was saved.
let marks = 0
const markDirty = () => { try { localStorage.setItem(DIRTY, `${dev().slice(0, 8)}.${Date.now()}.${++marks}`) } catch { /* no localStorage */ } }
const dirtyMark = () => { try { return localStorage.getItem(DIRTY) } catch { return null } }
const isDirty = () => dirtyMark() !== null
const clearDirty = (mark: string | null) => { if (dirtyMark() !== mark) return false; try { localStorage.removeItem(DIRTY) } catch { /* no localStorage */ } return true }
// A short non-blocking message about a sync that happened (shown on every screen, survives the reload that follows an import).
const noticeL = new Set<(m: string) => void>()
let notice = ''
try { notice = sessionStorage.getItem('learnos.syncmsg') ?? ''; sessionStorage.removeItem?.('learnos.syncmsg') } catch { /* no sessionStorage */ }
export const onSyncNotice = (f: (m: string) => void) => { noticeL.add(f); if (notice) f(notice); return () => { noticeL.delete(f) } }
export const clearSyncNotice = () => { notice = ''; noticeL.forEach((f) => f('')) }
const say = (m: string) => { notice = m; try { sessionStorage.setItem('learnos.syncmsg', m) } catch { /* ignore */ } noticeL.forEach((f) => f(m)) }
const reload = () => storeThen(() => { if (halted) owed = true; else location.reload() })
// The few rows a closing page can still send with keepalive: where the learner is and the progress rows changed since the last full save.
const pend = { progress: new Map<string, unknown>(), resume: undefined as unknown }
export const notePatch = (p: { progress?: { conceptId: string }; resume?: unknown }) => { if (p.progress) pend.progress.set(p.progress.conceptId, p.progress); if (p.resume) pend.resume = p.resume }
const listeners = new Set<(newer: string) => void>()
let newer = '' // savedAt of a disk copy from another device that this browser has not taken or declined
export const onNewerOnDisk = (f: (newer: string) => void) => { listeners.add(f); if (newer) f(newer); return () => { listeners.delete(f) } }
const setNewer = (v: string) => { newer = v; listeners.forEach((f) => f(v)) }

// A protected disk copy is opened with the session key, or by asking for the passphrase or recovery code. Returns null when cancelled or wrong (nothing is imported).
async function plainSnap(snap: unknown): Promise<unknown | null> {
  if (!isEnvelope(snap)) return snap
  try { return await openValue(snap) } catch (e) {
    if (!(e instanceof NeedSecret)) return null
    if (!canProtect()) { window.alert('Your saved copy is protected, and this browser cannot open it over a plain http address. Open the app on the computer itself, or over https.'); return null }
    const s = window.prompt('Your saved copy is protected. Enter your passphrase or recovery code to restore it.')
    if (!s) return null
    try { return await openValue(snap, s) } catch { window.alert('That passphrase or recovery code did not work. Nothing was restored.'); return null }
  }
}

const markSeen = (savedAt: string) => { localStorage.setItem(SEEN, savedAt) }
// The stamping clock is corrected from the HTTP Date header of each reply (1 s resolution, +500 ms centres it), kept in localStorage so offline use keeps the last good offset.
const OFFSET_KEY = 'learnos.clockOffset'
try { loadOffset(Number(localStorage.getItem(OFFSET_KEY))) } catch { /* no localStorage */ }
async function timedFetch(url: string, init?: RequestInit): Promise<Response> {
  const sent = Date.now()
  const r = await fetch(url, init)
  const recv = Date.now()
  const d = Date.parse(r.headers?.get?.('date') ?? '')
  if (Number.isFinite(d)) { const before = offsetValue(); learnOffset(d + 500, sent, recv); if (offsetValue() !== before) try { localStorage.setItem(OFFSET_KEY, String(offsetValue())) } catch { /* no localStorage */ } }
  return r
}
type DiskMeta = { exists?: boolean; savedAt?: string; savedBy?: string }
const fetchMeta = async (): Promise<DiskMeta | null> => { try { return await timedFetch(URL_ + '?meta=1').then((r) => (r.ok ? r.json() : null)) } catch { return null } }
// The disk copy when another device saved it after what this browser last saw; null otherwise (including offline).
async function diskNewer(): Promise<DiskMeta | null> {
  const m = await fetchMeta()
  return m?.exists && m.savedBy !== dev() && (m.savedAt ?? '') > seen() ? m : null
}
// Bring the copy on this computer and this browser together. Nothing changed here: take the disk copy. Both changed: merge row by row.
// The browser must reload afterwards (the caller does that), and a message says what happened.
async function reconcile(): Promise<'none' | 'blocked' | 'taken' | 'merged'> {
  const m = damaged ? await fetchMeta().then((x) => (x?.exists ? x : null)) : await diskNewer() // damaged rows here: the copy on the computer may still have them whole
  if (!m) return 'none'
  const j = await timedFetch(URL_).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  if (!j?.exists) return 'none'
  const snap = await plainSnap(j.snapshot)
  if (!snap) { setNewer(j.savedAt ?? m.savedAt ?? ''); return 'blocked' } // protected and cannot be opened here: the visible Load / Keep question
  let dirty = false
  const hurt = await bringIn(snap, (bad) => (dirty = isDirty() || bad)) || damaged // with damaged rows it is combined, so the whole ones here stay and go back
  damaged = ''
  if (isEnvelope(j.snapshot)) adoptHead(j.snapshot)
  markSeen(j.savedAt ?? m.savedAt ?? '')
  setNewer('')
  imported = true
  say((dirty ? 'Combined this device\'s progress with the copy saved on this computer.' : 'Synced with the copy saved on this computer.') + (hurt ? ` ${hurt}` : ''))
  return dirty ? 'merged' : 'taken'
}
// Puts a saved copy into this browser. The import's own change event is not a change by the learner; every other one marks this device as unsaved, up to the reload.
let importing = false
async function bringIn(snap: unknown, mergeIf: (damaged: boolean) => boolean, keep = false) {
  try { return await importAll(snap, { keepStamps: true, keep, mergeIf: (d) => { const m = mergeIf(d); importing = true; return m } }) } finally { importing = false }
}
// Once at the start, before anything else is read: damaged rows in this browser are mended or set aside (db.ts), so they cannot stop the app. Never throws.
let damaged = ''
export async function checkSaved(): Promise<void> {
  try { damaged = await repairHere() } catch { return }
  if (damaged) { markDirty(); say(damaged) }
}

// Load the disk copy into this browser (replacing what is here), or keep this device's copy (the next save replaces the disk one).
export async function takeDiskCopy(): Promise<void> {
  const j = await timedFetch(URL_).then((r) => (r.ok ? r.json() : null))
  if (!j?.exists) return
  const snap = await plainSnap(j.snapshot)
  if (!snap) return
  let mark: string | null = null
  const hurt = await bringIn(snap, () => { mark = dirtyMark(); return false }, true)
  if (isEnvelope(j.snapshot)) adoptHead(j.snapshot)
  markSeen(j.savedAt)
  clearDirty(mark)
  say('Loaded the copy saved on this computer.' + (hurt ? ` ${hurt}` : ''))
  reload()
}
export function keepThisDevice(): void { markSeen(newer || new Date().toISOString()); setNewer(''); markDirty(); say('Kept this device\'s progress; it will replace the copy on this computer.') }

const isEmpty = async () => {
  for (const t of TABLES) if (t !== 'tombstones' && (await db.table(t).count()) > 0) return false
  return true
}

// If this browser has no data but a snapshot exists on disk, restore it and reload once. Returns true when it reloads.
export async function restoreFromDisk(): Promise<boolean> {
  if (HOSTED) return false
  try {
    if (sessionStorage.getItem('learnos.restored') || !(await isEmpty())) return false
    const j = await timedFetch(URL_).then((r) => (r.ok ? r.json() : null))
    if (!j?.exists) return false
    sessionStorage.setItem('learnos.restored', '1') // never loop, even if the snapshot holds no rows
    const snap = await plainSnap(j.snapshot)
    if (!snap) return false
    const hurt = await importAll(snap, { keepStamps: true })
    if (hurt) say(hurt)
    if (isEnvelope(j.snapshot)) adoptHead(j.snapshot)
    markSeen(j.savedAt ?? '')
    reload()
    return true
  } catch { return false } // no server file, or the data is unreadable: start normally
}

// Before the app opens anything (so before it resumes): if the copy on this computer is newer, take or merge it, then reload. True when reloading.
export async function syncOnStart(): Promise<boolean> {
  if (HOSTED) return false
  try {
    if (await moveOldLocal().catch(() => false)) markDirty()
    const m = await fetchMeta()
    if (m && !m.exists && !(await isEmpty())) markDirty() // nothing saved on the computer yet: the first save is due
    return await syncNow()
  } catch { return false }
}
export async function syncNow(): Promise<boolean> {
  if (HOSTED || halted || busy) return false
  busy = true
  try {
    const r = await reconcile()
    if (r === 'taken') { imported = false; reload(); return true }
    if (r === 'merged') { imported = false; await push(); reload(); return true }
    return false
  } catch (e: any) { setSaveErr(`Could not sync with the copy on this computer (${e?.message ?? 'unknown error'}). Your progress is still in this browser.`); return false } finally { free() }
}
// The next save, if one was asked for meanwhile.
const free = () => { busy = false; idle.forEach((f) => f()); idle.clear(); if (again) { again = false; void saveToDisk() } }

let busy = false
let imported = false // a disk copy was taken or merged into this browser: it reloads once the save is done
let again = false // a change arrived while a save was running: save once more afterwards
// One POST of this browser's data. A conflict (another device saved first) is merged and sent once more. True when the disk copy now has this device's data.
async function push(): Promise<boolean> {
  if (halted) return false
  for (let attempt = 0; attempt < 2; attempt++) {
    const plain = plainOnce
    plainOnce = false
    const keep = keepOnce
    keepOnce = false
    const mark = dirtyMark()
    const body = await sealObject({ ...(await exportAll()), device: dev(), ...(keep ? { keepErased: true } : {}), ...(plain && !protectionOn() ? { allowPlain: true } : {}) })
    const r = await timedFetch(URL_, { method: 'POST', headers: { ...hdr, 'x-learnos-base': seen() }, body })
    if (r.ok) { const j = await r.json(); if (j?.savedAt) markSeen(j.savedAt); setSaveErr(''); if (clearDirty(mark)) { pend.progress.clear(); pend.resume = undefined } return true } // changed meanwhile: stays unsaved, saved again
    const j = await r.json().catch(() => null)
    if (r.status === 409 && j?.code === 'CONFLICT' && attempt === 0) { // another device saved after what we last saw: pull, merge, send again
      if (plain) plainOnce = true
      const m = await reconcile()
      if (m === 'blocked') return false
      if (m === 'none') return false
      continue
    }
    if (r.status === 409 && j?.code === 'ERASED') { setErased(true); return false } // never re-upload silently: the learner chooses
    setSaveErr(j?.error ?? 'Saving a copy on this computer failed. Your progress is still in this browser.')
    return false
  }
  return false
}
let halted = false
let keepOnce = false
let erased = false
const erasedL = new Set<(e: boolean) => void>()
const setErased = (e: boolean) => { if (erased === e) return; erased = e; if (e) setSaveErr(''); erasedL.forEach((f) => f(e)); if (e) say('This computer\'s copy was erased from another device. Erase this device too, or keep your data and upload it again.') }
export const onErasedElsewhere = (f: (e: boolean) => void) => { erasedL.add(f); if (erased) f(true); return () => { erasedL.delete(f) } }
// The two answers to "erased from another device": wipe this browser too, or keep it and send it back (the server accepts it once).
export async function eraseThisDevice(): Promise<void> { const m = await import('./erase.ts'); await m.wipeEverything({ onlyHere: true }) }
export async function keepAndReupload(): Promise<void> { keepOnce = true; setErased(false); await saveToDisk() }
// Erase-everything: no save may start from now on. Resolves once a save that is under way has ended. resumeSaving: nothing was erased after all.
let owed = false // a reload that was asked for meanwhile
const idle = new Set<() => void>()
export function haltSaving(): Promise<void> { halted = true; return busy ? new Promise((ok) => idle.add(ok)) : Promise.resolve() }
export function resumeSaving(): void { halted = false; markDirty(); if (owed) reload(); else void saveToDisk() }
export async function saveToDisk(): Promise<void> {
  if (HOSTED || halted || erased) return
  if (busy) { again = true; return }
  busy = true
  try {
    if (await isEmpty()) return // never replace a saved snapshot with an empty one
    if (protectionOn() && !isUnlocked()) { setSaveErr('Protection is on but locked, so your progress is not being copied to this computer. Unlock protection to save it.'); return }
    const r = await reconcile() // another device may have saved first: take or merge its copy before writing ours
    if (r === 'blocked') return
    if (r === 'taken') { imported = false; reload(); return }
    await push()
    if (imported) { imported = false; reload() }
  } catch (e: any) { setSaveErr(`Saving a copy on this computer failed (${e?.message ?? 'unknown error'}). Your progress is still in this browser.`) } finally { free() }
}

// What a closing page can still do: send the changed progress rows and the current position (small, keepalive) to be merged into the copy on this computer.
const PATCH_LIMIT = 58_000
export function sendPatch(): void {
  if (halted || erased) return
  if (HOSTED || protectionOn() || (!pend.progress.size && !pend.resume)) return
  try {
    let rows = [...pend.progress.values()]
    let text = JSON.stringify({ device: dev(), base: seen(), resume: pend.resume, progress: rows })
    if (text.length > PATCH_LIMIT) { rows = rows.slice(-1); text = JSON.stringify({ device: dev(), base: seen(), resume: pend.resume, progress: rows }) }
    if (text.length > PATCH_LIMIT) return
    void timedFetch('/api/datapatch', { method: 'POST', headers: hdr, body: text, keepalive: true }).then(async (r) => { const j = r.ok ? await r.json().catch(() => null) : null; if (j?.synced && j.savedAt) markSeen(j.savedAt) }).catch(() => {})
  } catch { /* the full save is the fallback */ }
}

// Save about a second after each change, and whenever the page is hidden or closed. Coming back to the page checks for newer progress from the other device.
// A change outside the database (a report, the name) is saved like any other; without this the next copy from another device would take its place.
let outside = () => {}
export const changedOutside = () => outside()
export function startAutosave(): () => void {
  if (HOSTED) return () => {}
  let t: number | undefined
  const later = () => { if (importing || halted) return; markDirty(); window.clearTimeout(t); t = window.setTimeout(() => void saveToDisk(), 1000) }
  const now = () => { window.clearTimeout(t); if (isDirty()) { sendPatch(); void saveToDisk() } }
  const hide = () => { if (document.visibilityState === 'hidden') now() }
  Dexie.on('storagemutated', later)
  outside = later
  const show = () => { if (document.visibilityState === 'visible') void syncNow() }
  document.addEventListener('visibilitychange', hide)
  document.addEventListener('visibilitychange', show)
  window.addEventListener('pagehide', now)
  if (isDirty()) later() // changes from an earlier visit that never reached the computer
  return () => {
    outside = () => {}
    window.clearTimeout(t)
    Dexie.on('storagemutated').unsubscribe(later)
    document.removeEventListener('visibilitychange', hide)
    document.removeEventListener('visibilitychange', show)
    window.removeEventListener('pagehide', now)
  }
}
