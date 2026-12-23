// Pure: which of two texts (or drawings) for one lesson came from the other, so an older one is never put over a later one and two separate ones are both kept.
// Each carries `versions`: for every browser window that changed it, the time of its last change. A version that covers another was written with that one in view.
// A text from before versions were kept counts as its own single version, known by its content.
import { syncNow } from './clock.ts'
import type { CardState, Stroke } from './types.ts'

export type Versions = Record<string, number>
type Ink = Record<string, Stroke[]>
type Kept = Pick<CardState, 'note' | 'noteV' | 'ink' | 'inkV'>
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

const holds = (big: string, small: string) => big.startsWith(small) || `\n${big}\n`.includes(`\n${small}\n`)
const joinNotes = (first: string, second: string) => (holds(first, second) ? first : holds(second, first) ? second : `${first}\n\n${second}`)
const joinInk = (first: Ink, second: Ink): Ink => {
  const out = { ...first }
  for (const [q, strokes] of Object.entries(second)) { const have = new Set((out[q] ?? []).map((s) => JSON.stringify(s))); out[q] = [...(out[q] ?? []), ...strokes.filter((s) => !have.has(JSON.stringify(s)))] }
  return out
}
function pick<T extends string | Ink>(a: T, av: unknown, b: T, bv: unknown, join: (first: T, second: T) => T, keepWritten: boolean): { value: T; v: Versions } {
  const va = versionsOf(a, av), vb = versionsOf(b, bv), v = union(va, vb)
  if (keepWritten && blank(a) !== blank(b)) return { value: blank(a) ? b : a, v }
  if (covers(va, vb) && !covers(vb, va)) return { value: a, v }
  if (covers(vb, va) && !covers(va, vb)) return { value: b, v }
  if (blank(a) || blank(b)) return { value: blank(a) ? b : a, v }
  const aFirst = last(va) - last(vb) || (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1) // the same order on every device
  return { value: JSON.stringify(a) === JSON.stringify(b) ? a : aFirst < 0 ? join(a, b) : join(b, a), v }
}
export const mergeText = (a: string, av: unknown, b: string, bv: unknown) => pick(a, av, b, bv, joinNotes, false)
export const mergeInk = (a: Ink, av: unknown, b: Ink, bv: unknown) => pick(a, av, b, bv, joinInk, false)
function combine(win: Kept, lose: Kept, keepWritten: boolean): Kept {
  const n = pick(noteOf(win.note), win.noteV, noteOf(lose.note), lose.noteV, joinNotes, keepWritten)
  const i = pick(inkOf(win.ink), win.inkV, inkOf(lose.ink), lose.inkV, joinInk, false)
  return { ...(blank(n.value) && win.note === undefined ? {} : { note: n.value }), ...(Object.keys(n.v).length ? { noteV: n.v } : {}), ...(blank(i.value) && win.ink === undefined ? {} : { ink: i.value }), ...(Object.keys(i.v).length ? { inkV: i.v } : {}) }
}

// This window saves a lesson that another window of this browser may have saved since: the place is this window's, notes and drawings follow their versions.
// `before` is the note this window saved last. When both texts were kept, it stands in the stored note as a part of its own, and only that part is replaced.
export function foldNotes(mine: CardState, stored: CardState, before = ''): CardState {
  const out = { ...mine, ...combine(mine, stored, false) }
  const note = foldText(noteOf(mine.note), mine.noteV, noteOf(stored.note), stored.noteV, before)
  if (note !== noteOf(out.note)) out.note = note
  return out
}
export function foldText(now: string, nowV: unknown, stored: string, storedV: unknown, before = ''): string {
  const out = mergeText(now, nowV, stored, storedV).value, part = `\n\n${before}\n\n`, all = `\n\n${stored}\n\n`
  if (before.trim() && out !== now && all.includes(part) && !covers(versionsOf(stored, storedV), versionsOf(now, nowV))) return all.replace(part, () => (now.trim() ? `\n\n${now}\n\n` : '\n\n')).slice(2, -2)
  return out
}
// A save that had to wait, while the lesson was saved again elsewhere: the later place stays, this one gives its notes and drawings, and a draft where there is none.
export function foldLate(mine: CardState, stored: CardState, before = ''): CardState {
  const { note, noteV, ink, inkV } = foldNotes(mine, stored, before)
  return { ...(mergeStates(stored, mine) as CardState), ...(note === undefined ? {} : { note }), ...(noteV ? { noteV } : {}), ...(ink ? { ink } : {}), ...(inkV ? { inkV } : {}) }
}

// The same lesson saved on two devices: the newer row gives the place. Between devices a written note is never replaced by an empty one, and a draft stays
// while the newer row is at the same question with nothing written there.
export function mergeStates(win: unknown, lose: unknown): unknown {
  if (!isRec(win) || !isRec(lose)) return win
  const out = { ...win, ...combine(win, lose, true) } as Record<string, any>
  if (win.rung === lose.rung) {
    if (typeof lose.guess === 'string' && lose.guess.trim() && win.guess === '') out.guess = lose.guess
    if (typeof lose.answerDraft === 'string' && lose.answerDraft.trim() && win.answerDraft === '' && win.idx === lose.idx && !win.result) out.answerDraft = lose.answerDraft
  }
  return out
}
