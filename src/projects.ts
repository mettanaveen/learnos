// Pure: a project is changed field by field, like a course (see courses.ts): `at` holds the time of the last change of each field and of each ticked step, `v` the versions of
// the texts and of the sketch (see notes.ts). So two devices or two tabs keep both changes, and two texts written side by side are both kept.
import { syncNow } from './clock.ts'
import { timeOf, timesOf } from './courses.ts'
import { edited, mergeInk, mergeText, type Part, type Versions } from './notes.ts'
import type { Project } from './types.ts'

type Rec = Record<string, any>
export const PROJECT_TEXTS = ['plan', 'how', 'why', 'notes'] as const
const TEXTS: readonly string[] = PROJECT_TEXTS
const APART = new Set<string>([...TEXTS, 'id', 'ink', 'steps', 'v', 'parts', 'at', 'updatedAt'])
const same = (x: unknown, y: unknown) => x === y || JSON.stringify(x) === JSON.stringify(y)
const text = (v: unknown) => (typeof v === 'string' ? v : '')
const sketch = (p: Rec) => ({ pad: Array.isArray(p.ink) ? p.ink : [] }) // one drawing, in the shape notes.ts knows

// The project after a change made here. Nothing changed: the same object.
export function editProject(p: Project, patch: Partial<Project>, now = syncNow()): Project {
  const fields = Object.keys(patch).filter((f) => !same((p as Rec)[f] ?? (TEXTS.includes(f) ? '' : undefined), (patch as Rec)[f]))
  if (!fields.length) return p
  const at: Record<string, number> = { ...timesOf(p) }, v: Record<string, Versions> = { ...p.v }, parts = { ...p.parts }
  for (const f of fields) {
    if (TEXTS.includes(f)) { v[f] = edited(v[f], text((p as Rec)[f])); delete parts[f] }
    else if (f === 'ink') v.ink = edited(v.ink, sketch(p))
    else if (f === 'steps') patch.steps!.forEach((s, i) => { if (s.done !== p.steps[i]?.done) at[`step${i}`] = Math.max(now, timeOf(p, `step${i}`) + 1) })
    at[f] = Math.max(now, timeOf(p, f) + 1) // also after a time from a wrong clock
  }
  return { ...p, ...patch, at, v, ...(p.parts ? { parts } : {}), updatedAt: now }
}

// `win` is the newer of the two; it decides where the times are equal.
export function mergeProject(a: Rec, b: Rec, win: Rec, cap: (t: number) => number = (t) => t): Rec {
  const lose = win === a ? b : a
  const later = (f: string) => (cap(timeOf(lose, f)) > cap(timeOf(win, f)) ? lose : win)
  const out: Rec = { ...win }, v: Record<string, Versions> = {}, parts: Record<string, Part[]> = {}
  for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) if (!APART.has(f)) { const x = later(f)[f]; if (x === undefined) delete out[f]; else out[f] = x }
  for (const f of TEXTS) {
    if (a[f] === undefined && b[f] === undefined) continue
    const r = mergeText({ t: text(win[f]), v: win.v?.[f], parts: win.parts?.[f] }, { t: text(lose[f]), v: lose.v?.[f], parts: lose.parts?.[f] })
    out[f] = r.t; if (Object.keys(r.v).length) v[f] = r.v; if (r.parts) parts[f] = r.parts
  }
  const ink = mergeInk(sketch(win), win.v?.ink, sketch(lose), lose.v?.ink)
  if (a.ink !== undefined || b.ink !== undefined) out.ink = ink.value.pad ?? []
  if (Object.keys(ink.v).length) v.ink = ink.v
  const x = Array.isArray(win.steps) ? win.steps : [], y = Array.isArray(lose.steps) ? lose.steps : []
  if (x.length === y.length && x.every((s: Rec, i: number) => s?.text === y[i]?.text)) out.steps = x.map((s: Rec, i: number) => (later(`step${i}`) === win ? s : y[i]))
  else out.steps = later('steps').steps
  if (Object.keys(v).length) out.v = v
  if (Object.keys(parts).length) out.parts = parts; else delete out.parts
  if (a.at || b.at) out.at = Object.fromEntries([...new Set(['', ...Object.keys(timesOf(a)), ...Object.keys(timesOf(b))])].map((f) => [f, Math.max(cap(timeOf(a, f)), cap(timeOf(b, f)))]))
  return out
}
