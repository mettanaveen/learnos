// Pure: a course is changed field by field. `at` holds the time of the last edit of each field ('' for every other field), so two devices or two tabs that
// changed different things keep both, and topics added in one place stay when another still holds the shorter list.
// Opening a course (last opened, last lesson) and a question the app adds by itself are not edits: they leave no stamp.
type Rec = Record<string, any>
type Topic = { id: string; prereqs?: string[]; oneLine?: string }

export const stampOf = (r: Rec): number => Number(r.updatedAt ?? r.fetchedAt ?? r.lastActiveAt ?? 0) || 0
const NOT_EDITS = new Set(['lastActiveAt', 'lastConceptId', 'pendingAsks', 'updatedAt', 'at'])
const PLAN = ['concepts', 'query', 'title', 'intent', 'previous', 'rebuiltAt', 'stages'] // written together when a course is planned again
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)
const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])
// A row last written by an older version of the app has a later updatedAt than any of its field times: nothing is known about its fields.
export const timesOf = (r: Rec): Record<string, number> => (isRec(r.at) && stampOf(r) <= Math.max(0, ...Object.values(r.at).map(Number)) ? r.at : { '': stampOf(r) })
export const timeOf = (r: Rec, field: string) => { const t = timesOf(r); return Number(t[field] ?? t['']) || 0 }

// What a write of these fields adds to the row; nothing when it was not an edit.
export function stampEdit(fields: string[], old: Rec, now: number): { updatedAt: number; at: Record<string, number> } | undefined {
  const own = [...new Set(fields.map((f) => f.split('.')[0]))].filter((f) => !NOT_EDITS.has(f))
  return own.length ? { updatedAt: now, at: { ...timesOf(old), ...Object.fromEntries(own.map((f) => [f, now])) } } : undefined
}

// Puts topics of `from` that `into` lacks behind the topic they followed there.
function addTopics(into: Topic[], from: Topic[], wanted: (t: Topic) => boolean): Topic[] {
  const out = [...into]
  from.forEach((t, i) => {
    if (out.some((x) => x.id === t.id) || !wanted(t)) return
    const before = from.slice(0, i).reverse().find((x) => out.some((y) => y.id === x.id))
    let pos = before ? out.findIndex((x) => x.id === before.id) + 1 : out.length
    while (out[pos] && out[pos].id < t.id && !from.some((x) => x.id === out[pos].id)) pos++ // added at the same place in both: the same order on every device
    out.splice(pos, 0, t) // with the topics it named, also those missing here: what stands in for them is worked out when reading (withNeeds), so the order of syncing does not matter
  })
  return out
}
// After a new plan the topics it follows on from can be gone, so neighbouring topics the learner added stand in the order they were added: the same on every device.
// Their ids hold it: t or m, eight signs for the time, and the place in a pasted list (10 comes after 2).
const ADDED = /\.[tm]([a-z0-9]{8})(\d*)[a-z0-9]*$/
const addedBefore = (a: Topic, b: Topic) => {
  const x = ADDED.exec(a.id), y = ADDED.exec(b.id)
  return !!x && !!y && (x[1] !== y[1] ? x[1] < y[1] : Number(x[2]) !== Number(y[2]) ? Number(x[2]) < Number(y[2]) : a.id < b.id)
}
function addedInOrder(l: Topic[]): Topic[] {
  const out = [...l]
  for (let i = 0; i < out.length; i++) for (let j = i; j > 0 && addedBefore(out[j], out[j - 1]); j--) [out[j - 1], out[j]] = [out[j], out[j - 1]]
  return out
}
const askKey = (a: Rec) => `${a.askId ?? a.id}\u0001${a.conceptId ?? ''}`
const setOr = (r: Rec, f: string, v: unknown) => { if (v === undefined) delete r[f]; else r[f] = v }

