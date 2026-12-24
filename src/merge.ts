// Pure: combine this device's copy of the learner's data with the copy saved on the computer, when both changed since they last agreed.
// Rows are matched by key and the newer one wins (updatedAt, else the row's own time field); evidence is append-only, so it is the union
// (only whether an answer is set aside can change, and there the last change wins).
// A row that exists on one side only is kept (so a lesson written on the tablet and a lesson written on the laptop both survive).
// A deleted course leaves a tombstone {kind:'course', id, deletedAt}: it removes every row of that course on both sides, unless any row of it changed after deletedAt
// (the course was made again or used under the same id): then all its rows stay and the tombstone goes. Tombstones merge by union, keeping the latest deletedAt.
// (No import from db.ts: the server uses this file, and db.ts is browser-only code.)
import { syncNow } from './clock.ts'
import { mergeAside } from './engine/aside.ts'
import { mergeExam } from './engine/examEvidence.ts'
import { mergeStates } from './notes.ts'
import { mergeCourse, stampOf } from './courses.ts'
import { mergePack, sameLesson } from './packs.ts'
import { mergeProject } from './projects.ts'
import { mergeTeach } from './engine/teachlog.ts'
type Rec = Record<string, any>
type Backup = { tables: Record<string, Rec[]>; local: Record<string, string> }
const REPORTS = 'learnos.reports'
const KEY: Record<string, string> = { courses: 'id', packs: 'conceptId', progress: 'conceptId', meta: 'key', projects: 'id' }
export { stampOf }
export const SKEW_MS = 5 * 60_000 // a stamp later than now + this is a wrong clock: it counts as now + this
const cap = (t: number, now: number) => Math.min(t, now + SKEW_MS)
const UNION_FLAGS = ['cleared:', 'testout:', 'testout-tried:', 'steps:'] // once true, always true

const newer = (a: Rec, b: Rec, now = syncNow()) => (cap(stampOf(b), now) > cap(stampOf(a), now) ? b : a) // a tie keeps `a`, this device's row

function mergeMeta(a: Rec, b: Rec, now: number): Rec {
  const k = String(a.key)
  if (UNION_FLAGS.some((p) => k.startsWith(p))) return a.value && b.value ? newer(a, b, now) : a.value ? a : b
  if (k.startsWith('tried:') && Array.isArray(a.value) && Array.isArray(b.value)) return { ...newer(a, b, now), value: [...new Set([...a.value, ...b.value])].sort() }
  if (k.startsWith('teach:')) { const w = newer(a, b, now); return { ...w, value: mergeTeach(w.value, (w === a ? b : a).value) } }
  if (k.startsWith('exam:')) return { ...newer(a, b, now), value: mergeExam(a.value, b.value) } // results from both devices count
  return newer(a, b, now)
}

// One lesson saved on both devices: the newer row wins, but notes, handwriting and drafts are combined (see notes.ts). The server uses it too, for the small update of a closing page.
export function mergeProgress(a: Rec, b: Rec, now = syncNow()): Rec {
  const win = newer(a, b, now)
  return { ...win, state: mergeStates(win.state, (win === a ? b : a).state) }
}

export type Tombstone = { kind: 'course' | 'project'; id: string; deletedAt: number }
export const TOMBSTONES_MAX = 5000
export const TOMBSTONE_TTL_MS = 365 * 24 * 3600_000
export const isTombstone = (t: unknown): t is Tombstone => !!t && typeof t === 'object' && ((t as Rec).kind === 'course' || (t as Rec).kind === 'project') && typeof (t as Rec).id === 'string' && (t as Rec).id !== '' && (t as Rec).id.length < 200 && typeof (t as Rec).deletedAt === 'number' && Number.isFinite((t as Rec).deletedAt) && (t as Rec).deletedAt > 0
// Newest first, older than a year dropped, at most TOMBSTONES_MAX kept, one per course.
export function pruneTombstones(list: Tombstone[], now = syncNow()): Tombstone[] {
  const by = new Map<string, Tombstone>()
  for (const t of list) { const k = `${t.kind}\u0001${t.id}`; const h = by.get(k); if (!h || t.deletedAt > h.deletedAt) by.set(k, { kind: t.kind, id: t.id, deletedAt: cap(t.deletedAt, now) }) }
  return [...by.values()].filter((t) => t.deletedAt >= now - TOMBSTONE_TTL_MS).sort((a, b) => b.deletedAt - a.deletedAt).slice(0, TOMBSTONES_MAX)
}

const courseOfId = (conceptId: string) => String(conceptId).replace(/^f:/, '').split('.')[0]
const META_PRE = ['teach:', 'tried:', 'steps:', 'cleared:', 'testout:', 'testout-tried:', 'renewfail:', 'skipped:', 'ideas:', 'exam:']
function courseOfRow(table: string, r: Rec): string | undefined {
  if (table === 'courses') return r.id
  if (table === 'meta') { const k = String(r.key); const p = META_PRE.find((x) => k.startsWith(x)); return p ? (p === 'ideas:' || p === 'exam:' ? k.slice(p.length) : courseOfId(k.slice(p.length))) : undefined }
  if (table === 'projects') return r.courseId
  return typeof r.courseId === 'string' && r.courseId ? r.courseId : typeof r.conceptId === 'string' ? courseOfId(r.conceptId) : undefined
}
// Written by the app itself while a lesson is only open: no sign that the learner went on with a deleted course.
const byItself = (table: string, r: Rec) => table === 'packs' || (table === 'meta' && ['tried:', 'steps:', 'renewfail:', 'skipped:', 'teach:'].some((p) => String(r.key).startsWith(p)))
const lastChange = (table: string, r: Rec) => (table === 'evidence' ? Math.max(Number(r.at) || 0, Number(r.aside?.at) || 0) : stampOf(r))

