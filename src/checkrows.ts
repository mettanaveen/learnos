// Looks at every saved row on its way in (a restored file, a copy from another device) and at the start of the app, so that a damaged row can never stop the app.
// A row in order is passed on untouched, the very same object. An empty or wrong field gets an empty value where that is honest. What cannot be used is set aside.
// Nothing is thrown away: the row as it was goes along in `changes`, and db.ts keeps it. Fields this version does not know are left alone. Pure.
import { courseIdOf } from './engine/courseid.ts'
import { DEPTHS } from './engine/levels.ts'

type Rec = Record<string, unknown>
const BAD = Symbol('bad')
type Check = (v: unknown) => unknown // the same value, a mended one, or BAD
let hurt = false // a value that is there was wrong; one that is only missing is no damage (older versions did not write every field)

const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const s: Check = (v) => (typeof v === 'string' ? v : typeof v === 'number' ? ((hurt = true), String(v)) : BAD)
const id: Check = (v) => (typeof v === 'string' && v !== '' ? v : BAD)
const n: Check = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : BAD)
const count: Check = (v) => (Number.isInteger(v) && (v as number) >= 0 ? v : BAD)
const time: Check = (v) => (typeof v === 'number' && Math.abs(v) <= 8.64e15 ? v : BAD) // what a date can hold
const b: Check = (v) => (typeof v === 'boolean' ? v : BAD)
const one = (...all: unknown[]): Check => (v) => (all.includes(v) ? v : BAD)
const nul = (c: Check): Check => (v) => (v === null ? v : c(v))
const or = (c: Check, other: unknown | (() => unknown)): Check => (v) => { const x = v === undefined ? BAD : c(v); if (x !== BAD) return x; if (v !== undefined) hurt = true; return typeof other === 'function' ? other() : other }
const opt = (c: Check): Check => (v) => { if (v === undefined || v === null) return v; const x = c(v); if (x === BAD) hurt = true; return x === BAD ? undefined : x }
const list = (c: Check, whole = false): Check => (v) => { // whole: the places in the list matter, so one bad entry spoils it
  if (!Array.isArray(v)) return BAD
  const out = Array.from(v, c) // also a place that is empty
  if (out.every((x, i) => x === v[i])) return v
  if (out.includes(BAD)) { if (whole) return BAD; hurt = true }
  return out.filter((x) => x !== BAD)
}
const map = (c: Check): Check => (v) => {
  if (!isObj(v)) return BAD
  const out = Object.entries(v).map(([k, x]) => [k, c(x)] as const)
  if (out.every(([k, x]) => x === v[k])) return v
  if (out.some(([, x]) => x === BAD)) hurt = true
  return Object.fromEntries(out.filter(([, x]) => x !== BAD))
}
const obj = (fields: Record<string, Check>): Check => (v) => {
  if (!isObj(v)) return BAD
  let out = v
  for (const [k, c] of Object.entries(fields)) {
    const x = c(v[k])
    if (x === BAD) return BAD
    if (x === v[k]) continue
    if (out === v) out = { ...v }
    if (x === undefined) delete out[k]; else out[k] = x
  }
  return out
}
const text = or(s, ''), texts = or(list(s), () => []), none = () => []
const lists = (c: Check) => or(list(c), none)

