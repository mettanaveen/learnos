// A refused key, a used-up day and an empty account must be named as such, and must not be asked again. The providers are stand-ins.
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
process.env.LEARNOS_IP_RATE = '100000'
process.env.LEARNOS_USER_CAP = '100000'
process.env.LEARNOS_KEYS_FILE = path.join(os.tmpdir(), `learnos-refusals-${process.pid}.json`)
process.env.LEARNOS_DATA_DIR = path.join(os.tmpdir(), `learnos-refusals-${process.pid}`)
const { handleApi, resetModelCache, limitOf, openrouterCall } = await import('./api.ts') as any
const { goodReply } = await import('./fakeai.ts')

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | 'ok'
type Call = { host: string; model: string; key: string; body: any }
let calls: Call[] = []
let rule: (c: Call) => Reply = () => 'ok'
let lists: Record<string, unknown> = {} // model lists by host; none: the listing fails
const realFetch = globalThis.fetch
const HOST = 'localhost:8787'
let srv: http.Server, port = 0
const SECRET = 'PROVIDER-TEXT-MUST-STAY-HERE'
const K = { gemini: 'AIzaFAKEKEY0123456789gggg', gemini2: 'AIzaFAKEKEY0123456789hhhh', openrouter: 'sk-or-v1-FAKEKEY0123456789oooo', groq: 'gsk_FAKEKEY0123456789qqqq', nvidia: 'nvapi-FAKEKEY0123456789nnnn' }
const lines: string[] = []

beforeAll(async () => {
  srv = http.createServer((q, r) => { void handleApi(q, r, { hosted: true, allowed: [HOST] }) })
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); port = (srv.address() as AddressInfo).port
  vi.spyOn(console, 'log').mockImplementation((s) => { lines.push(String(s)) })
})
afterAll(() => { srv.close(); globalThis.fetch = realFetch; vi.restoreAllMocks() })
beforeEach(() => {
  resetModelCache(); calls = []; rule = () => 'ok'; lists = {}; lines.length = 0
  globalThis.fetch = (async (url: string, init: any) => {
    const u = new URL(String(url))
    if (init?.method !== 'POST') return lists[u.host] ? new Response(JSON.stringify(lists[u.host])) : new Response('no', { status: 401 })
    const gem = u.host.startsWith('generativelanguage'), b = JSON.parse(init.body), h = init.headers
    const c: Call = { host: u.host, model: gem ? /models\/(.+):/.exec(u.pathname)![1] : b.model, key: gem ? h['x-goog-api-key'] : String(h.authorization).slice(7), body: b }
    if (!String(init.body).includes('Course: ')) calls.push(c) // the plan itself, not the small optional look-up before it
    const r = rule(c)
    if (r !== 'ok') return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {}), { status: r.status, headers: r.headers })
    const [sys, user] = gem ? [b.systemInstruction.parts[0].text, b.contents[0].parts[0].text] : b.messages.map((m: any) => m.content)
    const text = JSON.stringify(goodReply(sys, user).json)
    return new Response(JSON.stringify(gem ? { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] } : { choices: [{ message: { content: text }, finish_reason: 'stop' }] }))
  }) as any
})

