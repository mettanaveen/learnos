// Faults the random steps found (server/devices.test.ts), each in its shortest form.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db, deleteCourse, saveProgress } from './db.ts'
import { applyLate, changedNow } from './courses.ts'
import { mergeBackups } from './merge.ts'
import { edited, foldNotes } from './notes.ts'
import { editProject } from './projects.ts'
import { dropUnsaved, unsaved } from './saving.ts'

const NOW = Date.now(), OLD = NOW - 90_000
const b = (tables: any, local: any = {}): any => ({ app: 'learnos', schema: 2, exportedAt: '', tables, local })
const each = (t: string, x: any, y: any) => [[x, y], [y, x]].map(([p, q]) => (mergeBackups(b({ [t]: [p] }), b({ [t]: [q] })).tables as any)[t][0])
const st = (o: object = {}) => ({ rung: 0, guess: '', idx: 0, answerDraft: '', result: null, note: '', ...o }) as any
const row = (state: any, updatedAt = NOW) => ({ conceptId: 'c.1', courseId: 'c', state, updatedAt })
afterEach(() => { dropUnsaved(() => true); vi.restoreAllMocks() })

describe('the time of a change', () => {
  // What the database hook adds to a row that is put over an older one; Dexie gives it the differences.
  const added = (t: 'meta' | 'courses', mods: object, old: object) => (db.table(t).hook as any).updating.fire.call({}, mods, 'k', old)
  it('a setting stored a second time gets a new time, though the row is put without one', () => {
    expect(added('meta', { value: 'b', updatedAt: undefined }, { key: 'aim', value: 'a', updatedAt: OLD }).updatedAt).toBeGreaterThan(OLD)
    expect(added('meta', { value: 'b', updatedAt: 5 }, { key: 'aim', value: 'a', updatedAt: OLD })).toBeUndefined() // one that brings its time keeps it
  })
  it('a list of a course with the same content is no edit', () => {
    const got = added('courses', { examDate: '2027-02-01', concepts: [{ id: 'c.1' }] }, { id: 'c', concepts: [{ id: 'c.1' }], updatedAt: OLD })
    expect(Object.keys(got.at).sort()).toEqual(['', 'examDate'])
  })
  it('two edits that had to wait keep the time of each', () => {
    const base = { id: 'c', concepts: [], updatedAt: OLD } as any, one = { ...base, examDate: 'mine' }, two = { ...one, depth: 'basic' }
    const got = applyLate(base, base, two, { ...changedNow(base, one, NOW - 50), ...changedNow(one, two, NOW - 10) }, NOW)
    expect(got.at).toMatchObject({ examDate: NOW - 50, depth: NOW - 10 })
    for (const c of each('courses', got, { ...base, examDate: 'theirs', updatedAt: NOW - 30, at: { '': OLD, examDate: NOW - 30 } })) { expect(c.examDate).toBe('theirs'); expect(c.depth).toBe('basic') }
  })
})

describe('texts of two devices', () => {
  const a1 = edited(undefined, '', 'a')
  it('one text of two goes on: only that one is replaced', () => {
    const joined = each('progress', row(st({ note: 'one', noteV: a1 })), row(st({ note: 'two', noteV: edited(undefined, '', 'b') })))[0].state
    expect(joined.note.split('\n\n').sort()).toEqual(['one', 'two'])
    for (const r of each('progress', row(joined), row(st({ note: 'one, more', noteV: edited(a1, 'one', 'a') }), NOW - 5))) expect(r.state.note.split('\n\n').sort()).toEqual(['one, more', 'two'])
  })
  it('a note emptied with the text in view stays empty; one that was never written empties nothing', () => {
    for (const r of each('progress', row(st({ noteV: edited(a1, 'one', 'b') })), row(st({ note: 'one', noteV: a1 }), NOW - 5))) expect(r.state.note).toBe('')
    for (const r of each('progress', row(st()), row(st({ note: 'one', noteV: a1 }), NOW - 5))) expect(r.state.note).toBe('one')
    expect(foldNotes(st(), st({ note: 'one', noteV: a1 })).note).toBe('one')
  })
  it('problem reports of both devices stay', () => {
    const rep = (id: string, at: number) => ({ id, at, text: id })
    for (const [x, y] of [['a', 'b'], ['b', 'a']]) expect(JSON.parse(mergeBackups(b({}, { 'learnos.reports': JSON.stringify([rep(x, x === 'a' ? 1 : 2)]) }), b({}, { 'learnos.reports': JSON.stringify([rep(y, y === 'a' ? 1 : 2)]) })).local['learnos.reports']).map((r: any) => r.id)).toEqual(['a', 'b'])
  })
})

