import Dexie, { type Table } from 'dexie'
import { forgetCleared, forgetTried, hasClearedFlag, isCounted, rememberCleared, rememberCounted, rememberRungs, rememberSkipped, rememberTestedOut, rememberTried, settleFinished, triedOf } from './engine/complete.ts'
import { conceptCleared } from './engine/depth.ts'
import { counting, isAside, notAside, sameAnswer, WHY_MAX } from './engine/aside.ts'
import { mergeTeach, parseTeach, type Teach } from './engine/teachlog.ts'
import { syncNow } from './clock.ts'
import { checkRows, damageText, rowKey, type Change } from './checkrows.ts'
import { courseIdOf } from './engine/courseid.ts'
import { mergeBackups, pruneTombstones, type Tombstone } from './merge.ts'
import { foldLate, foldNotes } from './notes.ts'
import { applyEdit, applyLate, changedNow, stampEdit } from './courses.ts'
import { mergePack, sameLesson, type PackRow } from './packs.ts'
import { mergeProject } from './projects.ts'
import { dropUnsaved, keepTrying, unsaved } from './saving.ts'
import { mergeExam, parseExam, type ExamLog, type Mark } from './engine/examEvidence.ts'
import type { CardState, ConceptPack, Course, Evidence, Idea, Project } from './types.ts'

// Everything the learner owns lives in this browser (IndexedDB). Lessons are stored too, so
// coming back never costs a new model call.

interface ProgressRec { conceptId: string; courseId: string; state: CardState; updatedAt: number }
type EvRec = Evidence & { id?: number; courseId: string }
type Apart = { t: string; row: unknown; at: number }
interface Kept { key: 'before' | 'apart'; at: number; copy?: Backup; rows?: Apart[] } // before: everything as it was before a copy took its place; apart: damaged rows, as they were
interface MetaRec { key: string; value: unknown; updatedAt?: number }

export const db = new Dexie('learnos') as Dexie & {
  courses: Table<Course, string>
  packs: Table<PackRow, string>
  progress: Table<ProgressRec, string>
  evidence: Table<EvRec, number>
  meta: Table<MetaRec, string>
  projects: Table<Project, string>
  tombstones: Table<Tombstone, [string, string]>
  kept: Table<Kept, string>
}
db.version(1).stores({
  courses: 'id, subject, lastActiveAt',
  packs: 'conceptId, courseId',
  progress: 'conceptId, courseId',
  evidence: '++id, conceptId, courseId, at',
  meta: 'key',
})

db.version(2).stores({ projects: 'id, courseId, updatedAt' })

// Version 4: a deleted course leaves a tombstone, so a device that still has it cannot bring it back when they sync (see merge.ts).
db.version(4).stores({ tombstones: '[kind+id]' })

// Version 5: kept in this browser only, never in a backup or on another device: the copy from before a restore, and damaged rows (see checkrows.ts).
db.version(5).stores({ kept: 'key' })

// Version 3: courses get an updatedAt, so two devices that both changed can be merged row by row (see merge.ts). No index change.
db.version(3).stores({}).upgrade((tx) => tx.table('courses').toCollection().modify((c: { updatedAt?: number; lastActiveAt?: number; createdAt?: number }) => { if (c.updatedAt === undefined) c.updatedAt = c.lastActiveAt ?? c.createdAt ?? 0 }))

// Every edit of courses and meta stamps updatedAt, so no call site has to remember. Rows brought in by an import or merge keep the stamp they came with.
// A course that was only opened gets no stamp, and an edited one also remembers which fields changed (see courses.ts).
let stamping = true
const stampOn = (t: 'courses' | 'meta') => {
  db.table(t).hook('creating', (_k, obj: { updatedAt?: number }) => { if (stamping && obj.updatedAt === undefined) obj.updatedAt = syncNow() })
  // Dexie lists what differs between the two rows: a field that is missing now as undefined (a row put without its old stamp still needs one), and every list, also one with the same content.
  db.table(t).hook('updating', (mods: object, _k, old: object) => {
    const real = Object.entries(mods).filter(([f, v]) => v !== undefined || !/^(updatedAt|at)$/.test(f)).filter(([f, v]) => JSON.stringify(Dexie.getByKeyPath(old, f)) !== JSON.stringify(v)).map(([f]) => f)
    if (!stamping || real.some((f) => f === 'updatedAt' || (t === 'courses' && /^at(\.|$)/.test(f)))) return undefined
    return t === 'courses' ? stampEdit(real, old, syncNow()) : { updatedAt: syncNow() }
  })
}
stampOn('courses')
stampOn('meta')

// Dexie schema changes: add db.version(N).stores({...}).upgrade(tx => ...) below; version 2 needed no upgrade step.

// ---- Backup file: export, strict validation, stepwise upgrade, import ----
export const SCHEMA = 2 // version of the backup file format (not the IndexedDB version)
export const TABLES = ['courses', 'evidence', 'meta', 'packs', 'progress', 'projects', 'tombstones'] as const
const MAX_BYTES = 50 * 1024 * 1024
type Rec = Record<string, unknown>
export interface Backup { app: 'learnos'; schema: number; exportedAt: string; tables: Record<string, Rec[]>; local: Record<string, string> }
const SECRET = 'learnos.keys' // the learner's model keys: never in a backup, never restored from one
const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)