const topic = obj({ id, title: or(s, 'Untitled topic'), oneLine: text, prereqs: texts, term: opt(s), linked: opt(s), stage: opt(s), was: opt(s), outcomes: opt(list(s)), links: opt(list(obj({ to: s, kind: s }))), motive: opt(obj({ from: s, limit: s })) })
const intent = or(obj({ level: text, stage: opt(s), subject: text, topic: text, goal: text, region: or(s, 'general'), field: opt(s), place: opt(s) }), () => ({ level: '', subject: '', topic: '', goal: '', region: 'general' }))
const ask = obj({ id, ask: s, why: text, options: opt(list(s)), step: text })
const source = obj({ id: s, title: text, kind: text, provider: text, url: text, authors: texts, licence: or(obj({ code: text }), () => ({ code: 'unknown' })), extract: opt(s), section: opt(s), publisher: opt(s) })
const day: Check = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) ? v : BAD)
const depth = opt(one(...DEPTHS.map((d) => d.id)))
const course = obj({
  id, concepts: list(topic), title: or(s, 'Untitled course'), subject: or(s, 'General'), field: opt(s), query: text, intent, addedFromClass: or(map(s), () => ({})), createdAt: or(time, 0), lastActiveAt: or(time, 0),
  lastConceptId: opt(s), updatedAt: opt(time), at: opt(map(time)), archived: opt(b), archivedAt: opt(time), rebuiltAt: opt(time), examDate: opt(day), depth, plannedDepth: depth,
  stages: opt(list(obj({ id: s, title: text, conceptIds: texts }))), basis: opt(list(obj({ title: text, url: s }))), sources: opt(list(source)), pendingAsks: opt(list(ask)),
  clarifications: opt(list(obj({ askId: s, step: text, ask: text, answer: or(nul(s), null), assumed: or(b, false), at: or(time, 0) }))),
  previous: opt(obj({ at: or(time, 0), query: text, concepts: list(topic), title: opt(s), intent: opt(intent) })),
  syllabus: opt(obj({ topics: lists(obj({ title: s })), outcomes: lists(obj({ id: s, text, conceptIds: texts })), books: lists(obj({ title: s, author: opt(s), edition: opt(s) })), sources: lists(obj({ url: opt(s), fileName: opt(s) })), assessment: opt(obj({ format: opt(s), date: opt(s), weights: opt(s) })), institution: opt(s), code: opt(s), name: opt(s), level: opt(s), term: opt(s) })),
})

const item = obj({
  id, prompt: s, type: opt(one('mcq', 'number', 'text')), kind: or(s, 'core'), keyId: opt(s), options: opt(list(s, true)), correctIndex: opt(n), answerNumber: opt(n), answerUnit: opt(s), referenceAnswer: text, hints: texts,
  genericHints: opt(list(b, true)), afterwards: text,
})
const question: Check = (v) => {
  const x = item(v) as Rec
  if ((x as unknown) === BAD) return BAD
  const some = !!(x.options as unknown[] | undefined)?.length
  return !x.type ? { ...x, type: some ? 'mcq' : 'text' } : x.type === 'mcq' && !some ? BAD : x
}
const range = obj({ min: n, max: n, step: n })
const practical = obj({
  formula: s, latex: opt(s), assumptions: opt(list(s)), limits: opt(list(s)), consider: opt(list(s)), symbols: lists(obj({ sym: s, meaning: text, unit: text })), why: text, derivation: texts, factors: lists(obj({ name: s, effect: text })),
  drill: opt(obj({ question: s, expr: s, vars: map(range), unit: text, units: opt(map(s)) })), example: opt(obj({ problem: s, steps: texts, answer: n, unit: text, calc: text })),
  numerical: opt(obj({ problem: s, steps: list(obj({ text: s, expr: text, result: n, unit: text }), true), answer: or(nul(n), null), unit: text, sensitivity: lists(obj({ sym: s, meaning: text, factor: n, text })), model: opt(obj({ expr: s, vars: list(obj({ sym: s, value: n, meaning: text, unit: text }), true) })) })),
})
const step = obj({
  rung: count, label: text, predict: text, situation: opt(s), why: opt(s), explanation: text, example: text, terms: opt(list(obj({ term: s, plain: text }))), practical: opt(practical), items: lists(question),
  worked: opt(list(obj({ problem: text, steps: lists(obj({ do: text, why: text, expr: opt(s), result: opt(n), unit: opt(s) })), answer: text, writeAs: text, calc: opt(s), unit: opt(s) }))),
  figure: opt(obj({ kind: s })), figures: opt(list(obj({ kind: s }))),
})
const link = obj({ title: text, url: s })
const pack = obj({
  id, title: text, context: text, needsFirst: texts, buildsOn: opt(list(s)), links: opt(list(obj({ course: text, concept: text, result: text, extends: text, assumes: texts }))), rungs: list(step), misconceptions: lists(obj({ wrong: s, fix: text })), meetAgain: opt(list(s)),
  wonder: text, readNext: texts, assumptions: opt(list(s)), asks: opt(list(ask)), grounding: opt(list(link)), web: opt(list(link)), meta: opt(obj({ promptVersion: opt(s), model: opt(s), at: opt(time) })), sources: opt(list(source)),
  cites: opt(list(obj({ part: s, ids: texts, how: text }))), grounded: opt(obj({ parts: n, cited: n })), matchedAt: opt(time),
})
const lesson: Check = (v) => { const x = obj({ conceptId: id, pack, fetchedAt: or(time, 0), updatedAt: opt(time) })(v); return x !== BAD && !((x as Rec).pack as { rungs: unknown[] }).rungs.length ? BAD : x }