describe('a project on two devices', () => {
  const base = { id: 'p', courseId: 'c', title: 'P', steps: [{ text: 'a', done: false }, { text: 'b', done: false }], notes: '', ink: [], status: 'active', createdAt: 1, updatedAt: OLD } as any
  it('different fields and different steps both stay', () => {
    const x = editProject(editProject(base, { notes: 'found it' }, NOW - 50), { steps: [{ text: 'a', done: true }, { text: 'b', done: false }] }, NOW - 40)
    const y = editProject(editProject(base, { plan: 'first this' }, NOW - 30), { steps: [{ text: 'a', done: false }, { text: 'b', done: true }] }, NOW - 20)
    for (const p of each('projects', x, y)) { expect(p).toMatchObject({ notes: 'found it', plan: 'first this' }); expect(p.steps.map((s: any) => s.done)).toEqual([true, true]) }
  })
  it('two texts in the same field both stay, also over a project of an older version', () => {
    const y = { ...base, notes: 'theirs', updatedAt: NOW - 20 }
    for (const p of each('projects', editProject(base, { notes: 'mine' }, NOW - 50), y)) expect(p.notes.split('\n\n').sort()).toEqual(['mine', 'theirs'])
  })
  it('nothing changed: nothing to save', () => expect(editProject(base, { notes: '', plan: '' })).toBe(base))
})

describe('a lesson on two devices', () => {
  const item = (at: number, n = 0) => ({ id: `c.1.0.${at.toString(36)}.${n}`, prompt: `q${at}` })
  const pack = (items: any[], o: object = {}) => ({ id: 'c.1', title: 'T', rungs: [{ rung: 0, explanation: 'E', items }], meta: { at: OLD }, ...o })
  const p = (pk: any, fetchedAt: number) => ({ conceptId: 'c.1', courseId: 'c', pack: pk, fetchedAt })
  it('"More questions" on one stays when the other matched sources later', () => {
    for (const r of each('packs', p(pack([item(OLD), item(NOW - 50)]), NOW - 50), p(pack([item(OLD)], { matchedAt: NOW, sources: [{ id: 'S1', key: 'k' }] }), NOW))) { expect(r.pack.rungs[0].items).toHaveLength(2); expect(r.pack.sources).toHaveLength(1) }
  })
  it('after a rewrite, the steps asked for on the other device do not count for the new lesson', () => {
    const tried = (value: number[]) => ({ key: 'tried:c.1', value, updatedAt: NOW })
    const x = b({ packs: [p(pack([], { meta: { at: NOW - 50 } }), NOW - 50)], meta: [tried([0])] }), y = b({ packs: [p(pack([item(OLD)]), NOW)], meta: [tried([0, 3, 4])] })
    for (const m of [mergeBackups(x, y), mergeBackups(y, x)]) { expect((m.tables.packs[0] as any).pack.meta.at).toBe(NOW - 50); expect((m.tables.meta[0] as any).value).toEqual([0]) }
  })
})

it('topics added on three devices stand in the same order, whoever syncs first', () => {
  const k = (id: string, prev?: string) => ({ id, title: id, oneLine: '', prereqs: prev ? [prev] : [] }), base = [k('c.k')]
  const c = (concepts: any[], at: number) => ({ id: 'c', concepts, updatedAt: at, at: { '': OLD, concepts: at } })
  const all = [c([...base, k('c.t1', 'c.k')], NOW - 30), c([...base, k('c.t2', 'c.k')], NOW - 20), c([...base, k('c.t1', 'c.k'), k('c.t3', 'c.t1')], NOW - 10)]
  const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map((o) => o.map((i) => b({ courses: [all[i]] })).reduce((d, m) => mergeBackups(m, d)).tables.courses[0].concepts.map((x: any) => x.id).join())
  expect(new Set(orders)).toEqual(new Set(['c.k,c.t1,c.t2,c.t3']))
})
it('a course that could not be deleted keeps the work that waits to be saved', async () => {
  vi.spyOn(db, 'transaction').mockRejectedValue(new DOMException('full', 'QuotaExceededError'))
  await saveProgress('c.1', st({ note: 'waits' }), () => {})
  await expect(deleteCourse('c')).rejects.toThrow()
  expect(unsaved<any>('progress:c.1')?.note).toBe('waits')
})