// UPGRADES[n] turns a schema-n file into schema n+1. Steps must tolerate missing fields.
export const UPGRADES: Record<number, (b: Rec) => Rec> = {
  1: (b) => ({ ...b, local: isObj(b.local) ? b.local : {} }), // v1 files had no local settings
}

// A damaged row does not spoil the file: it is mended or set aside (checkrows.ts), and damageOf() says what happened. `sync`: a copy from another device, taken as far as it goes.
const damage = new WeakMap<Backup, Change[]>()
export const damageOf = (b: Backup) => damageText(damage.get(b) ?? [])
export function validateBackup(raw: unknown, sync = false): Backup {
  if (isObj(raw) && damage.has(raw as unknown as Backup)) return raw as unknown as Backup // already looked at
  if (!isObj(raw) || raw.app !== 'learnos') throw new Error('This is not a LearnOS backup file.')
  let v = raw.schema
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new Error('This backup has no valid version.')
  if (v > SCHEMA) throw new Error('This backup was made by a newer version of LearnOS. Update the app first.')
  let b: Rec = raw
  for (; v < SCHEMA; v++) b = UPGRADES[v](b)
  if (!isObj(b.tables)) throw new Error('The backup has no data in it.')
  const tables: Record<string, Rec[]> = {}
  for (const t of TABLES) {
    const rows = b.tables[t] ?? []
    if (!Array.isArray(rows)) throw new Error(`The "${t}" part of the backup is damaged.`)
    tables[t] = t === 'evidence' ? rows.map((r) => { if (!isObj(r)) return r; const { id: _id, ...e } = r; return e }) : rows // evidence ids are auto-numbered by the database, so they are not carried over
  }
  const checked = checkRows(tables)
  if (!sync && tables.courses.length && !checked.tables.courses.length) throw new Error('None of the courses in this file can be read. Nothing was changed.')
  checked.tables.tombstones = pruneTombstones(checked.tables.tombstones as unknown as Tombstone[]) as unknown as Rec[]
  const local: Record<string, string> = {}
  if (b.local !== undefined) {
    if (!isObj(b.local)) throw new Error('The saved settings in the backup are damaged.')
    for (const [k, val] of Object.entries(b.local)) if (k.startsWith('learnos.') && k !== SECRET && typeof val === 'string') local[k] = val
  }
  const out: Backup = { app: 'learnos', schema: SCHEMA, exportedAt: typeof b.exportedAt === 'string' ? b.exportedAt : '', tables: checked.tables, local }
  damage.set(out, checked.changes)
  return out
}

export function parseBackup(text: string): Backup {
  if (text.length > MAX_BYTES) throw new Error('This file is too large to be a LearnOS backup (limit 50 MB).')
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('This file is not readable as a backup.') }
  return validateBackup(raw)
}

// Per-browser values that must never travel in a snapshot: a restored tablet would take the laptop's device id and never see newer copies.
const THIS_DEVICE = new Set(['learnos.device', 'learnos.diskSavedAt', 'learnos.dirty', 'learnos.debug', 'learnos.link'])

const LOCAL_ONLY_META = 'backup-folder-handle'
const localOnly = (r: Rec) => r.key === LOCAL_ONLY_META
export async function exportAll(): Promise<Backup> {
  const tables: Record<string, Rec[]> = {}
  for (const t of TABLES) tables[t] = (await db.table(t).toArray()) as Rec[]
  tables.meta = tables.meta.filter((r) => !localOnly(r)) // a folder handle belongs to this browser only
  const local: Record<string, string> = {}
  try {
    for (const k of Object.keys(localStorage)) {
      const val = localStorage.getItem(k)
      if (k.startsWith('learnos.') && k !== SECRET && !THIS_DEVICE.has(k) && val !== null) local[k] = val
    }
  } catch { /* no localStorage */ }
  return { app: 'learnos', schema: SCHEMA, exportedAt: new Date().toISOString(), tables, local }
}

