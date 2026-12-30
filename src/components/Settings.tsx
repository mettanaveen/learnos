import DeviceStorage from './DeviceStorage.tsx'
import InstallApp from './InstallApp.tsx'
import { chooseBackupFolder, backupFolderName, saveFolderBackup, forgetBackupFolder, folderSupported } from '../backupFolder.ts'
import { Fragment, useEffect, useRef, useState } from 'react'
import * as drive from '../drive.ts'
import { HOSTED, loadRoutePrefs, loadTokenPrefs, saveRoutePrefs, saveTokenPrefs } from '../keys.ts'
import { callKeys as call, PRESETS, STEPS, TAIL, testProvider, type Keys, type Prov } from '../keysetup.ts'
import CallLog from './CallLog.tsx'
import { GuestSettings } from './Network.tsx'
import { getStatus, type TokenView } from '../api.ts'
import { beforeAt, damageOf, exportAll, forgetApart, goBack, importAll, keptApart, parseBackup, type Backup } from '../db.ts'
import { backLabel } from '../crash.ts'
import { wipeEverything } from '../erase.ts'
import { isUnlocked, NeedSecret, openText, protectionOn, sealObject } from '../protect.ts'
import { debugInUrl, saveDebug } from '../store.ts'
import { Protect } from './Protect.tsx'
import DiskNotice from './DiskNotice.tsx'
import { getTiers, setBilling, DATA_USE, SOURCE_TEXT, type TierRow } from '../tierapi.ts'

