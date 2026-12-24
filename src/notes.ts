// Pure: which of two texts (or drawings) for one lesson came from the other, so an older one is never put over a later one and two separate ones are both kept.
// Each carries `versions`: for every browser window that changed it, the time of its last change. A version that covers another was written with that one in view.
// A text from before versions were kept counts as its own single version, known by its content.
import { syncNow } from './clock.ts'
import type { CardState, Stroke } from './types.ts'

export type Versions = Record<string, number>
type Ink = Record<string, Stroke[]>
const KEEP = 40 // windows remembered per text; forgetting the oldest can only keep a text twice, never lose one
const thisWindow = Math.random().toString(36).slice(2, 10)

const isRec = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const noteOf = (v: unknown) => (typeof v === 'string' ? v : '')
const inkOf = (v: unknown): Ink => (isRec(v) ? Object.fromEntries(Object.entries(v).filter(([, s]) => Array.isArray(s))) : {})
const blank = (v: string | Ink) => (typeof v === 'string' ? !v.trim() : Object.values(v).every((s) => !s.length))
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return `${h.toString(36)}.${s.length}` }
const versionsOf = (content: string | Ink, v: unknown): Versions => {
  const own = isRec(v) ? Object.entries(v).filter(([, t]) => Number.isFinite(t)) : []
  return own.length ? Object.fromEntries(own) : blank(content) ? {} : { [`~${hash(typeof content === 'string' ? content : JSON.stringify(content))}`]: 1 }
}
const covers = (a: Versions, b: Versions) => Object.entries(b).every(([k, t]) => (a[k] ?? 0) >= t)
const last = (v: Versions) => Math.max(0, ...Object.values(v))
const union = (a: Versions, b: Versions): Versions => { const out = { ...a }; for (const [k, t] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, t); return out }

// The versions after a change to `before`, made in this window.
export function edited(v: Versions | undefined, before: string | Ink, by = thisWindow): Versions {
  const old = versionsOf(before, v)
  const next = { ...old, [by]: Math.max(syncNow(), last(old) + 1) }
  return Object.fromEntries(Object.entries(next).sort((a, b) => b[1] - a[1]).slice(0, KEEP))
}

// Texts written side by side are shown one after the other, and each keeps its own versions, so going on with one of them replaces that one only. An edit of the whole makes it one text again.
export type Part = { t: string; v: Versions }
export interface Text { t: string; v?: unknown; parts?: unknown }
const holds = (big: string, small: string) => big.startsWith(small) || `\n${big}\n`.includes(`\n${small}\n`)
const whole = (parts: Part[]) => parts.filter((p) => !parts.some((q) => q !== p && holds(q.t, p.t))).map((p) => p.t).join('\n\n') // a text that another one already holds is not shown twice
const partsOf = (x: Text): Part[] => {
  const own = Array.isArray(x.parts) ? (x.parts.filter((p) => isRec(p) && typeof p.t === 'string' && isRec(p.v)) as Part[]) : []
  return own.length && whole(own) === x.t ? own : blank(x.t) ? [] : [{ t: x.t, v: versionsOf(x.t, x.v) }]
}
const samePart = (p: Part, q: Part) => p.t === q.t && covers(p.v, q.v) && covers(q.v, p.v)
export function mergeText(a: Text, b: Text): { t: string; v: Versions; parts?: Part[] } {
  const va = versionsOf(a.t, a.v), vb = versionsOf(b.t, b.v), pa = partsOf(a), pb = partsOf(b)
  const left = (from: Part[], other: Part[], seen: Versions) => from.filter((p) => other.some((q) => samePart(p, q)) || !covers(seen, p.v))
  const all = [...left(pa, pb, vb), ...left(pb, pa, va)].sort((p, q) => last(p.v) - last(q.v) || (p.t < q.t ? -1 : p.t > q.t ? 1 : 0))
  const parts: Part[] = []
  for (const p of all) { const same = parts.find((q) => q.t === p.t); if (same) same.v = union(same.v, p.v); else parts.push({ ...p }) }
  const v = union(va, vb)
  return { t: whole(parts), v, ...(parts.length > 1 || (parts.length && !covers(parts[0].v, v)) ? { parts } : {}) }
}
const joinInk = (first: Ink, second: Ink): Ink => {
  const out = { ...first }
  for (const [q, strokes] of Object.entries(second)) { const have = new Set((out[q] ?? []).map((s) => JSON.stringify(s))); out[q] = [...(out[q] ?? []), ...strokes.filter((s) => !have.has(JSON.stringify(s)))] }
  return out
}
export function mergeInk(a: Ink, av: unknown, b: Ink, bv: unknown): { value: Ink; v: Versions } {
  const va = versionsOf(a, av), vb = versionsOf(b, bv), v = union(va, vb)
  if (covers(va, vb) && !covers(vb, va)) return { value: a, v }
  if (covers(vb, va) && !covers(va, vb)) return { value: b, v }
  if (blank(a) || blank(b)) return { value: blank(a) ? b : a, v }
  const aFirst = last(va) - last(vb) || (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1) // the same order on every device
  return { value: JSON.stringify(a) === JSON.stringify(b) ? a : aFirst < 0 ? joinInk(a, b) : joinInk(b, a), v }
}
// `win` with the notes and drawings of both.
function combine(win: CardState, lose: CardState): CardState {
  const n = mergeText({ t: noteOf(win.note), v: win.noteV, parts: win.noteParts }, { t: noteOf(lose.note), v: lose.noteV, parts: lose.noteParts })
  const i = mergeInk(inkOf(win.ink), win.inkV, inkOf(lose.ink), lose.inkV)
  const { noteParts: _old, ...out } = win
  return { ...out, ...(win.note === undefined && lose.note === undefined ? {} : { note: n.t }), ...(Object.keys(n.v).length ? { noteV: n.v } : {}), ...(n.parts ? { noteParts: n.parts } : {}), ...(win.ink === undefined && lose.ink === undefined ? {} : { ink: i.value }), ...(Object.keys(i.v).length ? { inkV: i.v } : {}) }
}

// This window saves a lesson that another window of this browser may have saved since: the place is this window's, notes and drawings follow their versions.
export const foldNotes = (mine: CardState, stored: CardState): CardState => combine(mine, stored)
// A save that had to wait, while the lesson was saved again elsewhere: the later place stays, this one gives its notes and drawings, and a draft where there is none.
export const foldLate = (mine: CardState, stored: CardState): CardState => combine(mergeDrafts(stored, mine) as unknown as CardState, mine)

// The same lesson saved on two devices: the newer row gives the place. A note that was never written replaces nothing; one that was emptied replaces only the text it was made from. A draft stays
// while the newer row is at the same question with nothing written there.
export function mergeStates(win: unknown, lose: unknown): unknown {
  if (!isRec(win) || !isRec(lose)) return win
  return combine(mergeDrafts(win, lose) as unknown as CardState, lose as unknown as CardState)
}
function mergeDrafts(win: Record<string, any>, lose: Record<string, any>) {
  const out = { ...win }
  if (win.rung === lose.rung) {
    if (typeof lose.guess === 'string' && lose.guess.trim() && win.guess === '') out.guess = lose.guess
    if (typeof lose.answerDraft === 'string' && lose.answerDraft.trim() && win.answerDraft === '' && win.idx === lose.idx && !win.result) out.answerDraft = lose.answerDraft
  }
  return out
}