// Replace mode only: the caller must have confirmed. One transaction, so a failure leaves data untouched.
// A restore by the learner (the default) re-stamps the rows with the current time: the disk copy and the other device may still hold tombstones for what the old
// backup brings back, and rows with their old stamps would be deleted again by the next merge. Sync (disk copy taken or merged) passes keepStamps.
// `mergeIf` is asked once no other write can come in between: true combines the file with what is here instead of replacing it. It hears whether the file had damaged rows.
// `keep`: what is here stays as "the copy from before". Returns what the learner should hear about damaged rows.
export async function importAll(json: unknown, opts: { keepStamps?: boolean; keep?: boolean; mergeIf?: (damaged: boolean) => boolean } = {}): Promise<string> {
  let b = validateBackup(json, opts.keepStamps)
  const hurt = (damage.get(b) ?? []).filter((c) => c.hurt), said = damageOf(b), keep = opts.keep ?? !opts.keepStamps
  const now = syncNow() // the corrected clock: restored rows must not be older than another device's tombstones
  const STAMPED = ['courses', 'packs', 'progress', 'meta', 'projects']
  try {
    await db.transaction('rw', [...TABLES, 'kept'].map((t) => db.table(t)), async () => {
      const here = opts.mergeIf || keep ? await exportAll() : undefined // read first: every earlier write is done, and later ones wait for this transaction
      if (keep && here && (here.tables.courses.length || here.tables.evidence.length)) await db.kept.put({ key: 'before', at: Date.now(), copy: here })
      await keepApart(hurt)
      if (here && opts.mergeIf?.(hurt.length > 0)) b = validateBackup(mergeBackups(...wholeFirst(here, b, hurt)), true)
      const own = ((await db.table('meta').toArray()) as Rec[]).filter(localOnly) // this browser's folder outlives the import; one from elsewhere is never taken
      stamping = false // only from here on: an edit still waiting for its turn before the import gets its stamp
      b.tables.meta = b.tables.meta.filter((r) => !localOnly(r))
      for (const t of TABLES) {
        await db.table(t).clear()
        await db.table(t).bulkAdd(!opts.keepStamps && STAMPED.includes(t) ? b.tables[t].map(({ at: _at, ...r }) => ({ ...r, updatedAt: now })) : b.tables[t]) // `at`, the times of single fields, is older than the restore
      }
      if (own.length) await db.table('meta').bulkAdd(own)
    })
  } finally { stamping = true }
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('learnos.') && k !== SECRET && !THIS_DEVICE.has(k)).forEach((k) => localStorage.removeItem(k))
    for (const [k, val] of Object.entries(b.local)) if (!THIS_DEVICE.has(k)) localStorage.setItem(k, val)
  } catch { /* ignore */ }
  mendedHere.clear()
  return said
}

// ---- Damaged rows (checkrows.ts) and the copy from before a restore ----
const APART_MAX = 2000
const keepApart = async (cs: Change[]) => { // inside a transaction that has db.kept
  if (!cs.length) return
  const had = (await db.kept.get('apart'))?.rows ?? [], seen = new Set(had.map((r) => JSON.stringify(r.row)))
  const add = cs.filter((c) => !seen.has(JSON.stringify(c.row))).map((c) => ({ t: c.t, row: c.row, at: Date.now() }))
  if (add.length) await db.kept.put({ key: 'apart', at: Date.now(), rows: [...had, ...add].slice(-APART_MAX) })
}
export const keptApart = async (): Promise<Apart[]> => (await db.kept.get('apart'))?.rows ?? []
export const forgetApart = () => db.kept.delete('apart')
// Before two copies are combined: a row that is whole on one side goes before one that had to be mended on the other, whichever is newer.
const mendedHere = new Set<string>()
const nameOf = (t: string, r: Rec) => `${t} ${rowKey(t, r)}`
function wholeFirst(here: Backup, b: Backup, hurt: Change[]): [Backup, Backup] {
  const names = (x: Backup, not: Set<string>) => new Set(TABLES.flatMap((t) => x.tables[t].map((r) => nameOf(t, r))).filter((k) => !not.has(k)))
  const mended = new Set(hurt.flatMap((c) => (c.now ? [nameOf(c.t, c.now)] : [])))
  const inHere = names(here, mendedHere), inFile = names(b, mended)
  const less = (x: Backup, drop: (k: string) => boolean): Backup => ({ ...x, tables: Object.fromEntries(TABLES.map((t) => [t, x.tables[t].filter((r) => !drop(nameOf(t, r)))])) })
  return [mendedHere.size ? less(here, (k) => mendedHere.has(k) && inFile.has(k)) : here, mended.size ? less(b, (k) => mended.has(k) && inHere.has(k)) : b]
}
// At the start, before anything is read: the rows already in this browser get the same look. Says what was damaged; '' when nothing was.
export async function repairHere(): Promise<string> {
  const read = async () => { const tables: Record<string, Rec[]> = {}; for (const t of TABLES) tables[t] = (await db.table(t).toArray()) as Rec[]; tables.meta = tables.meta.filter((r) => !localOnly(r)); return checkRows(tables).changes }
  if (!(await read()).length) return ''
  let changes: Change[] = []
  try {
    await db.transaction('rw', [...TABLES, 'kept'].map((t) => db.table(t)), async () => {
      changes = await read()
      stamping = false // mending is no edit
      await keepApart(changes.filter((c) => c.hurt))
      for (const { t, row, now } of changes) {
        const path = db.table(t).schema.primKey.keyPath, key = Array.isArray(path) ? path.map((p) => (row as Rec)[p]) : (row as Rec)[path as string]
        if (now) await db.table(t).put(now); else await db.table(t).delete(key as string)
      }
    })
  } finally { stamping = true }
  changes.forEach((c) => { if (c.hurt && c.now) mendedHere.add(nameOf(c.t, c.now)) })
  return damageText(changes)
}
// When the copy from before a restore was put away; 0: there is none.
export const beforeAt = async (): Promise<number> => (await db.kept.get('before').catch(() => undefined))?.at ?? 0
// What is here now becomes the copy from before in its turn, so this can be undone the same way.
export async function goBack(): Promise<void> { const k = await db.kept.get('before'); if (!k?.copy) throw new Error('There is no copy from before.'); await importAll(k.copy) }
const forgetKept = async (courseId: string) => { // inside a transaction that has db.kept
  const about = new RegExp(`[":]${courseId.replace(/[^\w-]/g, '\\$&')}[".:]`), stays = (r: unknown) => !about.test(JSON.stringify(r) ?? '')
  const before = await db.kept.get('before'), apart = await db.kept.get('apart')
  if (before?.copy) { const { 'learnos.recent': _r, 'learnos.resume': _s, ...local } = before.copy.local; await db.kept.put({ ...before, copy: { ...before.copy, local: Object.fromEntries(Object.entries(local).filter(([k]) => !k.startsWith(`learnos.course:${courseId}`))), tables: Object.fromEntries(Object.entries(before.copy.tables).map(([t, rows]) => [t, rows.filter(stays)])) } }) }
  if (apart?.rows) await db.kept.put({ ...apart, rows: apart.rows.filter((r) => stays(r.row)) })
}

