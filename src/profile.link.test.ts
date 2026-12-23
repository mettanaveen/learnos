import { beforeEach, describe, expect, it, vi } from 'vitest'

const store: Record<string, string> = {}
vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null })
const rows = { courses: [{ id: 'a', title: 'Calculus', subject: 'Maths', concepts: [{ id: 'a.x', title: 'Derivatives' }] }, { id: 'b', title: 'Mechanics', subject: 'Maths', concepts: [{ id: 'b.y', title: 'Speed' }] }], evidence: [], progress: [{ conceptId: 'a.x', updatedAt: 1, state: { diag: { pattern: 'Mixes up the sign' } } }] }
vi.mock('./db.ts', () => ({ courseIdOf: (id: string) => id.split('.')[0], db: Object.fromEntries(['courses', 'evidence', 'progress'].map((k) => [k, { toArray: async () => (rows as any)[k] }])) }))
const { loadProfile } = await import('./profile.ts')

describe('"Link new lessons to what I already learned"', () => {
  beforeEach(() => { delete store['learnos.link'] })
  it('on: the notes are read', async () => expect((await loadProfile('b.y'))?.patterns).toEqual(['Mixes up the sign']))
  it('off: nothing about earlier learning is sent', async () => { store['learnos.link'] = '0'; expect(await loadProfile('b.y')).toBeUndefined() })
})
