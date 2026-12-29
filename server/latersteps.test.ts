// The app asks for the later steps of a topic alone. What the learner read in its earlier steps, and in the topics before, counts as taught; a word nobody taught does not.
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
process.env.LEARNOS_IP_RATE = '100000'
process.env.LEARNOS_USER_CAP = '100000'
const { handleApi, resetModelCache } = await import('./api.ts')
const { createFakeAI, FAKE_HEADERS } = await import('./fakeai.ts')
const { knownBefore } = await import('../src/engine/taught.ts')

const HOST = 'localhost:5173'
let srv: http.Server, port = 0
let fake: ReturnType<typeof createFakeAI>
beforeAll(async () => { srv = http.createServer((q, r) => { void handleApi(q, r, { hosted: true, allowed: [HOST] }) }); await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); port = (srv.address() as AddressInfo).port })
afterAll(() => { srv.close() })
beforeEach(() => {
  fake = createFakeAI()
  vi.stubGlobal('fetch', ((url: any, init: any) => fake.fetch(String(url), init)) as typeof fetch)
  resetModelCache()
  for (const m of ['log', 'error', 'warn'] as const) vi.spyOn(console, m).mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
const api = (path: string, body: unknown) => new Promise<{ status: number; json: any }>((ok, no) => {
  const data = JSON.stringify(body)
  const req = http.request({ port, host: '127.0.0.1', method: 'POST', path, headers: { host: HOST, origin: `http://${HOST}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...FAKE_HEADERS } }, (res) => { let s = ''; res.on('data', (c) => (s += c)); res.on('end', () => ok({ status: res.statusCode ?? 0, json: s ? JSON.parse(s) : {} })) })
  req.on('error', no); req.end(data)
})

const mcq = (prompt: string, options: string[]) => ({ kind: 'core', type: 'mcq', skill: 'apply', prompt, options, correctIndex: 0, optionWhy: ['', 'a', 'b', 'c'], referenceAnswer: options[0], basedOn: 'What it is', hints: ['a', 'b', 'c'], afterwards: 'Less current flows, so it takes longer.' })
const Q = 'Why does a larger resistor make the capacitor in the flash fill more slowly?'
const step1 = { rung: 1, label: 'Name', predict: 'What stores the charge?', why: 'A flash needs it.', explanation: 'A capacitor is a part that stores electric charge on two plates. A resistor is a part that slows the flow of charge. Later you will meet an oscilloscope.', example: 'A camera flash.', terms: [{ term: 'capacitor', plain: 'a part that stores electric charge on two plates' }], items: [mcq('Which part stores the charge in the flash?', ['the part with two plates', 'the lamp', 'the button', 'the case'])] }
const step3 = (...more: object[]) => ({ rung: 3, label: 'Apply', predict: 'What changes the time?', why: 'The flash must be ready.', explanation: 'A larger resistor lets less charge through each second, so the flash takes longer to fill. With a smaller resistor more charge arrives each second and the flash is ready sooner.', example: 'A camera flash.', terms: [], items: [mcq(Q, ['Less charge arrives each second', 'More charge arrives each second', 'The flash gets lighter', 'The lamp gets warmer']), ...more] })
const SCOPE = mcq('What does the oscilloscope show while the flash fills?', ['The charge rising more slowly', 'The lamp', 'The case', 'The button'])
const later = ['Oscilloscope']
const ask = async (rungs: any[], extra: object = {}) => {
  fake.tweak = (kind, json) => (kind === 'concept' ? { ...json, title: 'Charging a capacitor', rungs } : json)
  const r = await api('/concept', { title: 'Circuits', intent: { stage: 'high' }, concept: { id: 'c1.a', title: 'Charging a capacitor', oneLine: 'x', term: 'capacitor' }, earlier: [], rungs: rungs.map((x) => x.rung), alreadyAsked: [], later, ...extra })
  expect(r.status).toBeLessThan(503)
  return (r.json.rungs?.at(-1)?.items ?? []).map((i: any) => i.prompt)
}
const read = (r: any) => ({ id: 'c1.a', rungs: [{ ...r, items: [] }] }) as any

it('a question that uses the topic\'s own word is kept when steps 1 and 3 are written together', async () => {
  expect(await ask([step1, step3()])).toContain(Q)
})
it('it is kept when step 3 is asked for alone, as the app does', async () => {
  const known = knownBefore(read(step1), 3, [])
  expect(await ask([step3()], { read: known.read })).toContain(Q)
  expect(await ask([step3()], { earlierTerms: known.terms })).toContain(Q)
})
it('a word that no step and no topic taught still drops the question', async () => {
  expect(await ask([step3(SCOPE)])).not.toContain(Q)
  const known = knownBefore(read(step1), 3, []) // step 1 only mentions the oscilloscope of a later topic
  const got = await ask([step3(SCOPE)], { read: known.read, earlierTerms: known.terms })
  expect(got).toContain(Q); expect(got).not.toContain(SCOPE.prompt)
})
it('what the learner read is only for the check: it never reaches the writer', async () => {
  await ask([step3()], { read: 'UNIQUE-TEXT-OF-STEP-ONE capacitor' })
  expect(fake.calls.length).toBeGreaterThan(0)
  for (const c of fake.calls) expect(c.system + c.user).not.toContain('UNIQUE-TEXT')
})
it('a long course: the words of this topic and the nearest topics come first, whatever has to be left out', async () => {
  const topics = Array.from({ length: 15 }, (_, i) => ({ id: `c1.${i}`, rungs: [{ rung: 0, explanation: '', terms: Array.from({ length: 5 }, (_, j) => ({ term: `word${i}x${j}`, plain: '' })) }] }) as any)
  const { terms } = knownBefore(read(step1), 3, topics)
  expect(terms).toHaveLength(40)
  expect(terms[0]).toBe('capacitor'); expect(terms.slice(1, 6)).toEqual([0, 1, 2, 3, 4].map((j) => `word14x${j}`)); expect(terms).not.toContain('word0x0')
})