export { courseIdOf }

export async function migrateOnce(): Promise<void> {
  if ((await db.meta.get('migrated-v1'))?.value) return
  try {
    const rawCourse = localStorage.getItem('learnos.course.v1')
    const rawEv = localStorage.getItem('learnos.evidence.v1')
    if (rawCourse) {
      const c = JSON.parse(rawCourse) as { query: string; outline: { title: string; intent: Course['intent']; concepts: Course['concepts'] } }
      const id = courseIdOf(c.outline.concepts[0].id)
      if (!(await db.courses.get(id))) {
        await db.courses.put({
          id,
          subject: c.outline.intent.subject || 'General',
          query: c.query,
          title: c.outline.title,
          intent: c.outline.intent,
          concepts: c.outline.concepts,
          addedFromClass: {},
          createdAt: Date.now(),
          lastActiveAt: Date.now(),
        })
      }
    }
    if (rawEv) {
      const evs = JSON.parse(rawEv) as Evidence[]
      await db.evidence.bulkAdd(evs.map((e) => ({ ...e, courseId: courseIdOf(e.conceptId) })))
    }
    await db.meta.put({ key: 'migrated-v1', value: true })
  } catch {
    /* try again next boot */
  }
}

// For a save that had to wait (saving.ts) since `at`: was the row saved again after that? A time in the future comes from a wrong clock and counts for nothing.
const laterSave = (stored: number, at: number) => stored > at && stored <= syncNow()
const goneSince = async (conceptId: string, at: number) => ((await db.tombstones.get(['course', courseIdOf(conceptId)]))?.deletedAt ?? 0) >= at // its course was deleted, perhaps in another tab

export const deletedCourses = async (): Promise<string[]> => { const [t, here] = await Promise.all([db.tombstones.toArray(), db.courses.toCollection().primaryKeys()]); return t.filter((x) => x.kind === 'course' && !here.includes(x.id)).map((x) => x.id) }
export const listCourses = () => db.courses.orderBy('lastActiveAt').reverse().filter((c) => !c.archived).toArray()
export type ArchivedCourse = Course & { archivedAt?: number }
export const listArchived = () => db.courses.filter((c) => !!c.archived).toArray().then((a) => a.sort((x, y) => ((y as ArchivedCourse).archivedAt ?? y.lastActiveAt) - ((x as ArchivedCourse).archivedAt ?? x.lastActiveAt)) as ArchivedCourse[])

// Pure: which row ids belong to a course. A row belongs if its courseId matches or its concept id is one of the course's (or starts with "<course>.").
export function ownedKeys<T>(rows: T[], courseId: string, conceptIds: string[], keyOf: (r: T) => unknown, conceptOf: (r: T) => string, courseOf: (r: T) => string | undefined): unknown[] {
  const own = new Set(conceptIds)
  return rows.filter((r) => courseOf(r) === courseId || own.has(conceptOf(r)) || courseIdOf(conceptOf(r)) === courseId).map(keyOf)
}
// Pure: localStorage keys and 'learnos.recent' JSON with this course removed.
export function scrubLocal(keys: string[], recentJson: string | null, courseId: string): { remove: string[]; recent: string | null } {
  const remove = keys.filter((k) => k.startsWith('learnos.course:') && (k === `learnos.course:${courseId}` || k.startsWith(`learnos.course:${courseId}:`)))
  let recent: string | null = null
  try {
    const r = JSON.parse(recentJson ?? '[]')
    if (Array.isArray(r)) recent = JSON.stringify(r.filter((e) => e?.courseId !== courseId))
  } catch { /* unreadable: leave it */ }
  return { remove, recent }
}

// Pure: this course's per-concept meta keys (teach:/tried:/steps:/cleared:/testout:/testout-tried:), judged by the concept id inside the key.
const CONCEPT_META = ['teach:', 'tried:', 'steps:', 'cleared:', 'testout:', 'testout-tried:', 'renewfail:', 'skipped:']
export function courseMetaKeys(keys: string[], courseId: string, conceptIds: string[]): string[] {
  const own = new Set(conceptIds)
  return keys.filter((k) => {
    const pre = CONCEPT_META.find((x) => k.startsWith(x))
    return !!pre && (own.has(k.slice(pre.length)) || courseIdOf(k.slice(pre.length)) === courseId)
  })
}

