// A save the browser refused is tried again later. Meanwhile another tab may have gone on: what it stored must not be put back.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { edited } from './notes.ts'
import { dropUnsaved, retryNow } from './saving.ts'
import { db, markCleared, openedLesson, markTried, countSteps, putTeach, replacePack, saveCourse, savePack, saveProgress } from './db.ts'

const NOW = 1_800_000_000_000, later = 60_000
let full = true
const store: Record<string, Map<string, any>> = {}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(NOW); full = true
  vi.spyOn(db, 'transaction').mockImplementation(((...a: any[]) => a[a.length - 1]()) as any)
  for (const [t, key] of [['progress', 'conceptId'], ['packs', 'conceptId'], ['meta', 'key'], ['courses', 'id'], ['tombstones', 'id']] as const) {
    const m = (store[t] = new Map()), table = db[t]
    vi.spyOn(table, 'get').mockImplementation((async (k: any) => structuredClone(m.get(Array.isArray(k) ? k[1] : k))) as any)
    vi.spyOn(table, 'put').mockImplementation((async (r: any) => { if (full) throw new DOMException('full', 'QuotaExceededError'); m.set(r[key], structuredClone(r)) }) as any)
  }
})
afterEach(() => { dropUnsaved(() => true); vi.useRealTimers(); vi.restoreAllMocks() })
// The save here is refused, another tab stores `rows` one minute later, then there is room again.
const waits = async (save: () => unknown, rows: Record<string, any>) => {
  await save()
  vi.setSystemTime(NOW + later)
  for (const [t, r] of Object.entries(rows)) store[t].set(r.conceptId ?? r.key ?? r.id, r)
  vi.setSystemTime(NOW + 2 * later); full = false
  await retryNow()
}
const quiet = () => {}
const item = (at: number, n = 0) => ({ id: `c.1.0.${at.toString(36)}.${n}`, prompt: `q${at}.${n}` })
const pack = (o: any = {}) => ({ id: 'c.1', title: 'T', rungs: [{ rung: 0, explanation: 'E', items: [item(NOW - 9)] }], meta: { at: NOW - 9 }, ...o }) as any
const packRow = (p: any, fetchedAt = NOW + later) => ({ packs: { conceptId: 'c.1', courseId: 'c', pack: p, fetchedAt } })

