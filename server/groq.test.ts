import {test,expect,vi,afterEach} from 'vitest'
import {parseGroq,discover,ModelCache} from './models.ts'
import {provider,backupOrder,hostedEnv,groqCall} from './api.ts'
afterEach(()=>vi.unstubAllGlobals())
test('Groq is independent of other provider keys and supports routing',()=>{expect(provider({GROQ_API_KEY:'gsk_fake_1234567890'})).toBe('groq');expect(backupOrder({GROQ_API_KEY:'gsk_fake_1234567890',CUSTOM_API_KEY:'custom_fake_1234567890',CUSTOM_MODEL:'model-name',CUSTOM_BASE_URL:'https://example.com/v1'},'groq')[0]).toBe('groq');const state=hostedEnv({'x-learnos-groq':'gsk_fake_1234567890','x-learnos-groq-model':'auto'});expect(state.env.GROQ_API_KEY).toBe('gsk_fake_1234567890');expect(state.secrets).toContain('gsk_fake_1234567890')})
test('model discovery authenticates to Groq and excludes speech and guard models',async()=>{const fetchJson=vi.fn(async()=>({data:[{id:'openai/gpt-oss-20b',active:true,context_window:131072},{id:'whisper-large-v3'},{id:'guard-model'}]}));const models=await discover('groq','gsk_fake_1234567890',{fetchJson,cache:new ModelCache()});expect(models.map(m=>m.id)).toEqual(['openai/gpt-oss-20b']);expect(fetchJson).toHaveBeenCalledWith('https://api.groq.com/openai/v1/models',{Authorization:'Bearer gsk_fake_1234567890'});expect(parseGroq({data:[{id:'disabled',active:false}]})).toEqual([])})
test('chat uses the Groq endpoint and model',async()=>{const fetch=vi.fn(async(..._args:unknown[])=>new Response(JSON.stringify({choices:[{message:{content:'{"ok":true}'},finish_reason:'stop'}],usage:{prompt_tokens:2,completion_tokens:2}}),{status:200}));vi.stubGlobal('fetch',fetch);const result=await groqCall({GROQ_API_KEY:'gsk_fake_1234567890',GROQ_MODEL:'openai/gpt-oss-20b'},'Return JSON','A small check','fast');expect(JSON.parse(result)).toEqual({ok:true});expect(String(fetch.mock.calls[0][0])).toBe('https://api.groq.com/openai/v1/chat/completions')})
test('Groq models are not all marked free',()=>{expect(parseGroq({data:[{id:'openai/gpt-oss-20b'}]})[0].free).toBe(false)})

const tooLarge=(limit:number,requested:number)=>new Response(JSON.stringify({error:{message:`Request too large for model x in organization org_1 service tier on_demand on tokens per minute (TPM): Limit ${limit}, Requested ${requested}, please reduce your message size and try again.`,type:'tokens',code:'rate_limit_exceeded'}}),{status:413})
const answer=()=>new Response(JSON.stringify({choices:[{message:{content:'{"ok":true}'},finish_reason:'stop'}],usage:{prompt_tokens:1,completion_tokens:1}}),{status:200})
const capOfCall=(c:unknown[])=>{const b=JSON.parse((c[1] as {body:string}).body);return b.max_tokens??b.max_completion_tokens}
test('a 413 for tokens per minute is asked again with the room that is left',async()=>{
  let first=0
  const fetch=vi.fn(async(...a:unknown[])=>{if(!first){first=capOfCall(a);return tooLarge(8000,first+300)} return answer()})
  vi.stubGlobal('fetch',fetch)
  expect(await groqCall({GROQ_API_KEY:'gsk_fake_1234567890',GROQ_MODEL:'x'},'s','u','fast')).toContain('ok')
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(capOfCall(fetch.mock.calls[1])).toBe(Math.min(first,7600))
})
test('when the prompt alone is over the limit it says so and does not try again',async()=>{
  const fetch=vi.fn(async(..._a:unknown[])=>tooLarge(8000,33128))
  vi.stubGlobal('fetch',fetch)
  await expect(groqCall({GROQ_API_KEY:'gsk_fake_1234567890',GROQ_MODEL:'x'},'s','u','fast')).rejects.toThrow(/allows 8000 tokens a minute/)
  expect(fetch).toHaveBeenCalledTimes(1)
})