export async function deleteCourse(id: string): Promise<void> {
  await db.transaction('rw', [db.courses, db.evidence, db.packs, db.progress, db.projects, db.meta, db.tombstones, db.kept], async () => {
    await forgetKept(id)
    await db.tombstones.put({ kind: 'course', id, deletedAt: syncNow() })
    const c = await db.courses.get(id)
    const ids = c?.concepts.map((k) => k.id) ?? []
    const metaKeys = courseMetaKeys((await db.meta.toCollection().primaryKeys()) as string[], id, ids)
    await db.meta.bulkDelete(metaKeys)
    metaKeys.filter((k) => /^(cleared|testout|skipped):/.test(k)).forEach((k) => forgetCleared(k.slice(k.indexOf(':') + 1))) // erased data forgets what it cleared
    const ev = ownedKeys(await db.evidence.toArray(), id, ids, (r) => r.id, (r) => r.conceptId, (r) => r.courseId)
    await db.evidence.bulkDelete(ev as number[])
    await db.packs.bulkDelete(ownedKeys(await db.packs.toArray(), id, ids, (r) => r.conceptId, (r) => r.conceptId, (r) => r.courseId) as string[])
    await db.progress.bulkDelete(ownedKeys(await db.progress.toArray(), id, ids, (r) => r.conceptId, (r) => r.conceptId, (r) => r.courseId) as string[])
    await db.projects.where('courseId').equals(id).delete()
    await db.meta.bulkDelete([`ideas:${id}`, `exam:${id}`])
    const cur = (await db.meta.get('cursor'))?.value as { courseId?: string } | undefined
    if (cur?.courseId === id) await db.meta.delete('cursor')
    await db.courses.delete(id)
  })
  dropUnsaved((k) => courseIdOf(k.slice(k.indexOf(':') + 1)) === id)
  try {
    const { remove, recent } = scrubLocal(Object.keys(localStorage), localStorage.getItem('learnos.recent'), id)
    remove.forEach((k) => localStorage.removeItem(k))
    sessionStorage.removeItem(`learnos.exam:${id}`) // a practice exam being taken
    if (recent !== null) localStorage.setItem('learnos.recent', recent)
  } catch { /* no localStorage */ }
}
// `base` is the course `c` was made from: only the difference is written, so what another tab added meanwhile stays. Returns the course as it is stored now,
// or nothing when it was deleted meanwhile. updatedAt is stamped by the courses hook.
// `when`: the time each field was changed; a later change of the same field stays.
export const putCourse = (c: Course, base?: Course, when?: Record<string, number>): Promise<Course | undefined> => db.transaction('rw', db.courses, db.tombstones, async () => {
  const old = await db.courses.get(c.id)
  if (!old && base && (await db.tombstones.get(['course', c.id]))) return undefined
  const next: Course = old ? (base ? (when ? applyLate(old, base, c, when, syncNow()) : applyEdit(old, base, c)) : { ...c, updatedAt: old.updatedAt, at: old.at }) : { ...c }
  await db.courses.put(next)
  return next
})
// Never rejects: a refused edit is shown and tried again. An edit made meanwhile goes along, so it is counted from the last course that was stored.
export const saveCourse = (next: Course, from: Course, saved: (c: Course) => void) => {
  const key = `course:${next.id}`, waiting = unsaved<{ base: Course; when: Record<string, number> }>(key), base = waiting?.base ?? from
  const when = { ...waiting?.when, ...changedNow(from, next, syncNow()) }
  return keepTrying(key, { base, when }, async () => { const c = await putCourse(next, base, when); if (c) saved(c) })
}

