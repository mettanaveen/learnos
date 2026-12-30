import { describe, expect, it } from 'vitest'
import { applyEdit, mergeCourse, stampEdit } from './courses.ts'
import { withNeeds } from './engine/needs.ts'
import { unmetPrereqs } from './engine/depth.ts'
import { mergeBackups } from './merge.ts'

const NOW = Date.now()
const k = (id: string, prev?: string, more: object = {}) => ({ id: `c.${id}`, title: id, oneLine: '', prereqs: prev ? [`c.${prev}`] : [], ...more })
const base = { id: 'c', title: 'C', concepts: [k('a'), k('b', 'a')], addedFromClass: {}, updatedAt: NOW - 90_000, lastActiveAt: NOW - 90_000 }
const added = (id: string, prev: string) => ({ ...k(id, prev), oneLine: 'Added by you' })
// What the database does on a write: only real edits are stamped, field by field.
const write = (old: any, change: any, at: number) => { const next = { ...old, ...change }; for (const f of Object.keys(change)) if (change[f] === undefined) delete next[f]; return { ...next, ...stampEdit(Object.keys(change), old, at) } }
const both = (x: any, y: any, more: any = {}) => [[x, y], [y, x]].map(([p, q]) => mergeBackups({ tables: { courses: [p], ...more }, local: {} } as any, { tables: { courses: [q] }, local: {} } as any).tables)
const ids = (t: any) => t.courses[0]?.concepts.map((c: any) => c.id.slice(2))
const laptop = write(base, { concepts: [...base.concepts, added('t1', 'b')], addedFromClass: { 'c.t1': '1 Dec' } }, NOW - 50_000)

describe('one course on two devices', () => {
  it('topics added on one device stay when the other only opened a lesson later', () => {
    const opened = write(base, { lastActiveAt: NOW, lastConceptId: 'c.a' }, NOW)
    expect(opened.updatedAt).toBe(base.updatedAt)
    for (const t of both(laptop, opened)) { expect(ids(t)).toEqual(['a', 'b', 't1']); expect(t.courses[0]).toMatchObject({ lastActiveAt: NOW, lastConceptId: 'c.a' }) }
  })
  it('they stay when an older version of the app stamped the opening, too', () => {
    for (const t of both(laptop, { ...base, updatedAt: NOW, lastActiveAt: NOW })) { expect(ids(t)).toEqual(['a', 'b', 't1']); expect(t.courses[0].addedFromClass).toEqual({ 'c.t1': '1 Dec' }) }
  })
  it('a later change of another field keeps them, and keeps that change', () => {
    for (const t of both(laptop, write(base, { examDate: '2027-02-01' }, NOW))) { expect(ids(t)).toEqual(['a', 'b', 't1']); expect(t.courses[0].examDate).toBe('2027-02-01') }
  })
  it('a field that was taken away stays away, whatever else changed later', () => {
    const dated = write(base, { examDate: '2027-02-01' }, NOW - 80_000)
    for (const t of both(write(dated, { examDate: undefined }, NOW - 9000), write(dated, { depth: 'basic' }, NOW))) { expect('examDate' in t.courses[0]).toBe(false); expect(t.courses[0].depth).toBe('basic') }
  })
  it('topics added on both devices are all there, each behind a topic of the course', () => {
    for (const t of both(laptop, write(base, { concepts: [...base.concepts, added('t2', 'b')] }, NOW))) {
      expect(ids(t).sort()).toEqual(['a', 'b', 't1', 't2'])
      withNeeds(t.courses[0].concepts).forEach((c: any, i: number, all: any[]) => { if (i) expect(all.slice(0, i).map((x) => x.id)).toContain(c.prereqs[0]) })
    }
  })
  it('a re-planned course keeps its new plan; a topic added elsewhere meanwhile is put on it, dropped ones do not return', () => {
    const plan = write(base, { concepts: [k('r1'), k('b', 'r1')], previous: { at: 1, query: '', concepts: base.concepts }, rebuiltAt: NOW - 40_000, title: 'New' }, NOW - 40_000)
    for (const t of both(plan, write(base, { concepts: [...base.concepts, added('t3xxxxxxxx0', 'b')], addedFromClass: { 'c.t3xxxxxxxx0': 'x' } }, NOW))) { expect(ids(t)).toEqual(['r1', 'b', 't3xxxxxxxx0']); expect(t.courses[0].title).toBe('New') }
    const undone = write(plan, { concepts: base.concepts, previous: undefined, rebuiltAt: undefined, title: 'C' }, NOW - 1000)
    for (const t of both(plan, undone)) { expect(ids(t)).toEqual(['a', 'b']); expect(t.courses[0].rebuiltAt).toBeUndefined() }
  })
  it('lines of a pasted list that a refresh took out do not return', () => {
    const list = { ...base, concepts: [...base.concepts, k('x', 'b', { oneLine: 'From your list' })] }
    for (const t of both(write(list, { concepts: base.concepts }, NOW), list)) expect(ids(t)).toEqual(['a', 'b'])
  })
  it('answers to open questions of both devices stay, and an answered question is not asked again', () => {
    const ask = (id: string) => ({ id, ask: id, step: 'outline' }), cl = (id: string, at: number) => ({ askId: id, ask: id, answer: 'yes', at })
    const c = { ...base, pendingAsks: [ask('q1'), ask('q2')] }
    for (const t of both(write(c, { pendingAsks: [ask('q2')], clarifications: [cl('q1', 5)] }, NOW - 9), write(c, { pendingAsks: [ask('q1')], clarifications: [cl('q2', 6)] }, NOW))) {
      expect(t.courses[0].clarifications.map((x: any) => x.askId).sort()).toEqual(['q1', 'q2']); expect(t.courses[0].pendingAsks ?? []).toEqual([])
    }
  })
  it('combining again changes nothing', () => {
    const other = write(base, { examDate: '2027-02-01', concepts: [...base.concepts, added('t2', 'b')] }, NOW)
    const [once] = both(laptop, other)
    for (const t of [...both(once.courses[0], other), ...both(once.courses[0], laptop)]) expect(t.courses[0]).toEqual(once.courses[0])
  })
})