const strokes = list(obj({ w: or(n, 1), pts: list(list(n, true)) }))
const state = obj({
  rung: or(nul(count), null), phase: or(one('overview', 'predict', 'explain', 'practice', 'done'), 'overview'), guess: text, explainShown: or(nul(obj({ style: text, text: s })), null), tried: texts, idx: or(count, 0), batchStart: or(count, 0), hints: or(count, 0), lookedIds: opt(texts), hintsKept: opt(map(count)), answerDraft: text,
  choice: or(nul(count), null), result: or(nul(obj({ ok: b, feedback: opt(s) })), null), wrongs: or(count, 0), dismissed: lists(n), note: opt(s), noteV: opt(map(n)), noteParts: opt(list(obj({ t: s, v: or(map(n), () => ({})) }))), ink: opt(map(strokes)), inkV: opt(map(n)),
  diag: opt(obj({ pattern: text, reteach: text, focus: texts, tag: opt(s), beliefs: opt(list(s)), breaks: opt(s), method: opt(s), taughtThrough: opt(list(s)) })), bridge: opt(obj({ text: s, from: text })),
})

// An answer without its question, its time or whether it was right proves nothing, and neither does one with an unknown number of hints.
const answer = obj({ conceptId: id, itemId: id, at: time, correct: b, rung: count, hintsUsed: count, kind: or(s, 'core'), session: text, format: opt(s), ms: opt(n), answer: opt(s), source: opt(s), demo: opt(b), aside: opt(obj({ on: b, n: count, at: time, q: opt(s), why: opt(s) })) })
const project = obj({
  id, courseId: id, title: or(s, 'Untitled project'), kind: or(s, 'conceptual'), pitch: text, uses: texts, needsToLearn: texts, steps: lists(obj({ text: s, done: or(b, false) })), deliverable: text, notes: text, plan: opt(s), how: opt(s), why: opt(s), ink: or(strokes, none),
  status: or(one('active', 'done'), 'active'), createdAt: or(time, 0), updatedAt: or(time, 0), at: opt(map(time)), v: opt(map(map(n))), parts: opt(map(list(obj({ t: s, v: or(map(n), () => ({})) })))),
})
const META: [string, Check][] = [
  ['tried:', list(count)], ['ideas:', list(obj({ id, title: s, kind: text, pitch: text, uses: texts, needsToLearn: texts, steps: texts, deliverable: text }))], ['exam:', isObjCheck], ['teach:', isObjCheck],
  ['cleared:', one(true)], ['testout:', one(true)], ['testout-tried:', one(true)], ['steps:', one(true)], ['renewfail:', n], ['skipped:', time], ['aim', s],
  ['cursor', obj({ courseId: id, conceptId: id })], ['resume', obj({ at: time, courseId: opt(s), conceptId: opt(s), field: opt(s), view: opt(s), tab: opt(s) })],
]
function isObjCheck(v: unknown) { return isObj(v) ? v : BAD }
const meta: Check = (v) => {
  const x = obj({ key: id, updatedAt: opt(time) })(v)
  if (x === BAD) return BAD
  const r = x as Rec, k = r.key as string, c = META.find(([p]) => (p.endsWith(':') ? k.startsWith(p) : k === p))?.[1]
  if (!c || (!k.includes(':') && (r.value === undefined || r.value === null))) return x
  const val = c(r.value)
  return val === BAD ? BAD : val === r.value ? x : { ...r, value: val }
}
const tombstone = obj({ kind: id, id, deletedAt: time })
const ROW: Record<string, Check> = { courses: course, evidence: answer, meta, packs: lesson, progress: obj({ conceptId: id, state, updatedAt: or(time, 0) }), projects: project, tombstones: tombstone }
const OWNED = ['evidence', 'packs', 'progress'] // rows that belong to a course by the name of their topic