export async function loadAllEvidence(): Promise<Evidence[]> {
  return db.evidence.toArray()
}
// Only the first answer to an item is ever evidence: a second tab (or a replay) answering the same item writes nothing. Formula cards (f: ids) are
// asked again on purpose, so each review of one is kept. So is a question that comes back in a review a day later (all others on that step were answered):
// it still counts once towards passing and mastery, but without it the topic would be offered again after every reload.
const NEXT_DAY = 20 * 3600_000
export async function addEvidence(e: Evidence): Promise<number | undefined> {
  const rec = { ...e, courseId: courseIdOf(e.conceptId) } // a formula card f:course.n:rung belongs to its course
  const isFormula = e.conceptId.startsWith('f:')
  const id = await db.transaction('rw', db.evidence, async () => {
    if (!isFormula && (await db.evidence.where('conceptId').equals(e.conceptId).filter((x) => x.itemId === e.itemId && (e.source === 'testout' || e.at - x.at < NEXT_DAY)).count()) > 0) return undefined
    return db.evidence.add(rec)
  })
  if (id !== undefined && !isFormula && !hasClearedFlag(e.conceptId)) {
    // Cleared is remembered the first time it is true, so later misses never lock again what it opened.
    const mine = counting(await db.evidence.where('conceptId').equals(e.conceptId).toArray())
    if (conceptCleared(mine, e.conceptId)) await markCleared(e.conceptId)
  }
  return id
}
// "I think this is marked wrong", and its undo. Checked against what is stored, so a second tab cannot go over the limit. Rejects with a sentence for the learner.
export const setAside = (e: Evidence, on: boolean, note: { q?: string; why?: string } = {}): Promise<Evidence> => db.transaction('rw', db.evidence, async () => {
  const all = await db.evidence.toArray(), row = all.find((x) => sameAnswer(x, e))
  if (!row) throw new Error('This answer is not saved on this device, so it cannot be set aside.')
  if (on && !isAside(row)) {
    const no = row.correct ? 'Only a missed answer can be set aside.' : notAside(all, row)
    if (no) throw new Error(no)
  }
  const old = typeof row.aside === 'object' ? row.aside : undefined
  const next: EvRec = { ...row, aside: { ...old, ...(note.q ? { q: note.q.slice(0, 400) } : {}), ...(note.why ? { why: note.why.slice(0, WHY_MAX) } : {}), on, n: (Number(old?.n) || 0) + 1, at: on && isAside(row) ? old!.at : Date.now() } }
  await db.evidence.put(next)
  return next
})
// Full storage: shown, and tried again. By then another tab may have stored more: explanations and steps asked for are put together, the rest are marks that are only ever set.
const putMeta = (key: string, value: unknown, at = syncNow(), lesson?: number) => keepTrying(key, value, () => db.transaction('rw', [db.meta, db.packs, db.tombstones], async () => {
  const old = await db.meta.get(key), id = key.slice(key.indexOf(':') + 1)
  if (!old && (await goneSince(id, at))) return
  const late = !!old && laterSave(old.updatedAt ?? 0, at)
  if (key.startsWith('tried:') && lesson && ((await db.packs.get(id))?.pack.meta?.at ?? lesson) !== lesson) return // another tab wrote this lesson anew: these steps belong to the one before
  if (key.startsWith('tried:') && old) {
    value = [...new Set([...(Array.isArray(old.value) ? old.value : []), ...(value as number[])])].sort((a, b) => a - b)
  } else if (key.startsWith('teach:') && old) value = late ? mergeTeach(old.value, value) : mergeTeach(value, old.value)
  await db.meta.put({ key, value, updatedAt: late ? old!.updatedAt : at })
}))
export const markSkipped = (conceptId: string, at = Date.now()) => { rememberSkipped(conceptId, at); return putMeta(`skipped:${conceptId}`, at) }
export const markCleared = (conceptId: string) => { rememberCleared(conceptId); return putMeta(`cleared:${conceptId}`, true) }
// A test-out is marked tried BEFORE the first question shows, so leaving or reloading mid-check cannot be used to see questions for free.
// (The old marker lived in localStorage; it is still honoured.)
export const markTestOutTried = (conceptId: string) => db.meta.put({ key: `testout-tried:${conceptId}`, value: true })
// The questions were retired before the check could be taken: it does not count as tried.
export const undoTestOutTried = (conceptId: string) => { try { localStorage.removeItem(`learnos.testout.${conceptId}`) } catch { /* no localStorage */ } return db.meta.delete(`testout-tried:${conceptId}`) }
export async function testOutTried(conceptId: string): Promise<boolean> {
  try { if (localStorage.getItem(`learnos.testout.${conceptId}`) === '1') return true } catch { /* no localStorage */ }
  return !!(await db.meta.get(`testout-tried:${conceptId}`).catch(() => undefined))?.value
}