describe('a course deleted on another device', () => {
  const gone = { tombstones: [{ kind: 'course', id: 'c', deletedAt: NOW - 20_000 }] }
  const here = (course: any, more: any = {}) => mergeBackups({ tables: { courses: [], ...gone }, local: {} } as any, { tables: { courses: [course], ...more }, local: {} } as any).tables as any
  it('stays deleted when it was only opened here, even if the app wrote its next step', () => {
    const t = here(write(base, { lastActiveAt: NOW, lastConceptId: 'c.a' }, NOW), { packs: [{ conceptId: 'c.a', courseId: 'c', fetchedAt: NOW }], meta: [{ key: 'tried:c.a', value: [1], updatedAt: NOW }] })
    expect(t.courses).toEqual([]); expect(t.packs).toEqual([]); expect(t.meta).toEqual([]); expect(t.tombstones).toHaveLength(1)
  })
  it('comes back whole when the learner changed it afterwards', () => {
    const t = here(write(base, { examDate: '2027-02-01' }, NOW), { packs: [{ conceptId: 'c.a', courseId: 'c', fetchedAt: 5 }] })
    expect(t.courses).toHaveLength(1); expect(t.packs).toHaveLength(1); expect(t.tombstones).toEqual([])
  })
})

describe('two tabs: only what changed is written', () => {
  const stored: any = { ...laptop, depth: 'basic' }
  it('a tab with the old course changes the exam date and keeps the added topics', () => {
    const out: any = applyEdit(stored, base, { ...base, examDate: '2027-02-01' })
    expect(ids({ courses: [out] })).toEqual(['a', 'b', 't1']); expect(out).toMatchObject({ examDate: '2027-02-01', depth: 'basic', updatedAt: laptop.updatedAt })
  })
  it('it adds a topic of its own: both are there', () => {
    const out: any = applyEdit(stored, base, { ...base, concepts: [...base.concepts, added('t2', 'b')], addedFromClass: { 'c.t2': 'x' } })
    expect(ids({ courses: [out] }).sort()).toEqual(['a', 'b', 't1', 't2']); expect(Object.keys(out.addedFromClass).sort()).toEqual(['c.t1', 'c.t2'])
  })
  it('a tab with the old course adds a topic after the course was planned again: the new plan stays, the topic is in it, whatever is synced first', () => {
    const plan: any = write(base, { concepts: [k('new'), k('a')], previous: { at: NOW - 40_000, query: '', concepts: base.concepts }, rebuiltAt: NOW - 40_000 }, NOW - 40_000)
    const next = { ...base, concepts: [...base.concepts, added('t2', 'b')], addedFromClass: { 'c.t2': 'x' } }
    const out: any = { ...applyEdit(plan, base, next), ...stampEdit(['concepts', 'addedFromClass'], plan, NOW) }
    expect(ids({ courses: [out] })).toEqual(['new', 'a', 't2']); expect(withNeeds(out.concepts as any[])[2].prereqs).toEqual(['c.a'])
    const sync = (list: any[]) => list.reduce((x, y) => mergeBackups({ tables: { courses: [y] }, local: {} } as any, { tables: { courses: [x] }, local: {} } as any).tables.courses[0])
    expect(sync([plan, laptop, out]).concepts).toEqual(sync([out, plan, laptop]).concepts); expect(sync([laptop, out, plan]).concepts).toEqual(sync([plan, out, laptop]).concepts)
  })
  it('a topic added to one the new plan dropped keeps what it started from: the same on every device, and right again when the dropped topic comes back', () => {
    const plan: any = write(base, { concepts: [k('new'), k('a')], previous: { at: NOW - 40_000, query: '', concepts: base.concepts }, rebuiltAt: NOW - 40_000 }, NOW - 40_000)
    const one: any = write(plan, { concepts: [...plan.concepts, added('t1', 'a')], addedFromClass: { 'c.t1': 'x' } }, NOW - 30_000), two: any = write(base, { concepts: [...base.concepts, added('t2', 'b')], addedFromClass: { 'c.t2': 'x' } }, NOW - 20_000)
    const back: any = { ...base, updatedAt: NOW, at: { '': NOW } } // an older backup restored later
    const sync = (list: any[]) => list.reduce((x, y) => mergeBackups({ tables: { courses: [y] }, local: {} } as any, { tables: { courses: [x] }, local: {} } as any).tables.courses[0])
    for (const order of [[plan, one, two], [plan, two, one], [two, one, plan]]) {
      const got = sync(order).concepts
      expect(got.map((c: any) => [c.id, ...c.prereqs])).toEqual([['c.new'], ['c.a'], ['c.t1', 'c.a'], ['c.t2', 'c.b']])
      expect(withNeeds(got as any[])[3].prereqs).toEqual(['c.t1']); expect(unmetPrereqs([], { concepts: got }, 'c.t2')).toEqual(['c.t1']) // the lock says the same
    }
    for (const order of [[plan, two, back], [two, plan, back], [back, two, plan]]) expect(sync(order).concepts.map((c: any) => [c.id, ...c.prereqs])).toEqual([['c.a'], ['c.b', 'c.a'], ['c.t2', 'c.b']])
  })
  it('a topic it took out goes, a removed field goes', () => {
    const b2: any = { ...base, examDate: 'x' }, { examDate: _e, ...rest } = b2
    const out: any = applyEdit({ ...stored, examDate: 'x' }, b2, { ...rest, concepts: [base.concepts[0]] })
    expect(ids({ courses: [out] })).toEqual(['a', 't1']); expect('examDate' in out).toBe(false)
    expect(withNeeds(out.concepts as any[])[1].prereqs).toEqual(['c.a'])
  })
})