it('a place saved elsewhere meanwhile stays', async () => {
  await waits(() => saveProgress('c.1', { rung: 1 } as any, quiet), { progress: { conceptId: 'c.1', courseId: 'c', state: { rung: 4 }, updatedAt: NOW + later } })
  expect(store.progress.get('c.1')).toMatchObject({ state: { rung: 4 }, updatedAt: NOW + later })
})
it('a place whose time lies in the future comes from a wrong clock and is replaced', async () => {
  await waits(() => saveProgress('c.1', { rung: 1 } as any, quiet), { progress: { conceptId: 'c.1', courseId: 'c', state: { rung: 4 }, updatedAt: NOW + 99 * later } })
  expect(store.progress.get('c.1').state.rung).toBe(1)
})
it('the notes and drawings of both tabs stay', async () => {
  const s = (o: object) => ({ rung: 1, guess: '', answerDraft: '', ...o }) as any, line = (n: number) => ({ w: 1, pts: [[n, n]] as [number, number][] })
  await waits(() => saveProgress('c.1', s({ note: 'mine', noteV: edited(undefined, '', 'one'), ink: { a: [line(1)] }, inkV: edited(undefined, {}, 'one') }), quiet),
    { progress: { conceptId: 'c.1', courseId: 'c', updatedAt: NOW + later, state: s({ rung: 4, note: 'theirs', noteV: edited(undefined, '', 'two'), ink: { b: [line(2)] }, inkV: edited(undefined, {}, 'two') }) } })
  const got = store.progress.get('c.1').state
  expect(got.rung).toBe(4); expect(got.note.split('\n\n').sort()).toEqual(['mine', 'theirs']); expect(Object.keys(got.ink).sort()).toEqual(['a', 'b'])
})
it('a lesson: questions and steps added elsewhere meanwhile stay, and so do the ones that waited', async () => {
  const mine = pack({ rungs: [{ rung: 0, explanation: 'E', items: [item(NOW - 9), item(NOW)] }] })
  await waits(() => savePack(mine), packRow(pack({ rungs: [{ rung: 0, explanation: 'E', items: [item(NOW - 9), item(NOW + 5)] }, { rung: 1, explanation: 'F', items: [] }] })))
  const got = store.packs.get('c.1').pack
  expect(got.rungs.map((r: any) => r.rung)).toEqual([0, 1]); expect(got.rungs[0].items.map((i: any) => i.prompt)).toEqual([item(NOW - 9), item(NOW), item(NOW + 5)].map((i) => i.prompt))
})
it('a lesson rewritten elsewhere meanwhile is not replaced by the older one, nor are its steps', async () => {
  const fresh = pack({ meta: { at: NOW + later }, rungs: [{ rung: 0, explanation: 'NEW', items: [] }] })
  await waits(() => Promise.all([savePack(pack()), markTried('c.1', [3, 4], NOW - 9)]), { ...packRow(fresh), meta: { key: 'tried:c.1', value: [0], updatedAt: NOW + later } })
  expect(store.packs.get('c.1').pack).toEqual(fresh); expect(store.meta.get('tried:c.1').value).toEqual([0])
})
it('a rewrite that waited is not lost to a small change of the old lesson', async () => {
  const fresh = pack({ meta: { at: NOW }, rungs: [{ rung: 0, explanation: 'NEW', items: [] }] })
  await waits(() => replacePack(fresh, [0]), { ...packRow(pack({ matchedAt: NOW + later })), meta: { key: 'tried:c.1', value: [0, 1, 2], updatedAt: NOW } })
  expect(store.packs.get('c.1').pack.rungs[0].explanation).toBe('NEW'); expect(store.meta.get('tried:c.1').value).toEqual([0])
})
it('a change of the rewritten lesson, made while the rewrite still waits, does not bring the old steps back', async () => {
  const fresh = pack({ meta: { at: NOW }, rungs: [{ rung: 0, explanation: 'NEW', items: [] }] })
  await waits(async () => { await replacePack(fresh, [0]); await savePack({ ...fresh, matchedAt: NOW }) }, { ...packRow(pack(), NOW - 5), meta: { key: 'tried:c.1', value: [0, 1, 2], updatedAt: NOW - 5 } })
  expect(store.packs.get('c.1').pack.rungs[0].explanation).toBe('NEW'); expect(store.meta.get('tried:c.1').value).toEqual([0])
})
it('tried: the longer list of another tab keeps its steps', async () => {
  await waits(() => markTried('c.1', [1, 2]), { meta: { key: 'tried:c.1', value: [0, 5, 6], updatedAt: NOW + later } })
  expect(store.meta.get('tried:c.1').value).toEqual([0, 1, 2, 5, 6])
})
it('tried: steps that waited for an older lesson do not count for the newer one', async () => {
  await waits(async () => { await markTried('c.1', [1, 2], 100); full = false; await markTried('c.1', [0], 200) }, {})
  expect(store.meta.get('tried:c.1').value).toEqual([0])
})
it('tried: steps that waited for the same lesson are all kept', async () => {
  await waits(async () => { await markTried('c.2', [1, 2], 100); full = false; await markTried('c.2', [0], 100) }, {})
  expect(store.meta.get('tried:c.2').value).toEqual([0, 1, 2])
})
it('teach: the explanations of both tabs stay', async () => {
  const t = (text: string, at: number) => ({ versions: [{ rung: 0, method: '', text, at, why: '', from: 'lesson' as const }], beliefs: [text], breaks: '', updatedAt: at })
  await waits(() => putTeach('c.1', t('mine', NOW)), { meta: { key: 'teach:c.1', value: t('theirs', NOW + later), updatedAt: NOW + later } })
  const got = store.meta.get('teach:c.1').value
  expect(got.versions.map((v: any) => v.text)).toEqual(['mine', 'theirs']); expect(got.beliefs).toEqual(['theirs'])
})
it('steps: the mark is stored with the time it was made', async () => {
  await waits(() => countSteps('late.1'), {})
  expect(store.meta.get('steps:late.1')).toEqual({ key: 'steps:late.1', value: true, updatedAt: NOW })
})
it('a course: a field changed elsewhere meanwhile stays, the others are written', async () => {
  const base = { id: 'c', title: 'Old', depth: 'basic', concepts: [{ id: 'c.1' }], updatedAt: NOW - 9, at: { '': NOW - 9 } } as any
  store.courses.set('c', base)
  await waits(() => saveCourse({ ...base, title: 'Mine', examDate: '2027-02-01', concepts: [...base.concepts, { id: 'c.2' }] }, base, quiet),
    { courses: { ...base, title: 'Theirs', concepts: [...base.concepts, { id: 'c.3' }], updatedAt: NOW + later, at: { '': NOW - 9, title: NOW + later, concepts: NOW + later } } })
  const got = store.courses.get('c')
  expect(got.title).toBe('Theirs'); expect(got.examDate).toBe('2027-02-01'); expect(got.concepts.map((k: any) => k.id).sort()).toEqual(['c.1', 'c.2', 'c.3'])
})
it('nothing is written for a course that was deleted elsewhere meanwhile', async () => {
  const base = { id: 'c', title: 'Old', concepts: [] } as any
  await waits(() => Promise.all([saveProgress('c.1', { rung: 1 } as any, quiet), savePack(pack()), markCleared('c.1'), putTeach('c.1', { versions: [], beliefs: [], breaks: '', updatedAt: 1 }), saveCourse({ ...base, title: 'X' }, base, quiet)]),
    { tombstones: { kind: 'course', id: 'c', deletedAt: NOW + later } })
  for (const t of ['progress', 'packs', 'meta', 'courses']) expect([...store[t].keys()]).toEqual([])
})

it('the app reopening the lesson after a reload writes nothing; another lesson, or the same one later, does', async () => {
  full = false
  vi.spyOn(db.courses, 'update').mockImplementation((async (id: any, x: any) => { store.courses.set(id, { ...store.courses.get(id), ...x }) }) as any)
  store.courses.set('c', { id: 'c', lastActiveAt: 1 }); store.courses.set('d', { id: 'd', lastActiveAt: 1 })
  const times = () => [store.courses.get('c').lastActiveAt - NOW, store.courses.get('d').lastActiveAt - NOW, store.meta.get('cursor').value.conceptId]
  const open = async (min: number, course: string, lesson: string) => { vi.setSystemTime(NOW + min * 60_000); await openedLesson(course, lesson); return times() }
  await openedLesson('c', 'c.1')
  expect(await open(1, 'c', 'c.1')).toEqual([0, 1 - NOW, 'c.1'])
  expect(await open(2, 'd', 'd.1')).toEqual([0, 120_000, 'd.1'])
  expect(await open(3, 'c', 'c.1')).toEqual([180_000, 120_000, 'c.1']) // back again: the course opened last comes first
  expect(await open(20, 'c', 'c.1')).toEqual([1_200_000, 120_000, 'c.1'])
})