const note = (p: ConceptPack) => rememberRungs(p.id, p.rungs.map((r) => r.rung)) // which steps this concept really has
export async function getPack(conceptId: string): Promise<ConceptPack | null> {
  const p = unsaved<ConceptPack>(`pack:${conceptId}`) ?? (await db.packs.get(conceptId))?.pack ?? null
  if (p) note(p)
  return p
}
export const listPacks = async () => (await db.packs.toArray()).map((r) => r.pack)
// Which steps were ever asked for, which topics were tested out or cleared: kept in db.meta, mirrored into the engine (see complete.ts).
// The app waits for this before it draws locks (see App boot), so a lock never flashes from a half-loaded engine.
export const loadEngineState = async (): Promise<void> => {
  if (typeof indexedDB === 'undefined') return
  try {
    const [packs, meta, courses, evidence] = await Promise.all([db.packs.toArray(), db.meta.toArray(), db.courses.toArray(), db.evidence.toArray()])
    packs.forEach((r) => note(r.pack)) // after a reload, earlier topics still know their steps
    meta.forEach((r) => {
      if (r.key.startsWith('tried:')) rememberTried(r.key.slice(6), r.value as number[])
      else if (r.key.startsWith('steps:')) rememberCounted(r.key.slice(6))
      else if (r.key.startsWith('testout:')) rememberTestedOut(r.key.slice(8))
      else if (r.key.startsWith('skipped:')) rememberSkipped(r.key.slice(8), Number(r.value) || 0)
      else if (r.key.startsWith('cleared:')) rememberCleared(r.key.slice(8))
    })
    settleFinished(courses, counting(evidence))
  } catch { /* the lessons still open; locks fall back to the live evidence */ }
}
let engineLoaded: Promise<void> | undefined // read when the app starts, not when this file is loaded: before the age question nothing is stored, not even an empty database
export const engineReady = () => (engineLoaded ??= loadEngineState())
const waitsFor = new Map<string, number | undefined>() // the lesson that the waiting list of steps belongs to
export const markTried = (conceptId: string, rungs: number[], lesson?: number) => { // `lesson`: when the lesson was written that these steps belong to
  const key = `tried:${conceptId}`, waiting = waitsFor.get(conceptId) === lesson ? unsaved<number[]>(key) ?? [] : []
  waitsFor.set(conceptId, lesson)
  rememberTried(conceptId, rungs)
  return putMeta(key, [...new Set([...waiting, ...rungs])].sort((a, b) => a - b), syncNow(), lesson) // only the new ones: the lesson may have been rewritten in another tab
}
// From now on this topic's steps still to come count (see complete.ts).
export const countSteps = async (conceptId: string) => { if (isCounted(conceptId)) return; rememberCounted(conceptId); await putMeta(`steps:${conceptId}`, true) }
export const getTeach = async (conceptId: string): Promise<Teach> => parseTeach(unsaved(`teach:${conceptId}`) ?? (await db.meta.get(`teach:${conceptId}`).catch(() => undefined))?.value)
export const putTeach = (conceptId: string, t: Teach) => putMeta(`teach:${conceptId}`, t)
export const markTestedOut = (conceptId: string) => { rememberTestedOut(conceptId); return Promise.all([putMeta(`testout:${conceptId}`, true), putMeta(`cleared:${conceptId}`, true)]) }
// What another tab added to the same lesson stays; a lesson rewritten later than this one stays too (see packs.ts). `asked`: this is a rewrite, and only these steps count as asked for.
export const putPack = (pack: ConceptPack, at = syncNow(), asked?: number[]) => {
  note(pack)
  return db.transaction('rw', [db.packs, db.meta, db.tombstones], async () => {
    const row: PackRow = { conceptId: pack.id, courseId: courseIdOf(pack.id), pack, fetchedAt: at }, old = await db.packs.get(pack.id)
    if (!old && (await goneSince(pack.id, at))) return
    const next = old ? mergePack(row, old, Math.max(syncNow(), Date.now())) : row
    if (next.pack !== pack) note(next.pack)
    if (next === old) return
    await db.packs.put(next)
    if (asked || (old && !sameLesson(row, old))) await db.meta.put({ key: `tried:${pack.id}`, value: asked ?? pack.rungs.map((r) => r.rung) }) // the steps asked for go with the lesson
  })
}
// Never rejects: a lesson the browser refuses is shown and tried again, and getPack gives this one meanwhile.
export const savePack = (pack: ConceptPack, at = syncNow()) => keepTrying(`pack:${pack.id}`, pack, () => putPack(pack, at))
// A rewritten lesson takes the place of the old one in one step, so there is a whole lesson at every moment. Only the steps just written count as asked for.
export const replacePack = (pack: ConceptPack, rungs: number[], at = syncNow()): Promise<boolean> => {
  forgetTried(pack.id)
  rememberTried(pack.id, rungs)
  return keepTrying(`pack:${pack.id}`, pack, () => putPack(pack, at, triedOf(pack.id)))
}

export async function getProgress(conceptId: string): Promise<CardState | null> {
  return unsaved<CardState>(`progress:${conceptId}`) ?? (await db.progress.get(conceptId))?.state ?? null
}
export const putProgress = (conceptId: string, state: CardState, at = syncNow()): Promise<ProgressRec> => {
  const rec = { conceptId, courseId: courseIdOf(conceptId), state, updatedAt: at }
  return db.transaction('rw', [db.progress, db.tombstones], async () => {
    const old = await db.progress.get(conceptId)
    if (!old && (await goneSince(conceptId, at))) return rec
    if (old && laterSave(old.updatedAt, at)) { rec.state = foldLate(state, old.state); rec.updatedAt = old.updatedAt } // refused at first, and the learner went on in another tab: that place stays
    else if (old) rec.state = foldNotes(state, old.state) // another tab may have written a note this one has not seen
    await db.progress.put(rec)
    return rec
  })
}
// Never rejects: a refused save is shown and tried again with the time it was written at, and getProgress gives this state meanwhile.
export const saveProgress = (conceptId: string, state: CardState, saved: (rec: ProgressRec) => void) => {
  const at = syncNow()
  return keepTrying(`progress:${conceptId}`, state, () => putProgress(conceptId, state, at).then(saved))
}

// Where the learner is, kept in the database (not only localStorage) so it travels in the saved copy to the other device. updatedAt is stamped by the meta hook.
export interface Resume { courseId?: string; conceptId?: string; field?: string; view?: 'home' | 'you' | 'book' | 'mixed'; tab?: string; settings?: boolean; at: number }
export async function getResume(): Promise<Resume | undefined> {
  const v = (await db.meta.get('resume').catch(() => undefined))?.value as Resume | undefined
  return v && typeof v === 'object' && typeof v.at === 'number' ? v : undefined
}
// `at` is when the learner got there, not when the write got its turn: a slow write for the page just left must never look newer than the page they are on.
export async function putResume({ at = Date.now(), ...e }: Omit<Resume, 'at'> & { at?: number }): Promise<MetaRec> {
  const old = await db.meta.get('resume').catch(() => undefined)
  const o = old?.value as Resume | undefined
  if (old && o && o.courseId === e.courseId && o.conceptId === e.conceptId && o.field === e.field && o.view === e.view && o.tab === e.tab && !!o.settings === !!e.settings) return old // the same place: no write, so nothing to sync
  if (old && o && o.at > at && o.at <= Date.now()) return old // a later place is already saved (a time in the future is a wrong clock, and is replaced)
  const rec: MetaRec = { key: 'resume', value: { ...e, at }, updatedAt: syncNow() }
  await db.meta.put(rec)
  return rec
}

