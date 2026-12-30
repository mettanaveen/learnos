// Questions for a lesson that is already held (More questions, or a study pack) need no explanation in the reply.
import { afterEach, expect, it, vi } from 'vitest'
import { getConcept } from './api.ts'

afterEach(() => vi.unstubAllGlobals())
const intent = { level: 'x', stage: 'high' as const, subject: 's', region: 'r', topic: 't', goal: 'g' }
const topic = { id: 'c.1', title: 'T', oneLine: '', prereqs: [] }
const reply = { rungs: [{ rung: 0, items: [{ kind: 'core', type: 'mcq', keyId: 'k', prompt: 'Q?', options: ['a', 'b'] }] }] }
const taught = { rung: 0, explanation: 'E', terms: [], figures: [], formulas: [], misconceptions: [], itemTypes: [] }

it('sends no excerpts of the learner’s own files with a taught lesson', async () => {
  let body: any
  vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => { body = JSON.parse(String(init.body)); return new Response(JSON.stringify(reply)) }))
  const localExtracts = [{ file: 'mine.pdf', text: 'private' }]
  await getConcept(intent, 'C', topic, [], [0], [], undefined, undefined, undefined, undefined, undefined, taught, { localExtracts })
  expect(body.localExtracts).toBeUndefined()
  await getConcept(intent, 'C', topic, [], [0], [], undefined, undefined, undefined, undefined, undefined, undefined, { localExtracts }).catch(() => {}) // this reply has no explanation: only what was sent matters here
  expect(body.localExtracts).toHaveLength(1)
})

it('keeps the questions of a reply that has no explanation', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(reply))))
  const p = await getConcept(intent, 'C', topic, [], [0], [], undefined, undefined, undefined, undefined, undefined, taught, { localExtracts: [] })
  expect(p.rungs[0].items.map((i) => i.prompt)).toEqual(['Q?'])
})