const post = (p: string, body: unknown, headers: Record<string, string>) => new Promise<{ status: number; text: string; json: any }>((ok, no) => {
  const s = JSON.stringify(body)
  const req = http.request({ agent: false, port, host: '127.0.0.1', method: 'POST', path: p, headers: { host: HOST, origin: `http://${HOST}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(s), ...headers } }, (r) => { let t = ''; r.on('data', (c) => (t += c)); r.on('end', () => ok({ status: r.statusCode ?? 0, text: t, json: JSON.parse(t) })) })
  req.on('error', no); req.end(s)
})
// Every reply is checked for the provider's own words and the keys, in the answer and in the log.
const ask = async (headers: Record<string, string>) => {
  const r = await post('/outline', { query: 'Calculus: derivatives for first-year undergraduates' }, headers)
  for (const s of [SECRET, ...Object.values(K)]) { expect(r.text).not.toContain(s); expect(lines.join('\n')).not.toContain(s) }
  return r
}
const or = (model = 'v/one:free') => ({ 'x-learnos-openrouter': K.openrouter, 'x-learnos-openrouter-model': model })
const GEM = { 'x-learnos-gemini': K.gemini }
const GROQ = { 'x-learnos-groq': K.groq, 'x-learnos-groq-model': 'openai/gpt-oss-20b' }
const NV = { 'x-learnos-nvidia': K.nvidia, 'x-learnos-nvidia-model': 'nvidia/some-model' }
const OR_LIST = { data: ['a/one:free', 'b/two:free', 'c/three:free', 'd/four:free', 'e/five:free', 'f/six:free'].map((id, i) => ({ id, context_length: 128000, created: i })) }
const GEM_LIST = { models: ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-pro-latest'].map((n) => ({ name: 'models/' + n, inputTokenLimit: 1_000_000, outputTokenLimit: 65536, supportedGenerationMethods: ['generateContent'] })) }
const GEM_HOST = 'generativelanguage.googleapis.com'

const badGemini = { status: 400, body: { error: { code: 400, message: `API key not valid. Please pass a valid API key. ${SECRET}`, status: 'INVALID_ARGUMENT', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID', domain: 'googleapis.com' }] } } }
const gem429 = (quotaId: string) => ({ status: 429, body: { error: { code: 429, message: `You exceeded your current quota, please check your plan and billing details. ${SECRET} ${'x'.repeat(400)}`, status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId }] }, { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '31s' }] } } })
const gemDay = gem429('GenerateRequestsPerDayPerProjectPerModel-FreeTier'), gemMinute = gem429('GenerateRequestsPerMinutePerProjectPerModel-FreeTier')
const orDay = (reset?: number) => ({ status: 429, body: { error: { message: `Rate limit exceeded: free-models-per-day. ${SECRET}`, code: 429 } }, headers: reset ? { 'x-ratelimit-reset': String(reset) } : undefined })
const groqDay = (after?: string) => ({ status: 429, body: { error: { message: `Rate limit reached for model x in organization ${SECRET} service tier on_demand on tokens per day (TPD): Limit 200000, Used 199000, Requested 7464. Please try again in 50m2s.`, type: 'tokens', code: 'rate_limit_exceeded' } }, headers: after ? { 'retry-after': after } : undefined })

describe('a refused key', () => {
  it('Gemini: names the key, asks once, and does not read the refusal as "no thinking setting"', async () => {
    rule = () => badGemini
    const r = await ask(GEM)
    expect(r.json).toEqual({ code: 'KEY_REFUSED', error: 'Your Gemini key was refused. It may be mistyped or expired. Replace it in Settings.' })
    expect(calls).toHaveLength(1)
    calls = []; rule = () => 'ok'
    expect((await ask(GEM)).status).toBe(200)
    expect(calls[0].body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 })
  })
  it('Gemini: a blocked key (403) is named too', async () => {
    rule = () => ({ status: 403, body: { error: { code: 403, message: SECRET, status: 'PERMISSION_DENIED' } } })
    expect((await ask(GEM)).json).toMatchObject({ code: 'KEY_REFUSED', error: expect.stringContaining('Your Gemini key was refused.') })
    expect(calls).toHaveLength(1)
  })
  it('Gemini: another 400 does not switch the thinking setting off for good', async () => {
    lists[GEM_HOST] = GEM_LIST
    rule = () => ({ status: 400, body: { error: { message: 'User location is not supported' } } })
    expect((await ask(GEM)).json.code).toBe('LLM_ERROR')
    calls = []; rule = () => 'ok'
    await ask(GEM)
    expect(calls[0].body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 })
  })
  it('Gemini: a second key still answers when the first is refused', async () => {
    rule = (c) => (c.key === K.gemini ? badGemini : 'ok')
    expect((await ask({ 'x-learnos-gemini': `${K.gemini},${K.gemini2}` })).status).toBe(200)
  })
  it('OpenRouter: one call, not one for each of six models', async () => {
    lists['openrouter.ai'] = OR_LIST
    rule = () => ({ status: 401, body: { error: { message: SECRET, code: 401 } } })
    expect((await ask(or('auto'))).json).toEqual({ code: 'KEY_REFUSED', error: 'Your OpenRouter key was refused. It may be mistyped or expired. Replace it in Settings.' })
    expect(calls).toHaveLength(1)
  })
  it.each([['Groq', GROQ], ['Groq', { 'x-learnos-groq': K.groq }], ['NVIDIA', NV]])('%s: named, also when the model list is refused', async (name, h) => {
    rule = () => ({ status: 401, body: { error: { message: SECRET } } })
    expect((await ask(h as any)).json).toMatchObject({ code: 'KEY_REFUSED', error: expect.stringContaining(`Your ${name} key was refused.`) })
    expect(calls).toHaveLength(1)
  })
  it('Groq 403 is about the model, so the key is not blamed', async () => {
    rule = () => ({ status: 403, body: { error: { message: SECRET } } })
    expect((await ask(GROQ)).json.code).toBe('LLM_ERROR')
  })
  it('another provider with a good key still answers, and its passing problem hides nothing', async () => {
    rule = (c) => (c.host === GEM_HOST ? badGemini : 'ok')
    expect((await ask({ ...GEM, ...or() })).status).toBe(200)
    rule = (c) => (c.host === GEM_HOST ? badGemini : { status: 500, body: SECRET })
    expect((await ask({ ...GEM, ...or() })).json.error).toContain('Your Gemini key was refused.')
  })
})

describe('the limit for today is used up', () => {
  it('OpenRouter: one call for each press, no repeat, and the reset time from the header', async () => {
    lists['openrouter.ai'] = OR_LIST
    rule = () => orDay(Date.now() + 5 * 3600_000)
    const t0 = Date.now(), r = await ask(or('auto'))
    expect(r.json).toEqual({ code: 'QUOTA', error: "Today's free OpenRouter limit is used up. It resets in about 5 hours. To go on now, add a key from another provider in Settings." })
    expect(calls).toHaveLength(1)
    expect(Date.now() - t0).toBeLessThan(3500)
  })
  it('OpenRouter: a model that is not free is still tried', async () => {
    rule = (c) => (c.model.endsWith(':free') ? orDay() : 'ok')
    await openrouterCall({ OPENROUTER_API_KEY: K.openrouter, OPENROUTER_MODEL: 'v/one:free,v/two:free,v/paid' }, 's', 'u', 'fast')
    expect(calls.map((c) => c.model)).toEqual(['v/one:free', 'v/paid'])
  })
  it('Groq: tokens per day, with the wait from retry-after', async () => {
    rule = () => groqDay('3002')
    expect((await ask(GROQ)).json).toEqual({ code: 'QUOTA', error: "Today's Groq limit is used up. It resets in about 50 minutes. To go on now, add a key from another provider in Settings." })
    expect(calls).toHaveLength(1)
  })
  it('without a reset time it does not invent one', async () => {
    rule = () => groqDay()
    expect((await ask(GROQ)).json.error).toContain('Try again tomorrow.')
  })
  it('Gemini: the daily limit is told apart from the one per minute', async () => {
    lists[GEM_HOST] = GEM_LIST
    rule = () => gemDay
    const day = await ask(GEM)
    expect(day.json.code).toBe('QUOTA')
    expect(day.json.error).toMatch(/^Today's free Gemini limit is used up\. It resets in about .+\. To go on now, add a key from another provider in Settings\.$/)
    resetModelCache(); rule = (c) => (/lite/.test(c.model) ? gemMinute : gemDay)
    expect((await ask(GEM)).json.error).toContain('resets in about a minute')
  })
  it('a plain limit per minute is still asked again once', async () => {
    let n = 0
    rule = () => (n++ ? 'ok' : { status: 429, body: { error: { message: 'Rate limit exceeded: free-models-per-min.' } } })
    expect((await ask(or('v/one:free'))).status).toBe(200)
  }, 15000)
  it('a wait of many minutes is said and not asked again', async () => {
    rule = () => ({ status: 429, body: {}, headers: { 'retry-after': '900' } })
    expect((await ask(GROQ)).json).toEqual({ code: 'RATE', error: 'Groq is limiting this key. Try again in about 15 minutes.' })
    expect(calls).toHaveLength(1)
  })
})

it('OpenRouter without credit says so', async () => {
  rule = () => ({ status: 402, body: { error: { message: SECRET, code: 402 } } })
  expect((await ask(or('v/paid'))).json).toEqual({ code: 'NO_CREDIT', error: 'Your OpenRouter account has too little credit for this. Add credit there, or choose another model or provider in Settings.' })
})

it('reads a limit reply: day or not, and seconds until it resets', () => {
  const at = Date.UTC(2026, 11, 23, 12)
  const h = (o: Record<string, string>) => new Headers(o)
  expect(limitOf('openrouter', h({}), JSON.stringify({ error: { message: 'free-models-per-day', metadata: { headers: { 'X-RateLimit-Reset': String(at + 60_000) } } } }), at)).toEqual({ day: true, wait: 60 })
  expect(limitOf('openrouter', h({ 'x-ratelimit-reset': '5' }), 'per-min', at)).toEqual({ day: false, wait: undefined }) // not a time in milliseconds
  expect(limitOf('gemini', h({}), JSON.stringify(gemDay.body), at)).toEqual({ day: true, wait: 20 * 3600 }) // 4:00 in Los Angeles: midnight is 20 hours away
  expect(limitOf('gemini', h({}), JSON.stringify(gemMinute.body), at).day).toBe(false)
  expect(limitOf('groq', h({ 'retry-after': '7' }), 'on requests per day (RPD)', at)).toEqual({ day: true, wait: 7 })
  expect(limitOf('groq', h({ 'retry-after': 'soon' }), 'on tokens per minute (TPM)', at)).toEqual({ day: false, wait: undefined })
})

it('a request too large for the account says so, instead of "did not answer properly"', async () => {
  rule = () => ({ status: 413, body: { error: { message: `${SECRET} Limit 8000, Requested 33128` } } })
  expect((await ask(GROQ)).json).toMatchObject({ code: 'TOO_LARGE', error: expect.stringContaining('Your Groq account allows 8000 tokens a minute') })
})

it.each([
  [401, {}, 'KEY_REFUSED', 'The key of your other provider was refused.'],
  [429, { error: { code: 'insufficient_quota' } }, 'NO_CREDIT', 'too little credit'],
  [429, { error: { message: 'requests per day' } }, 'QUOTA', "Today's provider limit is used up."],
  [429, { error: { message: 'slow down' } }, 'RATE', 'rate-limiting'],
])('any other provider: %s %j is %s', async (status, body, code, text) => {
  const { setTransport } = await import('./custom.ts'), { customCall } = await import('./api.ts')
  setTransport(async () => ({ status, body: JSON.stringify(body) }))
  try { await expect(customCall({ CUSTOM_API_KEY: K.groq, CUSTOM_BASE_URL: 'https://api.example.com/v1', CUSTOM_MODEL: 'm' }, 's', 'u', 'fast')).rejects.toMatchObject({ code, message: expect.stringContaining(text) }) } finally { setTransport() }
})