export async function getCursor(): Promise<{ courseId: string; conceptId: string } | null> {
  return ((await db.meta.get('cursor'))?.value as { courseId: string; conceptId: string }) ?? null
}
// The learner opened a lesson. The app also does this by itself after every reload, so the lesson they are in is not written again for ten minutes:
// otherwise two devices with a lesson open would each take the other's copy, reload, and save a new one, without end.
export const openedLesson = (courseId: string, conceptId: string): Promise<void> => db.transaction('rw', db.meta, db.courses, async () => {
  const cur = await getCursor(), c = await db.courses.get(courseId), at = Date.now()
  if (cur?.conceptId === conceptId && c?.lastConceptId === conceptId && at - c.lastActiveAt < 600_000) return
  await db.meta.put({ key: 'cursor', value: { courseId, conceptId } })
  await db.courses.update(courseId, { lastActiveAt: at, lastConceptId: conceptId })
})

export async function askPersist() {
  try {
    await navigator.storage?.persist?.()
  } catch {
    /* not available */
  }
}

export async function getCourseProgress(courseId: string): Promise<Record<string, CardState>> {
  const rows = await db.progress.where('courseId').equals(courseId).toArray()
  return Object.fromEntries(rows.map((r) => [r.conceptId, r.state]))
}

export const listProjects = (courseId: string) => db.projects.where('courseId').equals(courseId).reverse().sortBy('updatedAt')
// What another tab changed in this project meanwhile stays (see projects.ts).
export const putProject = (p: Project): Promise<string> => db.transaction('rw', db.projects, async () => {
  const old = await db.projects.get(p.id)
  return db.projects.put(old ? (mergeProject(p, old, laterSave(old.updatedAt, p.updatedAt) ? old : p) as Project) : { ...p, updatedAt: syncNow() })
})
export const deleteProject = (id: string) => db.transaction('rw', [db.projects, db.tombstones], async () => {
  await db.tombstones.put({ kind: 'project', id, deletedAt: syncNow() })
  await db.projects.delete(id)
})
export async function getIdeas(courseId: string): Promise<Idea[]> {
  return ((await db.meta.get(`ideas:${courseId}`))?.value as Idea[]) ?? []
}
export const setIdeas = (courseId: string, ideas: Idea[]) => db.meta.put({ key: `ideas:${courseId}`, value: ideas })

// Practice exam results and "Working toward" live in db.meta, so they are saved to the computer and combined with other devices like all other progress.
// Earlier versions kept them in localStorage: moveOldLocal moves them at startup, and a read moves what a restored older backup brought.
const takeOld = (key: string): string | null => { try { return localStorage.getItem(key) } catch { return null } }
const dropOld = (key: string) => { try { localStorage.removeItem(key) } catch { /* no localStorage */ } }
const changeExam = (courseId: string, change: (log: ExamLog) => ExamLog, stamp?: (marks: Mark[]) => number): Promise<Mark[]> => db.transaction('rw', db.meta, async () => {
  const next = parseExam(change(parseExam((await db.meta.get(`exam:${courseId}`))?.value)))
  await db.meta.put({ key: `exam:${courseId}`, value: next, ...(stamp ? { updatedAt: stamp(next.marks) } : {}) })
  return next.marks
})
export async function getExam(courseId: string): Promise<Mark[]> {
  const old = `learnos.course:${courseId}:exam`, raw = takeOld(old)
  if (raw !== null) {
    let marks: unknown = []
    try { marks = JSON.parse(raw) } catch { /* unreadable: nothing to move */ }
    await changeExam(courseId, (log) => mergeExam(log, { marks }), (all) => all.at(-1)?.at ?? 1) // stamped with when it was taken, so moving it does not look like new work on a course deleted elsewhere
    dropOld(old)
  }
  return parseExam((await db.meta.get(`exam:${courseId}`))?.value).marks
}
export const addExam = (courseId: string, marks: Mark[]) => changeExam(courseId, (log) => mergeExam(log, { marks }))
export const clearExam = (courseId: string) => changeExam(courseId, (log) => ({ marks: [], clearedAt: Math.max(log.clearedAt ?? 0, ...log.marks.map((m) => m.at)) }))

const OLD_AIM = 'learnos.aim'
export async function getAim(): Promise<string> {
  const row = await db.meta.get('aim'), old = takeOld(OLD_AIM)
  if (old !== null) {
    if (!row && old) await db.meta.put({ key: 'aim', value: old, updatedAt: 1 }) // its age is unknown: a text typed since on another device wins
    dropOld(OLD_AIM)
  }
  return typeof row?.value === 'string' ? row.value : row ? '' : old ?? ''
}
export const setAim = (value: string) => db.meta.put({ key: 'aim', value })
// Run before the first sync, which may replace everything in localStorage. True when something was moved, so it still has to be saved.
export async function moveOldLocal(): Promise<boolean> {
  let keys: string[] = []
  try { keys = Object.keys(localStorage) } catch { /* no localStorage */ }
  const courses = keys.map((k) => /^learnos\.course:([^:]+):exam$/.exec(k)?.[1]).filter((id): id is string => !!id)
  for (const id of courses) await getExam(id)
  if (keys.includes(OLD_AIM)) await getAim()
  return courses.length > 0 || keys.includes(OLD_AIM)
}
