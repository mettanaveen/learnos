import { useEffect, useId, useRef, useState } from 'react'
import { isAside, notAside, sameAnswer, WHY_MAX } from '../engine/aside.ts'
import type { Evidence } from '../types.ts'

export type SetAside = (e: Evidence, on: boolean, note?: { q?: string; why?: string }) => Promise<void> // rejects with a sentence for the learner

// Under a miss whose full answer is shown: "I think this is marked wrong". The answer is set aside at once and counts neither way. No argument with the AI.
export default function Contest({ answer, question, evidence, aside, onAside }: { answer: Evidence; question: string; evidence: Evidence[]; aside: Evidence[]; onAside: SetAside }) {
  const row = aside.find((x) => sameAnswer(x, answer)), on = !!row && isAside(row)
  const [why, setWhy] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const id = useId()
  const said = useRef<HTMLParagraphElement>(null)
  const pressed = useRef(false)
  useEffect(() => { if (pressed.current && on) said.current?.focus(); pressed.current = false }, [on]) // the link that was pressed is gone
  const change = async (to: boolean, note?: { q?: string; why?: string }) => {
    const no = to && !on ? notAside([...evidence, ...aside], answer) : ''
    if (no) { setErr(no); return }
    pressed.current = true
    setBusy(true); setErr('')
    try { await onAside(answer, to, note) } catch (e: any) { pressed.current = false; setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="contest">
      {!on ? <button type="button" className="link small" disabled={busy} onClick={() => void change(true, { q: question })}>I think this is marked wrong</button> : (
        <>
          <p ref={said} tabIndex={-1} role="status"><b>Set aside. It does not count.</b> A new question on this comes back tomorrow or later. You find it on the You page.</p>
          {row.aside!.why ? <p className="muted small">Your note: “{row.aside!.why}”</p> : (
            <form onSubmit={(e) => { e.preventDefault(); if (why.trim()) void change(true, { why: why.trim() }) }}>
              <label htmlFor={id} className="small">What is wrong with it? (optional)</label>
              <textarea id={id} rows={2} maxLength={WHY_MAX} value={why} onChange={(e) => setWhy(e.target.value)} />
              <button type="submit" disabled={busy || !why.trim()}>Save the note</button>
            </form>
          )}
          <button type="button" className="link small" disabled={busy} onClick={() => void change(false)}>Count it after all</button>
        </>
      )}
      {err && <p className="err small" role="alert">{err}</p>}
    </div>
  )
}