// Key pages checked against each service's own docs (Brave's dashboard domain is the one its docs are served from).
const SEARCH_SVC: Record<string, { name: string; page: string; note: string }> = {
  tavily: { name: 'Tavily', page: 'https://app.tavily.com', note: 'The free plan includes monthly credits and needs no card.' },
  brave: { name: 'Brave Search', page: 'https://api-dashboard.search.brave.com/app/keys', note: 'Pick a plan first, then create the key on the API Keys page.' },
  exa: { name: 'Exa', page: 'https://dashboard.exa.ai/api-keys', note: 'New accounts get some free credits.' },
}
// `rescue`: opened from the error page, without the app around it, so without the settings the app itself holds.
// Name, keys (free or paid, several allowed), demo mode and erase, all in one place. Keys live in a file on this computer, never in the browser.
export default function Settings({ open, onClose, demo, onDemo, name, onName, aiLine, onKeysChanged, rescue }: { open: boolean; onClose: () => void; demo: boolean; onDemo: (v: boolean) => void; name: string; onName: (v: string) => void; aiLine: string; rescue?: boolean; onKeysChanged: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [folderName, setFolderName] = useState('')
  const [folderMessage, setFolderMessage] = useState('')
  useEffect(() => { if (open) void backupFolderName().then(setFolderName).catch(() => {}) }, [open])
  const [tp, setTp] = useState(loadTokenPrefs)
  const [route, setRoute] = useState(loadRoutePrefs)
  const [dev, setDev] = useState(() => { try { return localStorage.getItem('learnos.debug') === '1' } catch { return false } })
  const [link, setLink] = useState(() => { try { return localStorage.getItem('learnos.link') !== '0' } catch { return true } })
  const [tv, setTv] = useState<TokenView | null>(null)
  const setPrefs = (n: typeof tp) => { setTp(n); saveTokenPrefs(n); getStatus().then((s) => setTv(s.tokens ?? null)).catch(() => {}) }
  useEffect(() => { if (open) getStatus().then((s) => setTv(s.tokens ?? null)).catch(() => {}) }, [open])
  const n = (x: number) => x.toLocaleString('en-US')
  const [tiers, setTiers] = useState<TierRow[]>([])
  const refreshTiers = () => { if (!HOSTED) getTiers().then(setTiers).catch(() => {}) }
  const billing = (provider: string, index: number, on: boolean) => { setBilling(provider, index, on).then((t) => t.length && setTiers(t)).catch(() => {}) }
  // One block under each key row: tier and where we know it from, today's use, the billing switch (Gemini and other providers only), and what happens to your text.
  const tierBlock = (provider: string, index: number) => {
    const t = tiers.find((x) => x.provider === provider && x.index === index)
    if (!t) return null
    const note = provider === 'custom' ? null : DATA_USE[provider]?.(t.paid)
    return (
      <li className="muted small" data-tier={provider}>
        <div>Tier: {t.label} ({SOURCE_TEXT[t.source] ?? t.source}). Today: {t.today.calls} {t.today.calls === 1 ? 'call' : 'calls'}, {t.today.q429} quota {t.today.q429 === 1 ? 'error' : 'errors'}.{t.limits ? ` Free model limits: ${t.limits}.` : ''}</div>
        {t.inference && <div>{t.inference}</div>}
        {(provider === 'gemini' || provider === 'custom') && <label><input type="checkbox" checked={!!t.billing} onChange={(e) => billing(provider, index, e.target.checked)} /> Billing is on for this key's project</label>}
        {note && <div>{note}</div>}
      </li>
    )
  }
  const [keys, setKeys] = useState<Keys | null>(null)
  const [prov, setProv] = useState<Prov>('gemini')
  const [base, setBase] = useState('')
  const [strong, setStrong] = useState('')
  const [preset, setPreset] = useState('other')
  const [key, setKey] = useState('')
  const [model, setModel] = useState('')
  const [auto, setAuto] = useState(true) // "auto" tells the server to find free models itself
  const pickable = prov === 'openrouter' || prov === 'nvidia' || prov === 'groq'
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState('')
  const [bk, setBk] = useState<Backup | null>(null)
  const [bkErr, setBkErr] = useState('')
  const [rs, setRs] = useState('')
  const [tests, setTests] = useState<Record<string, string>>({})
  const [svc, setSvc] = useState('tavily')
  const [skey, setSkey] = useState('')
  const [dv, setDv] = useState('')
  const [dLast, setDLast] = useState('')
  const [dBk, setDBk] = useState<Backup | null>(null)
  const [dr, setDr] = useState('')
  const [lockedText, setLockedText] = useState<{ text: string; from: 'file' | 'drive' } | null>(null) // a protected copy waiting for its passphrase
  const [lockedPw, setLockedPw] = useState('')
  const testKey = async (p: string) => {
    setTests((t) => ({ ...t, [p]: 'Testing…' }))
    try {
      const j = await testProvider(p)
      setTests((t) => ({ ...t, [p]: j.ok ? `Works (${(j.ms / 1000).toFixed(1)} s)` : j.error ?? 'The key did not work.' }))
    } catch { setTests((t) => ({ ...t, [p]: 'Could not reach the app server.' })) }
  }
  const dWrap = async (f: () => Promise<void>) => {
    setDv('Working…')
    try { await f(); setDv('') } catch (e: any) { setDv(e.message) }
  }
  const dStamp = async () => { const d = await drive.lastModified(); setDLast(d ? d.toLocaleString() : 'none yet') }
  const lockedMsg = 'Protection is on but locked. Unlock it below first, so the backup is encrypted and not saved as a plain file.'
  const download = async (toFiles = false) => {
    if (protectionOn() && !isUnlocked()) { setBkErr(lockedMsg); return }
    try {
      const filename = `learnos-backup-${new Date().toISOString().slice(0, 10)}.json`
      const file = new File([await sealObject(await exportAll() as any)], filename, { type: 'application/json' })
      // "Share to Files" where the browser can share a file (iPad); otherwise the normal download
      if (toFiles && navigator.canShare?.({ files: [file] }) && navigator.share) { try { await navigator.share({ files: [file], title: 'LearnOS backup' }); return } catch (e) { if (e instanceof Error && e.name === 'AbortError') return } }
      const url = URL.createObjectURL(file), a = document.createElement('a')
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch { setBkErr('Could not export the backup. Your saved data is unchanged.') }
  }
  const pick = async (f?: File) => {
    setBk(null); setBkErr(''); setRs(''); setLockedText(null)
    if (!f) return
    const text = await f.text()
    try { setBk(parseBackup(await openText(text))) } catch (e: any) { if (e instanceof NeedSecret) { setLockedText({ text, from: 'file' }); setLockedPw('') } else setBkErr(e.message) }
  }
  const unlockCopy = async () => {
    if (!lockedText) return
    try {
      const b = parseBackup(await openText(lockedText.text, lockedPw))
      if (lockedText.from === 'file') { setBk(b); setBkErr('') } else { setDBk(b); setDr(''); setDv('') }
      setLockedText(null); setLockedPw('')
    } catch (e: any) { (lockedText.from === 'file' ? setBkErr : setDv)(e.message) }
  }
  const restore = async () => {
    try { await importAll(bk); location.reload() } catch (e: any) { setBkErr(e.message) }
  }
  const [erasing, setErasing] = useState('') // '' not started, 'busy', else why it failed
  const typed = ['erase', 'erase my data'].includes(sure.trim().toLowerCase())
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) { d.showModal(); call({ action: 'list' }).then((k) => { setKeys(k); refreshTiers() }).catch(() => {}) }
    if (!open && d.open) d.close()
  }, [open])
  const run = async (body: unknown) => {
    setBusy(true); setErr('')
    try { setKeys(await call(body)); setKey(''); setStrong(''); onKeysChanged(); refreshTiers() } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  const runSearch = async (body: unknown) => {
    setBusy(true); setErr('')
    try { setKeys(await call(body)); setSkey(''); onKeysChanged() } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <dialog ref={ref} className="settings" aria-labelledby="set-h" onClose={onClose}>
      <div className="between"><h2 id="set-h">Settings</h2><button onClick={onClose}>Close</button></div>
      <DiskNotice errors={false} sync={false} />

      {!rescue && <>
      <h3 className="shelfh">You</h3>
      <label className="lbl" htmlFor="nm">Your name (never sent to the AI)</label>
      <input id="nm" value={name} onChange={(e) => onName(e.target.value.slice(0, 40))} autoComplete="off" />
      <label className="small"><input type="checkbox" checked={demo} onChange={(e) => onDemo(e.target.checked)} /> Demo mode: skip the one-day waits</label>
      </>}
      <label className="small"><input type="checkbox" checked={dev || debugInUrl()} disabled={debugInUrl()} onChange={(e) => { saveDebug(e.target.checked); setDev(e.target.checked) }} /> Show developer tools{debugInUrl() ? ' (on because the address has ?debug)' : ''}</label>

      <h3 className="shelfh">AI use</h3>
      <label className="small"><input type="checkbox" checked={tp.saver} onChange={(e) => setPrefs({ ...tp, saver: e.target.checked })} /> Saver mode. Saves AI use: shorter answers and a lighter model.</label>
      <label className="small"><input type="checkbox" checked={tp.bestLessons} onChange={(e) => setPrefs({ ...tp, bestLessons: e.target.checked })} /> Use the best model for lessons</label>
      <p className="muted small">Uses more of your quota and is a little slower, but lessons are written by the stronger model.</p>
      <label className="small"><input type="checkbox" checked={tp.blind} onChange={(e) => setPrefs({ ...tp, blind: e.target.checked })} /> Check new questions a second time</label>
      <p className="muted small">One more AI call for each new lesson. It finds some wrong questions, not all. Not used in saver mode.</p>
      <label className="small"><input type="checkbox" checked={link} onChange={(e) => { setLink(e.target.checked); try { localStorage.setItem('learnos.link', e.target.checked ? '1' : '0') } catch { /* storage unavailable */ } }} /> Link new lessons to what I already learned</label>
      <p className="muted small">When on, short notes from your earlier courses (their names and key results) are sent with a new lesson request to your chosen AI provider, so it does not repeat what you know. Off leaves these notes out.</p>
      {keys && (keys.gemini.length > 0 || keys.openrouter || keys.nvidia || keys.groq || keys.custom) && !keys.geminiStrong && !keys.openrouter?.strong && !keys.nvidia?.strong && !keys.groq?.strong && !keys.custom?.strong && <p className="muted small">You set one model; it does both jobs.</p>}
      {keys && (() => {
        const all: [string, string][] = [['gemini', 'Gemini'], ['openrouter', 'OpenRouter'], ['nvidia', 'NVIDIA'], ['groq', 'Groq'], ['custom', 'Custom']]
        const has = (k: string) => (k === 'gemini' ? keys.gemini.length > 0 : !!(keys as unknown as Record<string, unknown>)[k])
        const have = all.filter(([k]) => has(k))
        const pick = (which: 'writer' | 'worker', v: string) => { const n = { ...route, [which]: v }; setRoute(n); saveRoutePrefs(n) }
        const sel = (which: 'writer' | 'worker', id: string, label: string) => (
          <>
            <label className="lbl" htmlFor={id}>{label}</label>
            <select id={id} value={have.some(([k]) => k === route[which]) ? route[which] : ''} onChange={(e) => pick(which, e.target.value)}>
              <option value="">Automatic</option>
              {all.map(([k, name]) => <option key={k} value={k} disabled={!has(k)}>{name}</option>)}
            </select>
          </>
        )
        return have.length > 0 ? <>{sel('writer', 'rt-writer', 'Lessons and plans')}{sel('worker', 'rt-worker', 'Quick checks')}<p className="muted small">Pick which key writes lessons and plans and which does the quick checks. Automatic uses the first key that works.</p></> : null
      })()}
      <label className="lbl" htmlFor="tlim">AI use limit per day (0 = no limit)</label>
      <input id="tlim" type="number" min={0} step={10000} value={tp.limit} onChange={(e) => setPrefs({ ...tp, limit: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} />
      <label className="lbl" htmlFor="tcap">Spending cap per day in US dollars (0 = no cap)</label>
      <input id="tcap" type="number" min={0} step={0.5} value={tp.costCap} onChange={(e) => setPrefs({ ...tp, costCap: Math.max(0, Number(e.target.value) || 0) })} />
      <p className="muted small">Counted from tokens times the model's list price. Models without a known price count tokens only, so this is a guide, not a bill.{(tv as { costUsd?: number } | null)?.costUsd !== undefined ? ` Today: about $${((tv as { costUsd?: number }).costUsd ?? 0).toFixed(4)}.` : ''}</p>
      {tv && (
        <>
          <p className="muted small">Today: {n(tv.total)} units of AI use{tp.limit > 0 ? ` of ${n(tp.limit)}` : ''}. Details: these are tokens, as counted by the provider. “est.” means we estimated.</p>
          <ul className="plain">
            {Object.entries(tv.byProvider).map(([k, t]) => <li key={k} className="muted small">{k}: {n(t.tin)} in, {n(t.tout)} out, {t.calls} {t.calls === 1 ? 'call' : 'calls'}{t.est ? ` (${t.est} est.)` : ''}</li>)}
            {Object.keys(tv.byProvider).length === 0 && <li className="muted small">No model calls yet today.</li>}
          </ul>
        </>
      )}

      <h3 className="shelfh">Model keys</h3>
      <p className="muted small">{aiLine} Add as many as you like, free or paid. If one runs out of quota the next one is used. {HOSTED ? 'Your key stays in this browser and is sent only with your own requests, so the server can call the model for you. It is not stored on the server. (Encrypting it in this browser is planned.)' : 'Keys are saved in a file on this computer and are never sent to the browser.'}</p>
      <ul className="plain">
        {keys?.gemini.map((k, i) => (
          <Fragment key={i}><li className="between"><span>Google Gemini key {k}{i === 0 ? ' (main)' : ''}{i === 0 && keys.geminiStrong ? ` · lessons: ${keys.geminiStrong}` : ''}</span>{i === 0 && <span><button className="link small" onClick={() => testKey('gemini')}>Test this key</button> {tests.gemini}</span>}<button className="link small" disabled={busy} onClick={() => run({ action: 'remove', provider: 'gemini', index: i })}>Remove</button></li>{tierBlock('gemini', i)}</Fragment>
        ))}
        {keys?.openrouter && <><li className="between"><span>OpenRouter key {keys.openrouter.key} · {keys.openrouter.model}</span><span><button className="link small" onClick={() => testKey('openrouter')}>Test this key</button> {tests.openrouter}</span><button className="link small" disabled={busy} onClick={() => run({ action: 'remove', provider: 'openrouter' })}>Remove</button></li>{tierBlock('openrouter', 0)}</>}
        {keys?.groq && <><li className="between"><span>Groq key {keys.groq.key} · {keys.groq.model}</span><span><button className="link small" onClick={() => testKey('groq')}>Test this key</button> {tests.groq}</span><button className="link small" disabled={busy} onClick={() => run({ action: 'remove', provider: 'groq' })}>Remove</button></li>{tierBlock('groq', 0)}</>}
        {keys?.nvidia && <><li className="between"><span>NVIDIA key {keys.nvidia.key} · {keys.nvidia.model}</span><span><button className="link small" onClick={() => testKey('nvidia')}>Test this key</button> {tests.nvidia}</span><button className="link small" disabled={busy} onClick={() => run({ action: 'remove', provider: 'nvidia' })}>Remove</button></li>{tierBlock('nvidia', 0)}</>}
        {keys?.custom && <><li className="between"><span>Other provider {keys.custom.host ?? keys.custom.base} key {keys.custom.key} · {keys.custom.model}{keys.custom.strong ? ` · lessons: ${keys.custom.strong}` : ''}</span><span><button className="link small" onClick={() => testKey('custom')}>Test this key</button> {tests.custom}</span><button className="link small" disabled={busy} onClick={() => run({ action: 'remove', provider: 'custom' })}>Remove</button></li>{tierBlock('custom', 0)}</>}
        {keys && keys.gemini.length === 0 && !keys.openrouter && !keys.nvidia && !keys.groq && !keys.custom && <li className="muted small">No key yet.</li>}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); run({ action: 'add', provider: prov, key, model: pickable && auto ? 'auto' : model, base, strongModel: strong }) }} className="stack">
        <label className="lbl" htmlFor="kp">Add a key</label>
        <select id="kp" value={prov} onChange={(e) => { setProv(e.target.value as Prov); setAuto(true); setModel(''); setStrong(''); setBase(''); setPreset('other') }}>
          <option value="gemini">Google Gemini</option>
          <option value="openrouter">OpenRouter</option>
          <option value="nvidia">NVIDIA</option>
          <option value="groq">Groq</option>
          <option value="custom">Another provider (any OpenAI-compatible)</option>
        </select>
        {prov !== 'gemini' && prov !== 'custom' && <p className="muted small">{prov === 'groq' ? 'Groq' : prov === 'openrouter' ? 'OpenRouter' : 'NVIDIA'} is used when Gemini is out of quota, or on its own if it is the only key. Lessons and written answers sent for checking then go to that provider.</p>}
        {pickable && (
          <>
            <label className="lbl" htmlFor="mm">Models</label>
            <select id="mm" value={auto ? 'auto' : 'choose'} onChange={(e) => { setAuto(e.target.value === 'auto'); setModel('') }}>
              <option value="auto">Models: Auto (recommended)</option>
              <option value="choose">I choose</option>
            </select>
            {auto && <p className="muted small">Free models can be slower, have daily limits, and the provider may use your text to improve its models. Add a paid key in the lessons model box for better lessons.</p>}
          </>
        )}
        {prov === 'openrouter' && !auto && <input aria-label="Questions and checks model" placeholder="vendor/model-name, another/model-name" value={model} onChange={(e) => setModel(e.target.value)} />}
        {prov === 'groq' && !auto && <><input aria-label="Questions and checks model (optional)" placeholder="openai/gpt-oss-20b" value={model} onChange={(e) => setModel(e.target.value)} /><p className="muted small">Model IDs are listed at console.groq.com/docs/models.</p></>}
        {prov === 'nvidia' && !auto && <input aria-label="Questions and checks model (optional)" placeholder="nvidia/nemotron-3-ultra-550b-a55b (default)" value={model} onChange={(e) => setModel(e.target.value)} />}
        {prov === 'custom' && (
          <>
            <label className="lbl" htmlFor="pp">Provider</label>
            <select id="pp" value={preset} onChange={(e) => { setPreset(e.target.value); const p = PRESETS.find((x) => x.id === e.target.value); if (p?.base) setBase(p.base) }}>
              {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <input aria-label="Provider web address" placeholder="https://api.example.com/v1" value={base} onChange={(e) => setBase(e.target.value)} />
            <input aria-label="Questions and checks model" placeholder="the provider's fast, cheaper model name" value={model} onChange={(e) => setModel(e.target.value)} />
          </>
        )}
        <input aria-label="Lessons and diagnosis model (optional)" placeholder={prov === 'gemini' ? 'gemini-pro-latest' : 'A larger model name from the same provider'} value={strong} onChange={(e) => setStrong(e.target.value)} />
        <p className="muted small">Lessons and diagnosis model (optional): writes the lessons and the diagnosis. Pick a better, maybe paid, model here.{prov === 'gemini' ? ' It is saved with the key you add.' : ''}</p>
        {prov === 'custom' && <p className="muted small">Paid models charge your own account with the provider, so set a spending limit there. We never see your key: {HOSTED ? 'it stays in this browser and goes only with your own requests.' : 'it stays in a file on this computer.'}</p>}
        <details>
          <summary className="small">How to get a key</summary>
          {prov === 'custom' ? (() => { const p = PRESETS.find((x) => x.id === preset); return <ol className="small"><li>{p?.keys ? <>Open the key page of {p.name}: <a href={p.keys} target="_blank" rel="noreferrer noopener">{p.keys}</a></> : "Open your provider's key page (see their website or docs)."}</li><li>Sign in, then create a key.</li><li>Copy the key and paste it below, with the model name from the provider's model list.</li><li>{TAIL[0]}</li></ol> })() : <ol className="small">{STEPS[prov].map((t) => <li key={t}>{t}</li>)}<li>{TAIL[0]}</li></ol>}
          <p className="muted small">{TAIL[1]} {TAIL[2]}</p>
        </details>
        <input aria-label="API key" type="password" autoComplete="off" placeholder="Paste the key" value={key} onChange={(e) => setKey(e.target.value)} />
        <button className="primary" disabled={busy || key.length < 15 || (prov === 'openrouter' && !auto && model.length < 3) || (prov === 'custom' && (model.length < 3 || base.length < 8))}>Add key</button>
      </form>
      {err && <p className="err" role="alert">{err}</p>}

      <h3 className="shelfh">Web search (optional)</h3>
      <p className="muted small">Gemini keys already include Google Search. Searches use your own account's free credits.</p>
      <ul className="plain">
        {keys?.search && <li className="between"><span>{SEARCH_SVC[keys.search.provider]?.name ?? keys.search.provider} key {keys.search.key}</span><span><button className="link small" onClick={() => testKey('search')}>Test this key</button> {tests.search}</span><button className="link small" disabled={busy} onClick={() => runSearch({ action: 'remove', provider: 'search' })}>Remove</button></li>}
        {keys && !keys.search && <li className="muted small">No search key yet.</li>}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); runSearch({ action: 'add', provider: 'search', service: svc, key: skey }) }} className="stack">
        <label className="lbl" htmlFor="sp">Add a search key</label>
        <select id="sp" value={svc} onChange={(e) => setSvc(e.target.value)}>
          {Object.entries(SEARCH_SVC).map(([id, v]) => <option key={id} value={id}>{v.name}</option>)}
        </select>
        <details>
          <summary className="small">How to get a key</summary>
          <ol className="small"><li>Open the key page of {SEARCH_SVC[svc].name}: <a href={SEARCH_SVC[svc].page} target="_blank" rel="noreferrer noopener">{SEARCH_SVC[svc].page}</a></li><li>Sign in or make an account. {SEARCH_SVC[svc].note}</li><li>Create a key and copy it.</li><li>Paste it below and press Add key. Never share this key or paste it into chat.</li></ol>
          <p className="muted small">{TAIL[1]}</p>
        </details>
        <input aria-label="Search API key" type="password" autoComplete="off" placeholder="Paste the key" value={skey} onChange={(e) => setSkey(e.target.value)} />
        <button className="primary" disabled={busy || skey.length < 15}>Add key</button>
      </form>

      <h3 className="shelfh">Local storage</h3>
      <InstallApp />
      <DeviceStorage />
      {folderSupported() ? <>
        <div className="row">
          <button onClick={() => chooseBackupFolder().then((n) => { setFolderName(n); setFolderMessage('Folder selected.') }).catch(() => setFolderMessage('Folder selection cancelled or unavailable.'))}>Choose backup folder</button>
          {folderName && <><button onClick={() => saveFolderBackup().then(() => setFolderMessage('Backup saved.')).catch(() => setFolderMessage('Backup could not be saved. Check folder permission.'))}>Save backup to folder</button><button onClick={() => forgetBackupFolder().then(() => { setFolderName(''); setFolderMessage('Folder disconnected.') })}>Disconnect</button></>}
        </div>
        {folderName && <p className="small">Folder · {folderName}</p>}
      </> : <p className="small">Folder selection is unavailable here. Download a backup and choose its location in your browser.</p>}
      {folderMessage && <p role="status">{folderMessage}</p>}
      <h3 className="shelfh">Your data</h3>
      <p className="muted small">{HOSTED ? 'Everything you learn is saved in this browser only.' : 'Everything you learn is saved in this browser, with a copy in the learnos data folder on your computer.'}</p>
      <div className="row">
        <a href="#/privacy" onClick={onClose}>Privacy and terms</a>
        {dev && <a href="#/log" onClick={onClose}>Build log</a>}
        {!HOSTED && <CallLog />}
      </div>
      <GuestSettings />
      <div className="row"><button onClick={() => void download()}>Download my data</button><button onClick={() => void download(true)}>Save backup to Files</button></div>
      <p className="muted small">Unless you turn on a passphrase below, the file is not encrypted. Keep it private, because anyone who has it can read your courses and answers. The text of files you uploaded is not in the backup. It stays in this browser.</p>
      <label className="lbl" htmlFor="rf">Restore from a file</label>
      <input id="rf" type="file" accept="application/json,.json" onChange={(e) => pick(e.target.files?.[0])} />
      {lockedText && (
        <>
          <label className="lbl" htmlFor="lp">This copy is protected. Enter its passphrase or recovery code</label>
          <div className="row"><input id="lp" type="password" autoComplete="off" value={lockedPw} onChange={(e) => setLockedPw(e.target.value)} /><button disabled={!lockedPw} onClick={unlockCopy}>Unlock</button></div>
        </>
      )}
      {bkErr && <p className="err" role="alert">{bkErr}</p>}
      {bk && (
        <>
          <p className="small">This file has {counted(bk.tables.courses.length, 'course')}, {counted(bk.tables.progress.length, 'concept')} with progress, {counted(bk.tables.evidence.length, 'answer')} and {counted(bk.tables.projects.length, 'project')}{bk.exportedAt ? `, saved ${bk.exportedAt.slice(0, 10)}` : ''}. Restoring replaces everything now in this browser. What is here now is kept as the copy from before.</p>
          <Damaged b={bk} />
          <label className="lbl" htmlFor="rt">Type "restore" to continue</label>
          <div className="row">
            <input id="rt" value={rs} autoComplete="off" onChange={(e) => setRs(e.target.value)} />
            <button disabled={rs.trim().toLowerCase() !== 'restore'} onClick={restore}>Restore</button>
          </div>
        </>
      )}
      <Kept />
      <Protect />
      <h3 className="shelfh">Google Drive backup</h3>
      {!drive.driveReady() ? <p className="muted small">Google sign-in is not set up on this copy yet.</p> : (
        <>
          <p className="muted small">The backup is stored in a hidden app folder in your own Google Drive. Only this app can see it. It is encrypted when you turn on a passphrase below.</p>
          <div className="row">
            <button disabled={!!dv && dv === 'Working…'} onClick={() => dWrap(async () => { if (protectionOn() && !isUnlocked()) throw new Error(lockedMsg); await drive.upload(await sealObject(await exportAll() as any)); await dStamp() })}>Back up to Google Drive</button>
            <button disabled={dv === 'Working…'} onClick={() => dWrap(async () => { const t = await drive.download(); try { setDBk(parseBackup(await openText(t))); setDr('') } catch (e: any) { if (e instanceof NeedSecret) { setLockedText({ text: t, from: 'drive' }); setLockedPw('') } else throw e } })}>Restore from Google Drive</button>
            <button className="link small" onClick={() => dWrap(dStamp)}>Check last backup</button>
          </div>
          {dLast && <p className="small">Last backup: {dLast}</p>}
          {dv && <p className={dv === 'Working…' ? 'small' : 'err'} role="alert">{dv}</p>}
          {dBk && (
            <>
              <p className="small">The Drive backup has {counted(dBk.tables.courses.length, 'course')}, {counted(dBk.tables.progress.length, 'concept')} with progress, {counted(dBk.tables.evidence.length, 'answer')} and {counted(dBk.tables.projects.length, 'project')}{dBk.exportedAt ? `, saved ${dBk.exportedAt.slice(0, 10)}` : ''}. Restoring replaces everything now in this browser. What is here now is kept as the copy from before.</p>
              <Damaged b={dBk} />
              <label className="lbl" htmlFor="dt">Type "restore" to continue</label>
              <div className="row">
                <input id="dt" value={dr} autoComplete="off" onChange={(e) => setDr(e.target.value)} />
                <button disabled={dr.trim().toLowerCase() !== 'restore'} onClick={() => importAll(dBk).then(() => location.reload()).catch((e) => setDv(e.message))}>Restore</button>
              </div>
            </>
          )}
        </>
      )}
      <label className="lbl" htmlFor="erase">{HOSTED ? 'To erase everything learnos keeps in this browser, your keys too, type "erase my data"' : 'To erase all courses, progress, uploaded files and your name from this browser and your computer, type "erase my data"'}</label>
      <p className="muted small">Backups you saved yourself stay where you put them.{HOSTED ? '' : ' Your keys stay too: remove them above. Another device keeps its data until you open learnos there. It then asks you.'}</p>
      {erasing && erasing !== 'busy' && <p className="err" role="alert">{erasing}</p>}
      <div className="row">
        <input id="erase" value={sure} autoComplete="off" onChange={(e) => setSure(e.target.value)} />
        <button disabled={!typed || erasing === 'busy'} onClick={() => { setErasing('busy'); wipeEverything().catch((e) => setErasing(e.message)) }}>{erasing === 'busy' ? 'Erasing…' : 'Erase all my data'}</button>
      </div>
    </dialog>
  )
}

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const Damaged = ({ b }: { b: Backup }) => { const t = damageOf(b); return t ? <p className="notice" role="status">{t} The rest of the file can be restored. The damaged items as they were are kept apart in this browser.</p> : null }
// What restoring and the check for damage put away (db.ts): the copy from before, and damaged items as they were.
function Kept() {
  const [at, setAt] = useState(0)
  const [apart, setApart] = useState<Awaited<ReturnType<typeof keptApart>>>([])
  const [err, setErr] = useState('')
  useEffect(() => { beforeAt().then(setAt).catch(() => {}); keptApart().then(setApart).catch(() => {}) }, [])
  const it = apart.length === 1 ? 'it' : 'them'
  const save = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(apart, null, 1)], { type: 'application/json' })), a = document.createElement('a')
    a.href = url; a.download = 'learnos-damaged-items.json'; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  return (
    <>
      {at > 0 && <><p className="small">What was here before the last restore is still kept. Going back swaps the two, so you can change your mind.</p><div className="row"><button onClick={() => { goBack().then(() => location.reload()).catch(() => setErr('The copy could not be brought back. Nothing was changed.')) }}>{backLabel(at)}</button></div></>}
      {apart.length > 0 && <><p className="small">{apart.length === 1 ? '1 damaged item is' : `${apart.length} damaged items are`} kept apart, as {apart.length === 1 ? 'it was' : 'they were'}. learnos does not use {it}.</p><div className="row"><button onClick={save}>Download {it}</button><button onClick={() => { forgetApart().then(() => setApart([])).catch(() => setErr('This could not be deleted. Try again.')) }}>Delete {it}</button></div></>}
      {err && <p className="err" role="alert">{err}</p>}
    </>
  )
}
