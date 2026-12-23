// A repaired lesson keeps its questions. Real handler and real sealing, fake model.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
process.env.LEARNOS_IP_RATE = '100000'
process.env.LEARNOS_USER_CAP = '100000'
process.env.LEARNOS_KEYS_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'learnos-rf-')), 'keys.json')
const { handleApi, resetModelCache } = await import('./api.ts')
const { createFakeAI, FAKE_HEADERS } = await import('./fakeai.ts')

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
const api = (p: string, body: unknown) => new Promise<{ status: number; json: any }>((ok, no) => {
  const data = JSON.stringify(body)
  const req = http.request({ port, host: '127.0.0.1', method: 'POST', path: p, headers: { host: HOST, origin: `http://${HOST}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...FAKE_HEADERS } }, (res) => { let s = ''; res.on('data', (c) => (s += c)); res.on('end', () => ok({ status: res.statusCode ?? 0, json: JSON.parse(s) })) })
  req.on('error', no); req.end(data)
})
const ask = { title: 'Motion', intent: { subject: 'Physics', field: 'Physics', level: 'school', stage: 'school' }, concept: { id: 'c1', title: 'Speed', term: 'speed', oneLine: 'How fast something moves.' }, rungs: [0, 1], earlier: [], later: [] }

it('correcting a worked example does not cost the lesson its questions', async () => {
  const problem = 'A cart covers 12 metres in 4 seconds. How fast is it?'
  const steps = [{ do: 'Divide distance by time', why: 'speed is distance per second', expr: '12/4', result: 3, unit: 'm/s' }]
  const clean = await api('/concept', ask)
  const want = clean.json.rungs.map((r: any) => r.items.length)
  expect(Math.min(...want)).toBeGreaterThan(0)
  const before = fake.calls.filter((c) => c.kind === 'concept').length

  fake.tweak = (kind, json) => {
    // the fake AI files a repair call under 'other'
    if (kind === 'other') return { ...json, patches: [{ op: 'addWorked', rung: 1, worked: { problem, steps, answer: '3 m/s', writeAs: '3 m/s', calc: '12/4', unit: 'm/s' } }] }
    if (kind === 'concept') json.rungs[1].worked = [{ problem, steps, answer: '5 m/s', writeAs: '5 m/s', calc: '12/4', unit: 'm/s' }]
    return json
  }
  const r = await api('/concept', ask)
  expect(r.status).toBe(200)
  expect(fake.calls.some((c) => c.system.includes('You repair ONE lesson'))).toBe(true)
  expect(r.json.rungs.map((x: any) => x.items.length)).toEqual(want)
  expect(r.json.rungs[1].worked[0].answer).toBe('3 m/s')
  expect(JSON.stringify(r.json)).not.toMatch(/correctIndex|answerNumber|referenceAnswer/) // still sealed
  expect(fake.calls.filter((c) => c.kind === 'concept').length - before).toBe(before) // no extra lesson call
})
