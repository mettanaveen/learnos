import { expect, it, vi } from 'vitest'
import { addEvidence, db } from './db.ts'
import { rungMastered, rungPassed } from './engine/depth.ts'
import type { Evidence } from './types.ts'

const H = 3600_000, T0 = 1_700_000_000_000
const ev = (n: number, o: Partial<Evidence> = {}): Evidence => ({ itemId: `i${n}`, conceptId: 'c.a', rung: 0, kind: (['core', 'transfer', 'why'] as const)[n % 3], correct: true, hintsUsed: 0, session: 's', at: T0 + n, answer: 'x', ms: 900, ...o })

it('the same question is stored again only when it comes back a day later, and never counts twice', async () => {
  const rows: Evidence[] = []
  const list = (l: Evidence[]) => ({ filter: (f: (e: Evidence) => boolean) => list(l.filter(f)), count: async () => l.length, toArray: async () => l })
  vi.spyOn(db, 'transaction').mockImplementation(((...a: any[]) => a.at(-1)()) as any)
  vi.spyOn(db.evidence, 'where').mockReturnValue({ equals: (id: string) => list(rows.filter((r) => r.conceptId === id)) } as any)
  vi.spyOn(db.evidence, 'add').mockImplementation(((r: Evidence) => Promise.resolve(rows.push(r))) as any)
  vi.spyOn(db.meta, 'put').mockResolvedValue('' as any)
  await addEvidence(ev(0)); await addEvidence(ev(1))
  expect(await addEvidence(ev(0, { at: T0 + 2 * H }))).toBeUndefined() // a second tab, or a replay
  expect(await addEvidence(ev(0, { at: T0 - 24 * H }))).toBeUndefined() // a clock set back
  expect(await addEvidence(ev(0, { at: T0 + 30 * H, source: 'testout' }))).toBeUndefined()
  expect(await addEvidence(ev(0, { at: T0 + 21 * H, session: 's2' }))).toBeDefined()
  expect(await addEvidence(ev(0, { at: T0 + 22 * H, session: 's2' }))).toBeUndefined()
  expect(rows).toHaveLength(3)
  expect(rungPassed(rows, 'c.a', 0)).toBe(false) // two different questions, not three
  await addEvidence(ev(2))
  expect(rungPassed(rows, 'c.a', 0)).toBe(true)
  expect(rungMastered(rows, 'c.a', 0)).toBe(false) // the repeat is no proof on a second day
})
