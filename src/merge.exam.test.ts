import { describe, expect, it } from 'vitest'
import { mergeExam, parseExam, type Mark } from './engine/examEvidence.ts'
import { mergeBackups } from './merge.ts'

const T = Date.now() - 1000
const mark = (at: number, o: Partial<Mark> = {}): Mark => ({ conceptId: 'c.a', at, rung: 0, kind: 'transfer', format: 'mcq', ok: true, prompt: 'q' + at, outcomes: [], ...o })
const row = (value: unknown, updatedAt: number, key = 'exam:c') => ({ key, value, updatedAt })
const b = (tables: any) => ({ app: 'learnos' as const, schema: 2, exportedAt: '', tables, local: {} })
const merged = (x: any, y: any) => mergeBackups(b({ meta: [x] }), b({ meta: [y] })).tables.meta[0] as any

describe('practice exam results on two devices', () => {
  it('keeps the results of both, oldest first and each once, whichever side merges', () => {
    const x = row({ marks: [mark(1), mark(3)] }, 3), y = row({ marks: [mark(1), mark(2)] }, 2)
    for (const m of [merged(x, y), merged(y, x)]) expect(m.value.marks.map((k: Mark) => k.at)).toEqual([1, 2, 3])
  })
  it('results cleared on one device do not come back from the other; later ones stay', () => {
    const cleared = row({ marks: [], clearedAt: 2 }, 5), stale = row({ marks: [mark(1), mark(2), mark(4)] }, 4)
    for (const m of [merged(cleared, stale), merged(stale, cleared)]) expect(m.value).toEqual({ marks: [mark(4)], clearedAt: 2 })
  })
  it('keeps the newest 100 and survives damaged values', () => {
    const many = Array.from({ length: 90 }, (_, i) => mark(i + 1)), more = Array.from({ length: 90 }, (_, i) => mark(i + 201))
    const all = mergeExam({ marks: many }, { marks: more }).marks
    expect(all).toHaveLength(100)
    expect(all.at(-1)!.at).toBe(290)
    for (const bad of [null, undefined, 5, 'x', [], { marks: 'no' }, { marks: [null, 3, { prompt: 'x' }] }]) expect(parseExam(bad)).toEqual({ marks: [] })
  })
  it('go when their course is deleted on the other device, and only then', () => {
    const mine = b({ courses: [{ id: 'c', updatedAt: T }], meta: [row({ marks: [mark(1)] }, T), row({ marks: [mark(1)] }, T, 'exam:cc')] })
    const m = mergeBackups(mine, b({ tombstones: [{ kind: 'course', id: 'c', deletedAt: T + 100 }] }))
    expect(m.tables.meta.map((r: any) => r.key)).toEqual(['exam:cc'])
  })
})
it('"Working toward": the newer text wins, on either side', () => {
  const old = row('GATE', 1, 'aim'), now = row('A portfolio', 2, 'aim')
  for (const m of [merged(old, now), merged(now, old)]) expect(m.value).toBe('A portfolio')
})