it('topics added by the learner stand in the order they were added, whatever plan they come from (#115)', () => {
  const k = (id: string) => ({ id, title: id, oneLine: '', prereqs: [] })
  const first = 'c.tmywpnhll', second = 'c.tmywpnutm'
  const old = { id: 'c', concepts: [k('c.k1'), k(second), k('c.r1'), k(first)], addedFromClass: { [first]: '1 Dec', [second]: '1 Dec' }, updatedAt: 10, at: { '': 1, concepts: 10 } }
  const plan = { id: 'c', concepts: [k('c.k1')], previous: { at: 20, query: '', concepts: [k('c.k1'), k('c.r1')] }, rebuiltAt: 20, addedFromClass: {}, updatedAt: 20, at: { '': 1, concepts: 20, rebuiltAt: 20, previous: 20 } }
  for (const [a, b] of [[old, plan], [plan, old]]) expect(mergeCourse(a, b, plan, (t) => t).concepts.map((x: { id: string }) => x.id)).toEqual(['c.k1', first, second])
})
it('a pasted list of twelve topics, and a topic put in on purpose, keep their order when devices sync (#115)', () => {
  const k = (id: string, ...prereqs: string[]) => ({ id: `c.${id}`, title: id, oneLine: '', prereqs })
  const list = Array.from({ length: 12 }, (_, i) => k(`tmywpnhll${i}`)), order = [k('k1'), k('mmywpzzzz0'), ...list, k('mmywpzzzz1')]
  const mine = { id: 'c', concepts: order, updatedAt: 10, at: { '': 1, concepts: 10 } }, theirs = { id: 'c', concepts: [k('k1')], updatedAt: 5, at: { '': 1, concepts: 5 } }
  const replanned = { ...theirs, previous: { at: 20, query: '', concepts: [k('k1')] }, rebuiltAt: 20, updatedAt: 20, at: { '': 1, concepts: 20, rebuiltAt: 20, previous: 20 } }
  const ids = (a: any, b: any, win: any) => mergeCourse(a, b, win, (t) => t).concepts.map((x: { id: string }) => x.id)
  for (const [a, b] of [[mine, theirs], [theirs, mine]]) expect(ids(a, b, mine)).toEqual(order.map((x) => x.id))
  for (const [a, b] of [[mine, replanned], [replanned, mine]]) expect(ids(a, b, replanned)).toEqual([...['k1'], ...list.map((x) => x.id.slice(2)), 'mmywpzzzz0', 'mmywpzzzz1'].map((x) => `c.${x}`))
})