// The same course saved on two devices. `win` is the newer of the two; it decides where the field times are equal.
export function mergeCourse(a: Rec, b: Rec, win: Rec, cap: (t: number) => number): Rec {
  const lose = win === a ? b : a
  const time = (r: Rec, f: string) => cap(timeOf(r, f))
  const later = (...fs: string[]) => { for (const f of fs) { const d = time(lose, f) - time(win, f); if (d) return d > 0 ? lose : win } return win }
  const out: Rec = { ...win }
  const plan = later('rebuiltAt', 'concepts'), other = plan === a ? b : a
  for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) if (!NOT_EDITS.has(f) && f !== 'id') setOr(out, f, (PLAN.includes(f) ? plan : later(f))[f])
  if (Array.isArray(plan.concepts) && Array.isArray(other.concepts)) {
    const dropped = new Set(list(plan.previous?.concepts).map((t) => t.id)), samePlan = plan.rebuiltAt === other.rebuiltAt
    const byLearner = (t: Topic) => !!other.addedFromClass?.[t.id] || /\.[tm][a-z0-9]{8,}$/.test(t.id)
    const all = addTopics(plan.concepts, other.concepts, (t) => !dropped.has(t.id) && (samePlan ? t.oneLine !== 'From your list' : byLearner(t)))
    out.concepts = samePlan ? all : addedInOrder(all) // a line of a pasted list goes only when a refresh takes it out
  }
  if (isRec(a.addedFromClass) && isRec(b.addedFromClass)) out.addedFromClass = { ...lose.addedFromClass, ...win.addedFromClass }
  if (a.clarifications && b.clarifications) {
    const by = new Map<string, Rec>()
    for (const c of [...list(lose.clarifications), ...list(win.clarifications)]) { const h = by.get(askKey(c)); if (!h || (c.at ?? 0) >= (h.at ?? 0)) by.set(askKey(c), c) }
    out.clarifications = [...by.values()].sort((x, y) => (x.at ?? 0) - (y.at ?? 0))
  } else if (a.clarifications || b.clarifications) out.clarifications = a.clarifications ?? b.clarifications
  if (a.pendingAsks || b.pendingAsks) {
    const done = new Set(list(out.clarifications).map(askKey))
    const open = new Map([...list(win.pendingAsks), ...list(lose.pendingAsks)].reverse().map((x) => [askKey(x), x]))
    const left = [...open.values()].reverse().filter((x) => !done.has(askKey(x))).slice(0, 9)
    setOr(out, 'pendingAsks', left.length ? left : undefined)
  }
  const opened = (lose.lastActiveAt ?? 0) > (win.lastActiveAt ?? 0) ? lose : win
  for (const f of ['lastActiveAt', 'lastConceptId']) setOr(out, f, opened[f])
  if (a.at || b.at) out.at = Object.fromEntries([...new Set(['', ...Object.keys(timesOf(a)), ...Object.keys(timesOf(b))])].map((f) => [f, Math.max(time(a, f), time(b, f))]))
  return out
}

// An edit stored perhaps only now, because the browser refused it at first; `when` holds the time each field was changed. If the course was changed again elsewhere meanwhile: each field takes the later change, and lists keep what both added.
export function applyLate<C extends Rec>(stored: C, base: C, next: C, when: Record<string, number>, now: number): C {
  const over = applyEdit(stored, base, next) as Rec, under = applyEdit(next, base, stored) as Rec, out: Rec = { ...over }
  for (const f of Object.keys({ ...over, ...under })) if (f !== 'at' && f !== 'updatedAt' && timeOf(stored, f) > (when[f] ?? now) && timeOf(stored, f) <= now) setOr(out, f, under[f])
  const changed = Object.keys({ ...stored, ...out }).filter((f) => JSON.stringify(out[f]) !== JSON.stringify(stored[f]))
  const stamp = stampEdit(changed, stored, now)
  if (!stamp) return out as C
  const at = Object.fromEntries(Object.keys(stamp.at).map((f) => [f, changed.includes(f) ? Math.max(when[f] ?? now, timeOf(stored, f)) : stamp.at[f]]))
  return { ...out, updatedAt: Math.max(stampOf(stored), ...Object.values(at)), at } as Rec as C
}
// The fields `next` changed, all at `now`.
export const changedNow = (base: Rec, next: Rec, now: number): Record<string, number> => Object.fromEntries(Object.keys({ ...base, ...next }).filter((f) => JSON.stringify(base[f]) !== JSON.stringify(next[f])).map((f) => [f, now]))

// `next` was made from `base`, but `stored` may have changed since (another tab): only the difference between the two is written.
export function applyEdit<C extends Rec>(stored: C, base: C, next: C): C {
  const out: Rec = { ...stored }
  const same = (x: unknown, y: unknown) => x === y || JSON.stringify(x) === JSON.stringify(y)
  for (const f of new Set([...Object.keys(base), ...Object.keys(next)])) {
    if (f === 'updatedAt' || f === 'at' || same(base[f], next[f])) continue
    if (f === 'concepts') {
      const known = new Set([...list(base[f]), ...list(next[f])].map((t) => t.id))
      if (stored.rebuiltAt !== base.rebuiltAt && same(next.rebuiltAt, base.rebuiltAt)) { // planned again meanwhile: the new plan stays, with the changes made to the old one
        const was = new Map(list(base[f]).map((t) => [t.id, t])), now = new Map(list(next[f]).map((t) => [t.id, t]))
        const kept = list(stored[f]).filter((t) => !was.has(t.id) || now.has(t.id)).map((t) => (now.has(t.id) && !same(now.get(t.id), was.get(t.id)) ? now.get(t.id) : t))
        out[f] = addTopics(kept, list(next[f]), (t) => !was.has(t.id))
      } else out[f] = addTopics(list(next[f]), list(stored[f]), (t) => !known.has(t.id))
    } else if (f === 'addedFromClass') out[f] = { ...Object.fromEntries(Object.entries(stored[f] ?? {}).filter(([id]) => !(id in (base[f] ?? {})))), ...next[f] }
    else if (f === 'clarifications' || f === 'pendingAsks') {
      const known = new Set([...list(base[f]), ...list(next[f])].map(askKey))
      const all = [...list(next[f]), ...list(stored[f]).filter((x) => !known.has(askKey(x)))]
      if (f === 'clarifications') all.sort((x, y) => (x.at ?? 0) - (y.at ?? 0)) // the order mergeCourse gives them
      setOr(out, f, all.length ? all : undefined)
    } else setOr(out, f, next[f])
  }
  return out as C
}
