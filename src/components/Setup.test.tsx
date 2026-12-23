// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import Setup from './Setup.tsx'

const KEY = 'abcdefghijklmnop1234'
const server = (reply: (b: any) => Response = (b) => new Response(JSON.stringify(b.action === 'test' ? { ok: true, ms: 900 } : { gemini: [] }))) => {
  const sent: any[] = []
  vi.stubGlobal('fetch', vi.fn(async (u: string, init: RequestInit) => { const b = JSON.parse(String(init.body)); sent.push({ u, ...b }); return reply(b) }))
  return sent
}
const pick = (v: string) => fireEvent.change(screen.getByLabelText('Provider'), { target: { value: v } })
const save = () => screen.getByRole('button', { name: 'Save key' }) as HTMLButtonElement
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('first start', () => {
  it.each([['gemini', '', 'aistudio.google.com/apikey'], ['openrouter', 'auto', 'openrouter.ai/keys'], ['nvidia', 'auto', 'build.nvidia.com'], ['groq', 'auto', 'console.groq.com/keys']])('%s: links to its key page, needs only the key, and tests it', async (prov, model, page) => {
    const sent = server(), done = vi.fn()
    render(<Setup onDone={done} />)
    pick(prov)
    expect(screen.getByRole('link', { name: page }).getAttribute('href')).toBe(`https://${page}`)
    expect(save().disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: ` ${KEY} ` } })
    fireEvent.click(save())
    await waitFor(() => expect(screen.getByText('The key works (0.9 s).')).toBeTruthy())
    expect(sent[0]).toMatchObject({ u: '/api/keys', action: 'add', provider: prov, key: KEY, model })
    expect(sent[1]).toMatchObject({ u: '/api/keys', action: 'test', provider: prov })
    fireEvent.click(screen.getByRole('button', { name: 'Start learning' }))
    expect(done).toHaveBeenCalledOnce()
  })
  it('another provider: fills in the address, and waits for a model name', async () => {
    const sent = server()
    render(<Setup onDone={() => {}} />)
    pick('custom')
    fireEvent.change(screen.getByLabelText('Which one'), { target: { value: 'mistral' } })
    expect((screen.getByLabelText('Provider web address') as HTMLInputElement).value).toBe('https://api.mistral.ai/v1')
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: KEY } })
    expect(save().disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Model name'), { target: { value: 'mistral-small-latest' } })
    fireEvent.click(save())
    await waitFor(() => expect(sent[0]).toMatchObject({ provider: 'custom', base: 'https://api.mistral.ai/v1', model: 'mistral-small-latest' }))
  })
  it('a refused key is explained and stays on the page', async () => {
    server(() => new Response(JSON.stringify({ error: 'That does not look like an API key.' }), { status: 400 }))
    render(<Setup onDone={() => {}} />)
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: KEY } })
    fireEvent.click(save())
    expect((await screen.findByRole('alert')).textContent).toBe('That does not look like an API key.')
    expect(save()).toBeTruthy()
  })
})