export const rowKey = (t: string, r: Rec): string => (t === 'evidence' ? `${r.conceptId} ${r.itemId} ${r.at}` : t === 'tombstones' ? `${r.kind} ${r.id}` : String(r[t === 'meta' ? 'key' : t === 'packs' || t === 'progress' ? 'conceptId' : 'id']))
export interface Change { t: string; row: unknown; now?: Rec; hurt: boolean } // row: as it was; now: what is used instead (nothing: it is set aside); hurt: false when only missing fields were filled in
export interface Checked { tables: Record<string, Rec[]>; changes: Change[] }

export function checkRow(t: string, row: unknown): Change {
  hurt = false
  let now = (ROW[t] ?? isObjCheck)(row)
  if (now === BAD) return { t, row, hurt: true }
  if (OWNED.includes(t) && typeof (now as Rec).courseId !== 'string') { if ((now as Rec).courseId !== undefined) hurt = true; now = { ...(now as Rec), courseId: courseIdOf((now as Rec).conceptId as string) } }
  return { t, row, now: now as Rec, hurt }
}
export function checkRows(tables: Record<string, unknown[]>): Checked {
  const changes: Change[] = [], out: Record<string, Rec[]> = {}
  for (const [t, rows] of Object.entries(tables)) {
    const seen = new Set<string>()
    out[t] = []
    for (const row of rows) {
      const c = checkRow(t, row)
      if (c.now && t !== 'evidence') { const k = rowKey(t, c.now); if (seen.has(k)) { c.now = undefined; c.hurt = true } else seen.add(k) } // the same thing twice: the first one stays
      if (c.now) out[t].push(c.now)
      if (c.now !== row) changes.push(c)
    }
  }
  return { tables: out, changes }
}

const NAME: Record<string, [string, string]> = { courses: ['course', 'courses'], evidence: ['answer', 'answers'], packs: ['lesson', 'lessons'], progress: ['place in a lesson', 'places in lessons'], projects: ['project', 'projects'], meta: ['setting', 'settings'], tombstones: ['note about a deleted course', 'notes about deleted courses'] }
const tell = (cs: Change[]) => Object.keys(NAME).flatMap((t) => { const k = cs.filter((c) => c.t === t).length; return k ? [`${k} ${NAME[t][k === 1 ? 0 : 1]}`] : [] }).join(', ')
/** What the learner is told; '' when nothing was damaged. */
export function damageText(changes: Change[]): string {
  const bad = changes.filter((c) => c.hurt), out = bad.filter((c) => !c.now), mended = bad.filter((c) => c.now)
  if (!bad.length) return ''
  return [bad.length === 1 ? '1 saved item was damaged.' : `${bad.length} saved items were damaged.`, out.length && `Set aside: ${tell(out)}.`, mended.length && `Repaired, with the damaged part left empty: ${tell(mended)}.`].filter(Boolean).join(' ')
}
