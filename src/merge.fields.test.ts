import { expect, it } from 'vitest'
import { TABLES } from './db.ts'
import { COURSE, EVIDENCE, META, PACK, PROJECT, ROWS, STATE } from './fields.fixture.ts'
import { mergeBackups } from './merge.ts'

const NOW = Date.now(), OLD = NOW - 90_000
const b = (tables: any): any => ({ app: 'learnos', schema: 2, exportedAt: '', tables, local: {} })
const both = (t: string, x: any, y: any) => [[x, y], [y, x]].map(([p, q]) => (mergeBackups(b({ [t]: [p] }), b({ [t]: [q] })).tables as any)[t][0])

it('every table of the database is listed', () => expect(Object.keys(ROWS).sort()).toEqual([...TABLES].sort()))
it('every kind of meta row the app writes is listed', async () => {
  const files = import.meta.glob(['./*.ts', './components/*.tsx', '!./*.test.ts', '!./*.fixture.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
  const found = Object.values(files).flatMap((s) => [...s.matchAll(/(?:meta\.put\(\{ key: |MetaRec = \{ key: |putMeta\()[`']([\w-]+:?)/g)].map((m) => m[1]))
  const known = Object.values(META).flat()
  expect(found.length).toBeGreaterThan(8)
  expect(found.filter((k) => !known.includes(k))).toEqual([])
})
// One device changed only this field, the other only another one, later.
it.each(Object.keys(COURSE).filter((f) => !['id', 'at', 'updatedAt'].includes(f)))('course: %s', (f) => {
  const base: any = { id: 'c', concepts: [{ id: 'c.1', prereqs: [] }], addedFromClass: {}, createdAt: 5, lastActiveAt: 1, updatedAt: OLD, at: { '': OLD } }
  const plain = ['lastActiveAt', 'lastConceptId', 'pendingAsks'].includes(f)
  const mine = { ...base, [f]: (COURSE as any)[f], ...(f === 'lastConceptId' ? { lastActiveAt: 2 } : {}), ...(plain ? {} : { updatedAt: NOW - 9, at: { '': OLD, [f]: NOW - 9, ...(['previous', 'rebuiltAt', 'stages', 'intent', 'title', 'query'].includes(f) ? { concepts: NOW - 9 } : {}) } }) }
  const other = { ...base, subject: f === 'subject' ? undefined : 'Other', updatedAt: NOW, at: { '': OLD, [f === 'subject' ? 'field' : 'subject']: NOW } }
  for (const r of both('courses', mine, other)) if (f === 'concepts') expect(r.concepts.map((k: any) => k.id)).toEqual(['c.1', 'c.t2']); else expect(r[f]).toEqual((COURSE as any)[f])
})
it.each(Object.keys(PROJECT).filter((f) => !['id', 'at', 'updatedAt', 'v', 'parts'].includes(f)))('project: %s', (f) => {
  const base: any = { id: 'p', courseId: 'c', steps: [{ text: 's', done: false }], notes: '', ink: [], status: 'active', createdAt: 2, updatedAt: OLD, at: { '': OLD } }
  const mine = { ...base, [f]: (PROJECT as any)[f], updatedAt: NOW - 9, at: { '': OLD, [f]: NOW - 9, step0: f === 'steps' ? NOW - 9 : OLD } }, other = { ...base, updatedAt: NOW, at: { '': OLD, other: NOW } }
  for (const r of both('projects', mine, other)) expect(r[f]).toEqual((PROJECT as any)[f])
})
it.each(Object.keys(PACK).filter((f) => f !== 'id'))('lesson: %s stays when the other device adds a step', (f) => {
  const step = (rung: number) => ({ rung, explanation: `E${rung}`, items: [{ id: `c.1.${rung}.${NOW.toString(36)}.0`, prompt: 'q' }] })
  const full: any = { ...PACK, rungs: [step(0)] }, more = { ...full, rungs: [step(0), step(1)] }
  const row = (pack: any, fetchedAt: number) => ({ conceptId: 'c.1', courseId: 'c', pack, fetchedAt })
  for (const r of [...both('packs', row(full, NOW), row(more, NOW - 9)), ...both('packs', row(full, NOW - 9), row(more, NOW))]) {
    if (f === 'rungs') expect(r.pack.rungs).toEqual(more.rungs); else if (f === 'grounded') expect(r.pack.grounded).toBeTruthy(); else expect(r.pack[f]).toEqual((PACK as any)[f])
  }
})
it.each(Object.keys(STATE))('place in a lesson: %s comes with the later one', (f) => {
  const row = (state: any, updatedAt: number) => ({ conceptId: 'c.1', courseId: 'c', state, updatedAt })
  for (const r of both('progress', row({ ...STATE }, NOW), row({ rung: 0, note: '', ink: {} }, NOW - 9))) expect(r.state[f]).toEqual((STATE as any)[f])
})
it('answers, and all kinds of meta rows', () => {
  for (const r of both('evidence', EVIDENCE, EVIDENCE)) expect(r).toEqual(EVIDENCE)
  const { aside: _aside, ...plain } = EVIDENCE
  for (const r of both('evidence', EVIDENCE, plain)) expect(r).toEqual(EVIDENCE) // set aside on one device only
  const v: Record<string, [unknown, unknown, unknown]> = { 'tried:': [[1], [2], [1, 2]], 'exam:': [{ marks: [] }, { marks: [] }, { marks: [] }], 'teach:': [null, null, { versions: [], beliefs: [], breaks: '', updatedAt: 0 }] }
  for (const [kind, keys] of Object.entries(META)) for (const k of keys) {
    const [x, y, want] = v[k] ?? (kind === 'set' ? [true, true, true] : ['old', 'new', 'new'])
    for (const r of both('meta', { key: `${k}c.1`, value: x, updatedAt: NOW - 9 }, { key: `${k}c.1`, value: y, updatedAt: NOW })) expect(r.value).toEqual(want)
  }
})
