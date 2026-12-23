// Adding a model key: what each provider needs, the steps to get a key, and the two calls behind it. Shared by the first-start screen and Settings.
import { HOSTED, apiHeaders, hostedKeys } from './keys.ts'

export interface Keys { groq?: { key: string; model: string; strong?: string } | null; gemini: string[]; geminiStrong?: string; openrouter: { key: string; model: string; strong?: string } | null; nvidia: { key: string; model: string; strong?: string } | null; custom?: { key: string; base?: string; host?: string; model: string; strong?: string } | null; search?: { provider: string; key: string } | null }
export type Prov = 'gemini' | 'openrouter' | 'nvidia' | 'groq' | 'custom'
// Base addresses and key pages come from each vendor's own docs.
export const PRESETS = [
  { id: 'openai', name: 'OpenAI', base: 'https://api.openai.com/v1', keys: 'https://platform.openai.com/api-keys' },
  { id: 'moonshot', name: 'Moonshot / Kimi', base: 'https://api.moonshot.ai/v1', keys: 'https://platform.kimi.ai/console/api-keys' },
  { id: 'deepseek', name: 'DeepSeek', base: 'https://api.deepseek.com', keys: 'https://platform.deepseek.com/api_keys' },
  { id: 'groq', name: 'Groq', base: 'https://api.groq.com/openai/v1', keys: 'https://console.groq.com/keys' },
  { id: 'together', name: 'Together AI', base: 'https://api.together.ai/v1', keys: 'https://api.together.ai/settings/projects/~current/api-keys' },
  { id: 'mistral', name: 'Mistral', base: 'https://api.mistral.ai/v1', keys: 'https://console.mistral.ai' },
  { id: 'xai', name: 'xAI', base: 'https://api.x.ai/v1', keys: 'https://console.x.ai/team/default/api-keys' },
  { id: 'anthropic', name: 'Anthropic (its OpenAI-compatible address)', base: 'https://api.anthropic.com/v1', keys: 'https://platform.claude.com/keys/api-keys' },
  { id: 'other', name: 'Other…', base: '', keys: '' },
]
export const TAIL = ['Paste it above and press Add key. Never share this key or paste it into chat.', "Check the provider's page, steps can change. Provider terms may require you to be 18 or older.", 'If the key is paid, set a spending cap or budget alert in the provider account so a mistake cannot cost you much.']
export const STEPS: Record<string, string[]> = {
  groq: ['Open console.groq.com/keys in your browser.', 'Sign in or make a free account.', 'Create an API key and copy it.'],
  gemini: ['Open aistudio.google.com in your browser.', 'Sign in with your Google account.', 'Press "Get API key".', 'Press "Create API key" and pick a project if asked.', 'Press the copy button next to the new key.'],
  openrouter: ['Open openrouter.ai in your browser.', 'Press Sign up and make an account.', 'Open the Keys page from your account menu.', 'Press "Create key" and give it any name.', 'Copy the key. Models whose names end in ":free" cost nothing.'],
  nvidia: ['Open build.nvidia.com in your browser.', 'Sign in or make a free account.', 'Pick any model from the list.', 'Press "Get API key".', 'Copy the key. It starts with "nvapi-".'],
}
// Where a key is made. "Another provider" has its pages in PRESETS.
export const KEY_PAGE: Record<string, string> = {
  gemini: 'https://aistudio.google.com/apikey',
  openrouter: 'https://openrouter.ai/keys',
  nvidia: 'https://build.nvidia.com',
  groq: 'https://console.groq.com/keys',
}
export async function callKeys(body: unknown): Promise<Keys> {
  if (HOSTED) return hostedKeys(body)
  const r = await fetch('/api/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? 'Could not save.')
  return j
}
export async function testProvider(p: string): Promise<{ ok?: boolean; ms: number; error?: string }> {
  const r = await (HOSTED
    ? fetch('/api/keytest', { method: 'POST', headers: { 'content-type': 'application/json', ...apiHeaders() }, body: JSON.stringify({ provider: p }) })
    : fetch('/api/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'test', provider: p }) }))
  return r.json()
}