export function mergeRows(table: string, mine: Rec[], disk: Rec[], now = syncNow()): Rec[] {
  if (table === 'evidence') {
    const id = (e: Rec) => `${e.conceptId}\u0001${e.itemId}\u0001${e.at}`
    const by = new Map<string, Rec>()
    for (const e of [...mine, ...disk]) { const i = id(e), have = by.get(i); by.set(i, have ? mergeAside(have, e) : e) }
    return [...by.values()]
  }
  const key = KEY[table]
  if (!key) return [...mine]
  const out = new Map<unknown, Rec>(mine.map((r) => [r[key], r]))
  for (const r of disk) {
    const have = out.get(r[key])
    out.set(r[key], !have ? r : table === 'meta' ? mergeMeta(have, r, now) : table === 'progress' ? mergeProgress(have, r, now) : table === 'packs' ? mergePack(have, r, now, SKEW_MS) : table === 'courses' ? mergeCourse(have, r, newer(have, r, now), (t) => cap(t, now)) : table === 'projects' ? mergeProject(have, r, newer(have, r, now), (t) => cap(t, now)) : newer(have, r, now))
  }
  return [...out.values()]
}

// Removes, in place, every row of a deleted course (or a deleted project) -- unless ANY row of it changed after deletedAt: then the course was made again or
// used on another device after the delete, so all its rows stay (a course must never come back without its lessons and progress) and the tombstone is dropped.
export function applyTombstones(tables: Record<string, Rec[]>, now = syncNow()): void {
  const dead = new Map<string, number>()
  for (const t of (tables.tombstones ?? []) as Tombstone[]) dead.set(`${t.kind}\u0001${t.id}`, cap(t.deletedAt, now))
  if (!dead.size) return
  const keysOf = (t: string, r: Rec): string[] => {
    const c = courseOfRow(t, r)
    const ks = c === undefined ? [] : [`course\u0001${c}`]
    if (t === 'projects') ks.push(`project\u0001${r.id}`)
    return ks.filter((k) => dead.has(k))
  }
  const revived = new Set<string>()
  for (const t of Object.keys(tables)) {
    if (t === 'tombstones') continue
    for (const r of tables[t]) if (!byItself(t, r)) for (const k of keysOf(t, r)) if (cap(lastChange(t, r), now) > dead.get(k)!) revived.add(k)
  }
  for (const t of Object.keys(tables)) {
    if (t === 'tombstones') continue
    tables[t] = tables[t].filter((r) => keysOf(t, r).every((k) => revived.has(k)))
  }
  if (revived.size) tables.tombstones = (tables.tombstones ?? []).filter((t) => !revived.has(`${t.kind}\u0001${t.id}`))
}

// A lesson that was rewritten on one device, or is there on one device only: the steps asked for belong to that lesson, not to what the other device knew of an older one.
function keepAsked(out: Record<string, Rec[]>, mine: Record<string, Rec[]>, disk: Record<string, Rec[]>) {
  const rows = (t: Record<string, Rec[]>) => new Map((t.packs ?? []).map((r) => [r.conceptId, r])), a = rows(mine), b = rows(disk), swap = new Map<string, Rec | undefined>()
  for (const r of out.packs ?? []) {
    const x = a.get(r.conceptId), y = b.get(r.conceptId), key = `tried:${r.conceptId}`
    if (!x || !y || !sameLesson(x, y)) swap.set(key, ((r === x ? mine : disk).meta ?? []).find((m) => m.key === key))
  }
  if (swap.size) out.meta = [...(out.meta ?? []).filter((m) => !swap.has(m.key)), ...[...swap.values()].filter((m) => !!m)] as Rec[]
}

export function mergeBackups<B extends Backup>(mine: B, disk: B, now = syncNow()): B {
  const tables: Record<string, Rec[]> = {}
  for (const t of new Set([...Object.keys(mine.tables), ...Object.keys(disk.tables)])) tables[t] = mergeRows(t, (mine.tables[t] ?? []) as Rec[], (disk.tables[t] ?? []) as Rec[], now)
  keepAsked(tables, mine.tables, disk.tables)
  tables.tombstones = pruneTombstones([...(mine.tables.tombstones ?? []), ...(disk.tables.tombstones ?? [])].filter(isTombstone) as Tombstone[], now)
  applyTombstones(tables, now)
  const gone = new Set((tables.tombstones as unknown as Tombstone[]).filter((t) => t.kind === 'course').map((t) => t.id))
  const local: Record<string, string> = { ...disk.local, ...mine.local }
  const reports = [mine, disk].flatMap((b) => { try { const l = JSON.parse(b.local[REPORTS] ?? '[]'); return Array.isArray(l) ? (l as Rec[]).filter((r) => r?.id) : [] } catch { return [] } }) // typed by the learner: those of both devices stay
  if (reports.length) local[REPORTS] = JSON.stringify([...new Map(reports.map((r) => [r.id, r])).values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(-200))
  if (gone.size) { // settings of a deleted course (its own keys, its recent-list entries) stay deleted
    for (const k of Object.keys(local)) { const m = /^learnos\.course:([^:]+)(:|$)/.exec(k); if (m && gone.has(m[1])) delete local[k] }
    try { const r = JSON.parse(local['learnos.recent'] ?? 'null'); if (Array.isArray(r)) local['learnos.recent'] = JSON.stringify(r.filter((e) => !gone.has(e?.courseId))) } catch { /* not a list: leave it */ }
  }
  return { ...mine, exportedAt: new Date().toISOString(), tables, local }
}
