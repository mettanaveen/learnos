import { useState } from 'react'
import { HOSTED } from '../keys.ts'
import { callKeys, KEY_PAGE, PRESETS, STEPS, testProvider, type Prov } from '../keysetup.ts'

// First start: no key yet. Takes every kind of key that Settings takes, because Settings opens only once there is a key.
export default function Setup({ onDone }: { onDone: () => void }) {
  const [prov, setProv] = useState<Prov>('gemini')
  const [key, setKey] = useState('')
  const [preset, setPreset] = useState('openai')
  const [base, setBase] = useState(PRESETS[0].base)
  const [model, setModel] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [test, setTest] = useState('')
  const custom = prov === 'custom'
  const page = custom ? PRESETS.find((p) => p.id === preset)?.keys : KEY_PAGE[prov]
  const steps = custom ? ['Sign in, then create a key and copy it.', "Copy a model name from the provider's model list."] : STEPS[prov].slice(1) // the first step is the link
  const runTest = async () => {
    setTest('Testing…')
    try {
      const j = await testProvider(prov)
      setTest(j.ok ? `The key works (${(j.ms / 1000).toFixed(1)} s).` : j.error ?? 'The key did not work.')
    } catch { setTest('Could not reach the app server.') }
  }
  const save = async () => {
    setBusy(true); setErr('')
    try {
      await callKeys({ action: 'add', provider: prov, key: key.trim(), model: custom ? model.trim() : prov === 'gemini' ? '' : 'auto', base: custom ? base.trim() : '', strongModel: '' })
      setKey(''); setSaved(true); void runTest()
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  if (saved) return (
    <div className="panel narrow">
      <h1 className="h2">Key saved</h1>
      <p>{HOSTED ? 'It stays in this browser.' : 'It is saved in a file on this computer.'} Check that it works before you start.</p>
      <div className="stack">
        <button onClick={runTest}>Test this key</button>
        {test && <p role="status">{test}</p>}
        <button className="primary" onClick={onDone}>Start learning</button>
      </div>
      <p className="muted small">You can add or replace keys later in Settings.</p>
    </div>
  )
  return (
    <div className="panel narrow">
      <h1 className="h2">One quick setup</h1>
      <p>Lessons are written live by an AI model for whatever you type, so the app needs a model key. {HOSTED ? 'It stays in this browser and is sent only with your own requests.' : 'It is saved only in a file on this computer.'}</p>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <label className="lbl" htmlFor="prov">Provider</label>
        <select id="prov" value={prov} onChange={(e) => { setProv(e.target.value as Prov); setErr('') }}>
          <option value="gemini">Google Gemini</option>
          <option value="openrouter">OpenRouter</option>
          <option value="nvidia">NVIDIA</option>
          <option value="groq">Groq</option>
          <option value="custom">Another provider</option>
        </select>
        {custom && (
          <>
            <label className="lbl" htmlFor="pname">Which one</label>
            <select id="pname" value={preset} onChange={(e) => { setPreset(e.target.value); setBase(PRESETS.find((p) => p.id === e.target.value)?.base ?? '') }}>
              {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </>
        )}
        <ol className="howto">
          <li>{page ? <>Open the key page: <a href={page} target="_blank" rel="noreferrer noopener">{page.replace('https://', '')}</a></> : "Open your provider's key page."}</li>
          {steps.map((s) => <li key={s}>{s}</li>)}
          <li>{custom ? 'Paste both below.' : 'Paste it below.'}</li>
        </ol>
        {custom && (
          <>
            <label className="lbl" htmlFor="pbase">Provider web address</label>
            <input id="pbase" placeholder="https://api.example.com/v1" value={base} onChange={(e) => setBase(e.target.value)} />
            <label className="lbl" htmlFor="mod">Model name</label>
            <input id="mod" autoComplete="off" value={model} onChange={(e) => setModel(e.target.value)} />
          </>
        )}
        <label className="lbl" htmlFor="key">API key</label>
        <input id="key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />
        <button className="primary" disabled={busy || key.trim().length < 15 || (custom && (model.trim().length < 3 || base.trim().length < 8))}>Save key</button>
        {err && <p className="err" role="alert">{err}</p>}
      </form>
      <p className="muted small">Free tiers may use prompts to improve the provider’s products. Type topics, not personal details.</p>
      <p className="muted small">Check the provider's page, steps can change. If the key is paid, set a spending limit in your account there.</p>
    </div>
  )
}
