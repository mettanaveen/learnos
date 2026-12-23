import { beforeEach, expect, it, vi } from 'vitest'
import { db, getResume, putResume } from './db.ts'

const rows = new Map<string, any>() // the meta table, in memory
beforeEach(() => {
  rows.clear()
  vi.spyOn(db.meta, 'get').mockImplementation((async (k: string) => rows.get(k)) as any)
  vi.spyOn(db.meta, 'put').mockImplementation((async (r: any) => { rows.set(r.key, r) }) as any)
})

it('keeps the time the learner arrived, not the time the write ran', async () => {
  const at = Date.now() - 5000
  await putResume({ courseId: 'c', at })
  expect((await getResume())?.at).toBe(at)
})
it('a slow write for the page just left never replaces the page they are on', async () => {
  const at = Date.now() - 5000
  await putResume({ courseId: 'c', at: at + 40 })
  await putResume({ courseId: 'c', conceptId: 'c.1', at })
  expect(await getResume()).toEqual({ courseId: 'c', at: at + 40 })
})
it('a saved time in the future (a wrong clock) does not block new places', async () => {
  await putResume({ courseId: 'old', at: Date.now() + 864e5 })
  await putResume({ courseId: 'new' })
  expect((await getResume())?.courseId).toBe('new')
})
