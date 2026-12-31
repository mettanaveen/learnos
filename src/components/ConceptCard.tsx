import Calculator from './Calculator.tsx'
import { methodHistory } from '../engine/skillEvidence.ts'
import { lazy, Suspense, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import type { Practical, Bridge, Depth, CardState, OutlineConcept, ConceptPack, Evidence, Diag, Intent, Item, Phase, Rung, Stroke, Worked, Ask, Clarification } from '../types.ts'
import CheckThese, { Assumptions } from './CheckThese.tsx'
import Scratchpad from './Scratchpad.tsx'
import { Lock } from './Icons.tsx'
import SourceCards, { type Reading } from './SourceCards.tsx'
import { DEFAULT_CONFIG, DEMO_CONFIG, inProtection, showSlowDown, rungMastered, rungPassed, rungState } from '../engine/depth.ts'
import { levelName } from '../engine/levels.ts'
import { suggestNext } from '../engine/suggestNext.ts'
import { conceptComplete, stepsOf } from '../engine/complete.ts'
import Rich from './Rich.tsx'
import MathText from './MathText.tsx'
import { unitMath } from '../engine/latex.ts'
import Figure from './Figure.tsx'
import Contest, { type SetAside } from './Contest.tsx'
import { solutionOf } from '../engine/solution.ts'
import { gradeNumber, parseNumber, unitProblem } from '../engine/grade.ts'
import { fadeStage } from '../engine/fade.ts'
import { gaming, hintsOffered } from '../engine/habits.ts'
import { breakerTarget } from '../engine/breaker.ts'
import { leaks, leaksAny, SAFE_HINTS } from '../engine/leak.ts'
import { buildSourceQuery } from '../engine/sourceq.ts'
import { diagnose, getBridge, gradeItem, matchSources, reexplain, readUrl, type Attempt, type PageInfo, type Weak } from '../api.ts'
import { sessionId } from '../store.ts'
import { formatNumber } from '../engine/numerical.ts'
import NumericDrill from './NumericDrill.tsx'
import ConceptImages from './ConceptImages.tsx'
import ReadAloud from './ReadAloud.tsx'
import { saveReport } from '../reports.ts'
import { loadProfile } from '../profile.ts'
import { loadTokenPrefs } from '../keys.ts'
import Formula from './Formula.tsx'
import Playground, { FormulaPlay } from './Playground.tsx'
import { planFormulas, type FormulaModel, type OpenDrill } from '../engine/formulaplay.ts'
import { modelOrReason } from '../engine/playground.ts'
import { splitParts } from '../engine/richparts.ts'
import AboutLesson, { groundCounts } from './AboutLesson.tsx'
import SourcesPanel from './SourcesPanel.tsx'
import type { PartCite, Source } from '../types.ts'
const ExplainBack = lazy(() => import('./ExplainBack.tsx')) // rarely opened: kept out of the first download
import { bridgeFromPack, cleanGuess, MAX_GUESS, SAVER_LINE } from '../engine/guess.ts'
import { db, courseIdOf, getTeach, putTeach } from '../db.ts'
import { edited } from '../notes.ts'
import { earlierTrap } from '../engine/errortags.ts'
import { addVersion, alreadyShown, earlier, latest, parseTeach, setDiagnosis, usedMethods, type Teach, type TeachVersion } from '../engine/teachlog.ts'
import { currentQuestion } from '../resume.ts'
import { seedLesson } from '../engine/teachseed.ts'
import { METHODS } from '../engine/methods.ts'
import { carry, carrySteps } from '../engine/workedcarry.ts'
import CarryPanel from './CarryPanel.tsx'

interface Props {
  intent: Intent
  conceptTitle: string
  conceptId: string
  pack: ConceptPack | null
  loading: boolean
  loadError: string | null
  evidence: Evidence[]
  demo: boolean
  onEvidence: (e: Evidence) => void
  onSkip?: () => void // the next topic, though this one is not finished
  aside?: Evidence[] // answers that were set aside: they do not count, but their questions are answered
  onAside?: SetAside
  onMore: (rung: number, asked: string[], count?: number, weak?: Weak) => Promise<number>
  onRetry: () => void
  stepsError?: string // the next steps: '' while they are written, else why they could not be
  onRetrySteps?: () => void
  onNext?: () => void // the next topic in the course, if there is one
  nextTitle?: string
  shut?: { title: string; needs: string[]; onLook: () => void } // instead of onNext: all later topics are still closed, and what opens the next one
  onRenew: () => Promise<void>
  initial: CardState | null
  onProgress: (s: CardState) => void
  onHome: () => void
  onCourse: () => void
  fromClass?: string
  ceiling: number
  depth: Depth
  sourceTerm?: string
  basis?: { title: string; url: string }[] // web pages the course plan was based on
  step?: { n: number; of: number }
  oneLine?: string
  courseConcepts?: OutlineConcept[]
  prereqs: { id: string; title: string }[]
  onGoTo: (conceptId: string, back?: { id: string; title: string }) => void
  asks?: Ask[] // questions the lesson writer wants answered (one closed line until opened; the lesson is already here)
  assumed?: Clarification[] // what was assumed for this lesson, shown muted with a Change link
  onAnswerAsks?: (asks: Ask[], answers: Record<string, string>) => Promise<void>
  onChangeAssumption?: (c: Clarification, answer: string) => void
  onGrounding?: (got: { cites: PartCite[]; sources: Source[] } | null) => void // the background source match is done (null: it could not run); the owner saves it
  cameFrom?: { id: string; title: string } // set when the learner was sent here by the 3-strike breaker: say why, and offer the way back
}

type Result = { ok: boolean; feedback?: string; belief?: string; afterwards?: string; reference?: string } | null

// The working side of an idea: the formula, where it comes from, why it looks that way, what moves it, and one worked number.
// Fading: the more you have shown, the less is handed over. The check here is practice only; it records nothing.
// A fully worked solution: every step with its why, then the final answer written the way an exam expects.
// The first step with a reason asks for it before showing it: thinking of the reason yourself teaches more than reading it. Never graded or kept.
export function WorkedSolution({ w, n }: { w: Worked; n: number }) {
  const asks = w.steps.findIndex((x) => x.why?.trim())
  return (
    <div className="example worked">
      <b>Worked solution{n > 0 ? ` ${n + 1}` : ''}</b>
      <p><MathText text={w.problem} /></p>
      {w.figure && <Figure figure={w.figure} />}
      <ol className="derive">{w.steps.map((x, i) => (<li key={i}><MathText text={x.do} />{x.unchecked && <span className="muted small"> (not checked by the app)</span>}{i === asks ? <WhyStep why={x.why} /> : x.why && <div className="muted small">Why: <MathText text={x.why} /></div>}</li>))}</ol>
      <p><b>Answer: </b><MathText text={w.answer} />{w.unit && !w.answer.includes(w.unit) ? <> <MathText text={unitMath(w.unit)} /></> : null}</p>
      {w.unchecked && <p className="small" role="note">This answer does not match the app’s own calculation. Work it out yourself before you rely on it.</p>}
      <div className="writeas"><b>How to write it</b><p><MathText text={w.writeAs} /></p></div>
      {carrySteps(w) && <CarryPanel steps={carrySteps(w)!.computed} compute={(k, f) => carry(w, k, f)} />}
    </div>
  )
}

function WhyStep({ why }: { why: string }) {
  const [shown, setShown] = useState(false)
  const [typed, setTyped] = useState('')
  const id = useId()
  const reason = useRef<HTMLDivElement>(null)
  useEffect(() => { if (shown) reason.current?.focus({ preventScroll: true }) }, [shown]) // the button is gone: the keyboard goes on to the reason
  return (
    <div className="whystep">
      <label htmlFor={id} className="small">Why does this step work?</label>
      <textarea id={id} rows={2} maxLength={300} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Your own words. Not graded or saved." />
      {shown ? <div className="muted small" ref={reason} tabIndex={-1}>Why: <MathText text={why} /></div> : <button type="button" onClick={() => setShown(true)}>Show the reason</button>}
    </div>
  )
}

function WorkedExample({ ex, stage }: { ex: NonNullable<Practical['example']>; stage: 'full' | 'partial' | 'alone' }) {
  const [typed, setTyped] = useState('')
  const [done, setDone] = useState(false) // only a right answer shows the answer; a miss opens the next line
  const [misses, setMisses] = useState(0)
  const [said, setSaid] = useState(false)
  const own = stage === 'full' || ex.steps.length === 0 ? 'full' : stage
  const item = { type: 'number', answerNumber: ex.answer, skill: 'calc' } as Item
  const open = own === 'full' || done ? ex.steps : ex.steps.slice(0, own === 'alone' ? Math.min(misses, ex.steps.length - 1) : -1).filter((x) => !leaks(x, item))
  return (
    <details>
      <summary>A worked example</summary>
      <p><MathText text={ex.problem} /></p>
      <ol className="derive">{open.map((x, i) => (<li key={i}><MathText text={x} /></li>))}</ol>
      {own === 'full' || done ? (
        <p><b>Answer:</b> {ex.answer}{ex.unit ? <> <MathText text={unitMath(ex.unit)} /></> : null} <span className="muted small">(arithmetic checked by the app){own !== 'full' && ' You got it.'}</span></p>
      ) : (
        <div className="row">
          <label className="sr" htmlFor="we-ans">Your answer</label>
          <input id="we-ans" inputMode="decimal" value={typed} onChange={(e) => { setTyped(e.target.value); setSaid(false) }} />
          {ex.unit && <span className="muted">{ex.unit}</span>}
          <button onClick={() => { if (parseNumber(typed) === null) return; if (gradeNumber(item, typed)) setDone(true); else { setMisses((n) => n + 1); setSaid(true) } }}>Check</button>
          {said && <span className="small" role="status">Not quite. {own === 'alone' ? 'Here is one more line of the way. ' : ''}Try again, or go on: this does not count.</span>}
        </div>
      )}
    </details>
  )
}

// A collapsed "Try it" under a formula written in the lesson text; never inside the text itself.
function TryIt({ model, stems }: { model: FormulaModel; stems: string[] }) {
  return <FormulaPlay model={model} unit="" stems={stems} summary="Try it" intro="Move the sliders to see what each input does to this formula." />
}

function PracticalBlock({ p, stage = 'full', open = [], tries }: { p: Practical; stage?: 'full' | 'partial' | 'alone'; open?: string[]; tries?: Map<number, FormulaModel> }) {
  return (
    <div className="practical">
      <details open>
        <summary>The formula</summary>
        <Formula p={p} />
        {p.symbols.length > 0 && (
          <dl className="symbols">
            {p.symbols.map((s, i) => (<div key={i}><dt>{s.sym}</dt><dd><MathText text={s.meaning} />{s.unit ? <> (<MathText text={unitMath(s.unit)} />)</> : null}</dd></div>))}
          </dl>
        )}
        <Playground p={p} stems={open} />
      </details>
      {p.derivation.length > 0 && (
        <details>
          <summary>Where it comes from</summary>
          <ol className="derive">{p.derivation.map((d, i) => (<li key={i}><MathText text={d} />{tries?.get(i) && <TryIt model={tries.get(i)!} stems={open} />}</li>))}</ol>
        </details>
      )}
      {p.why && (
        <details>
          <summary>Why it has this form</summary>
          <p><MathText text={p.why} /></p>
        </details>
      )}
      {p.factors.length > 0 && (
        <details>
          <summary>What changes the result</summary>
          <ul className="factors">{p.factors.map((f, i) => (<li key={i}><b>{f.name}.</b> <MathText text={f.effect} /></li>))}</ul>
        </details>
      )}
      {(p.assumptions?.length ?? 0) > 0 && (
        <details>
          <summary>Assumptions</summary>
          <ul className="plain">{p.assumptions!.map((x, i) => (<li key={i}><MathText text={x} /></li>))}</ul>
        </details>
      )}
      {(p.limits?.length ?? 0) > 0 && (
        <details>
          <summary>When it stops being valid</summary>
          <ul className="plain">{p.limits!.map((x, i) => (<li key={i}><MathText text={x} /></li>))}</ul>
        </details>
      )}
      {p.numerical && (
        <details>
          <summary>A worked numerical, step by step</summary>
          <p><MathText text={p.numerical.problem} /></p>
          <ol className="derive nsteps">
            {p.numerical.steps.map((x, i) => (
              <li key={i} className={x.verified ? '' : 'unv'}><MathText text={x.text} />{x.verified ? <> <b>= {formatNumber(x.result)}{x.unit ? <> <MathText text={unitMath(x.unit)} /></> : null}</b></> : <> <span className="muted small">(not verified by the app: check this step yourself)</span></>}</li>
            ))}
          </ol>
          {p.numerical.answer !== null && <p><b>Answer:</b> {formatNumber(p.numerical.answer)}{p.numerical.unit ? <> <MathText text={unitMath(p.numerical.unit)} /></> : null} <span className="muted small">(each step recomputed by the app)</span></p>}
          {p.numerical.sensitivity.length > 0 && (
            <div className="sens">
              <b>How sensitive is it?</b>
              <ul className="plain">{p.numerical.sensitivity.map((x, i) => (<li key={i}>{x.meaning ? <><MathText text={x.meaning} /> ({x.sym}). </> : null}<MathText text={x.text} /></li>))}</ul>
              <p className="muted small">Worked out by the app from the formula, one input at a time.</p>
            </div>
          )}
        </details>
      )}
      {(p.consider?.length ?? 0) > 0 && (
        <details>
          <summary>What a practitioner must also consider</summary>
          <ul className="plain">{p.consider!.map((x, i) => (<li key={i}><MathText text={x} /></li>))}</ul>
        </details>
      )}
      {p.example && <WorkedExample ex={p.example} stage={stage} />}
    </div>
  )
}

const dateOf = (at: number) => (at > 0 ? ` · ${new Date(at).toLocaleDateString()}` : '')
const FROM_LABEL: Record<TeachVersion['from'], string> = { lesson: 'The original lesson', reteach: 'After a review', another: 'Another way', rebuild: 'After a rebuild' }
const methodLine = (v: TeachVersion) => (METHODS[v.method] ? `This time: ${METHODS[v.method]}` : '')

// Each version draws its own stored figures; only an original lesson with none stored falls back to the current rung's.
const figsOf = (v: TeachVersion, figures?: Rung['figures'], legacy?: Rung['figure']) =>
  v.figures?.length || v.figure ? { figures: v.figures, legacy: v.figure } : v.from === 'lesson' ? { figures, legacy } : {}

// The newest explanation of a step, with every earlier one kept in a closed fold.
function Versions({ now, before, figures, legacy, head }: { head: Ref<HTMLHeadingElement>; now: TeachVersion; before: TeachVersion[]; figures?: Rung['figures']; legacy?: Rung['figure'] }) {
  return (
    <div className="vers">
      <h2 ref={head} tabIndex={-1}>A different way to see it</h2>
      {methodLine(now) && <p className="muted small">{methodLine(now)}</p>}
      <Rich text={now.text} {...figsOf(now, figures, legacy)} />
      {now.why && <p className="muted small">Why: <MathText text={now.why} /></p>}
      <details className="fold">
        <summary>Earlier explanations ({before.length})</summary>
        {before.map((v, i) => (
          <div className="oldv" key={`${v.at}-${i}`}>
            <p className="muted small">{v.method && METHODS[v.method] ? methodLine(v).replace('This time: ', 'Method: ') : FROM_LABEL[v.from]}{dateOf(v.at)}</p>
            <Rich text={v.text} {...figsOf(v, figures, legacy)} />
          </div>
        ))}
      </details>
    </div>
  )
}

export default function ConceptCard(p: Props) {
  const cfg = p.demo ? DEMO_CONFIG : DEFAULT_CONFIG
  const aside = p.aside ?? []
  const given = aside.length ? [...p.evidence, ...aside] : p.evidence // every answer given, counted or not
  const notes = (
    <>
      <Assumptions items={p.assumed ?? []} notes={p.pack?.assumptions} onChange={p.onChangeAssumption} />
      {p.onAnswerAsks && !!p.asks?.length && <CheckThese fold asks={p.asks} onAnswer={p.onAnswerAsks} />}
    </>
  )
  const rungs = useMemo(() => [...(p.pack?.rungs ?? [])].sort((a, b) => a.rung - b.rung), [p.pack])
  const available = rungs.map((r) => r.rung)
  // After the lesson shows: match each teaching part to a real source in the background (once per lesson; the lesson is already readable).
  const matching = useRef(false)
  useEffect(() => {
    const pk = p.pack
    if (!pk || !pk.grounded || pk.matchedAt || !p.onGrounding || matching.current) return
    matching.current = true
    const t = window.setTimeout(() => { void matchSources(pk, { intent: p.intent, title: p.intent.topic, concept: { title: p.conceptTitle, term: p.sourceTerm, oneLine: p.oneLine } }).then((got) => p.onGrounding?.(got)).catch(() => p.onGrounding?.(null)) }, 1500)
    return () => { window.clearTimeout(t); matching.current = false }
  }, [p.pack?.id, p.pack?.matchedAt, !!p.pack?.grounded])
  const srcOn = !!p.pack?.grounded
  const I = p.initial
  const [rungNo, setRungNo] = useState<number | null>(I?.rung ?? null)
  const [phase, setPhase] = useState<Phase>(I?.phase ?? (given.some((e) => e.conceptId === p.conceptId) ? 'explain' : 'overview'))
  const [bridge, setBridge] = useState<Bridge | null>(I?.bridge ?? null)
  const [bridging, setBridging] = useState(false)
  const [guess, setGuess] = useState(I?.guess ?? '')
  const [explainText, setExplainText] = useState<{ style: string; text: string } | null>(I?.explainShown ?? null)
  const [teach, setTeach] = useState<Teach>(() => parseTeach(null)) // what was already taught here, kept on the device
  const [tried, setTried] = useState<string[]>(I?.tried ?? [])
  const [idx, setIdx] = useState(I?.idx ?? 0)
  const [hints, setHints] = useState(I?.hints ?? 0)
  const [lookedIds, setLookedIds] = useState<string[]>(I?.lookedIds ?? []) // questions during which the explanation was opened: kept, whatever step is shown in between
  const [hintsKept, setHintsKept] = useState<Record<string, number>>(I?.hintsKept ?? {}) // hints opened on a question that was left, without an answer, for another step
  const [answer, setAnswer] = useState(I?.answerDraft ?? '')
  const [choice, setChoice] = useState<number | null>(I?.choice ?? null)
  const [result, setResult] = useState<Result>(I?.result ?? null)
  const [busy, setBusy] = useState(false)
  const [pausing, setPausing] = useState(false)
  const marginRef = useRef<HTMLElement>(null)
  const [sideSel, setSide] = useState<'notes' | 'pad' | 'calc' | 'src' | 'why'>('notes')
  const ORDER: Depth[] = ['basic', 'medium', 'advanced', 'ultra']
  const reachedTop = (() => { let t = -1; for (let r = 0; r <= 7; r++) if (rungMastered(p.evidence, p.conceptId, r, cfg)) t = r; return t })()
  // sources follow what the learner has actually covered: papers and research only after the formal levels, not after an overview
  const coveredDepth = ORDER[Math.min(ORDER.indexOf(p.depth), reachedTop >= 7 ? 3 : reachedTop >= 5 ? 2 : reachedTop >= 3 ? 1 : 0)]
  // what exists but is held back until the learner has the groundwork to follow it
  const ahead = [
    ORDER.indexOf(p.depth) >= 1 && reachedTop < 3 ? { what: 'History of the idea', after: levelName(3), why: 'It leans on the numbers and units.' } : null,
    ORDER.indexOf(p.depth) >= 2 && reachedTop < 5 ? { what: 'Research papers', after: levelName(5), why: 'They assume the formulas, derivations and limits, so they would not make sense yet.' } : null,
    ORDER.indexOf(p.depth) >= 3 && reachedTop < 7 ? { what: 'Latest research and open questions', after: levelName(7), why: 'They build on everything before.' } : null,
  ].filter((x): x is { what: string; after: string; why: string } => x !== null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  // A source opens inside the app, above the notes and scratchpad, so the learner reads and writes side by side.
  const [reading, setReading] = useState<Reading | null>(null)
  const [page, setPage] = useState<PageInfo | null>(null)
  const [pageBusy, setPageBusy] = useState(false)
  const openReading = (r: Reading) => {
    setReading(r); setPage(null); setPageBusy(true); setSide('notes')
    readUrl(r.url).then((x) => setPage(x.blocked ? null : x)).catch(() => {}).finally(() => setPageBusy(false)) // sites that do not allow reading fall back to the summary we already hold
  }
  const side = sideSel === 'src' && phase !== 'done' ? 'notes' : sideSel // Read more only exists once the concept is done
  // below 860px the margin sits under the question, so bring new feedback into view
  useEffect(() => {
    if (result && window.matchMedia('(max-width: 999px)').matches) marginRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [result])
  const resultRef = useRef<HTMLDivElement>(null)
  // Check and Next vanish or are disabled when used, which drops the keyboard to the top of the page. Only then is focus put back: on the result, or on the new question.
  useEffect(() => { if (phase === 'practice' && document.activeElement === document.body) (result ? resultRef.current : qRef.current)?.focus({ preventScroll: true }) }, [result, idx, phase])
  // The same for a whole new part (overview, guess, idea, questions, summary, a pause): what was pressed is gone, so go on to the heading of the new part.
  // Only a lost focus is moved: never away from a field someone is typing in, and never when the lesson opens or finds its own place.
  const headRef = useRef<HTMLHeadingElement>(null)
  const part = pausing ? 'pause' : phase
  const lastPart = useRef(part)
  useEffect(() => {
    if (part === lastPart.current) return
    lastPart.current = part
    const el = part === 'practice' || part === 'done' ? qRef.current : headRef.current
    if (byItself.current || !el || (document.activeElement !== document.body && document.activeElement !== el)) return
    el.focus({ preventScroll: true })
    el.scrollIntoView?.({ block: 'nearest' }) // no movement when it is already on the screen
  }, [part])
  // "Another way" stays on the same part, but the button is off while the AI writes. Go on to the new text, or back to the button when nothing came.
  const anotherRef = useRef<HTMLHeadingElement>(null)
  const pressed = useRef<HTMLElement | null>(null)
  const lastText = useRef(explainText)
  useLayoutEffect(() => { if (busy) pressed.current = document.activeElement as HTMLElement | null }, [busy])
  useEffect(() => {
    if (busy || !pressed.current) return
    const from = pressed.current
    pressed.current = null
    const fresh = explainText !== lastText.current && !!explainText
    lastText.current = explainText
    const now = document.activeElement
    if (now !== document.body && now !== from) return
    if (fresh && anotherRef.current) anotherRef.current.focus({ preventScroll: true })
    else if (now !== from && from !== document.body && from.isConnected) from.focus({ preventScroll: true })
  }, [busy, explainText])
  const lastHint = useRef<HTMLLIElement>(null)
  const hintsBefore = useRef(hints)
  useEffect(() => {
    if (hints > hintsBefore.current && document.activeElement === document.body) lastHint.current?.focus({ preventScroll: true }) // that was the last one: its button is gone
    hintsBefore.current = hints
  }, [hints])
  const shownAt = useRef(Date.now())
  const askedRef = useRef(new Set<string>()) // questions the learner has been shown on this card
  useEffect(() => { if (phase === 'practice') askedRef.current.add(`${rungNo}:${idx}`) }, [phase, rungNo, idx])
  useEffect(() => { shownAt.current = Date.now() }, [idx, phase]) // time taken runs from the question appearing
  const [wrongs, setWrongs] = useState(I?.wrongs ?? 0)
  const [err, setErr] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState<number[]>(I?.dismissed ?? [])
  const [batchStart, setBatchStart] = useState(I?.batchStart ?? 0)
  const [taughtThrough, setTaughtThrough] = useState<Set<string>>(new Set()) // open questions a reteach already answered: closed without credit
  const [diag, setDiag] = useState<Diag | null>(I?.diag ?? null)
  const [reasoning, setReasoning] = useState('')
  const [showOrig, setShowOrig] = useState(false)
  const [note, setNote] = useState(I?.note ?? '')
  useEffect(() => { const t = noteRef.current; if (t) { t.style.height = 'auto'; t.style.height = `${Math.max(280, t.scrollHeight + 2)}px` } }, [note, sideSel]) // grows with what is written; the panel scrolls only when it outgrows the screen
  const [ink, setInk] = useState<Record<string, Stroke[]>>(I?.ink ?? {})
  const [reporting, setReporting] = useState<'closed' | 'open' | 'sent'>('closed')
  const [rebuild, setRebuild] = useState<'idle' | 'ask'>('idle')
  const [repPart, setRepPart] = useState('Explanation')
  const [repText, setRepText] = useState('')
  const resumed = !!I && (I.answerDraft.trim().length > 0 || I.guess.trim().length > 0)

  // Save after every change so the learner can stop at any moment and return to this exact spot.
  // The callback is kept in a ref so a new function identity on each parent render cannot retrigger the save.
  // Opening is not a change: what the card starts with, and a place it corrects by itself, is not saved. On another device it would count as newer than what was written there.
  const saveRef = useRef(p.onProgress)
  saveRef.current = p.onProgress
  const known = useRef<unknown[] | null>(null) // the values last loaded or saved
  const byItself = useRef(false)
  const kept = useRef({ note, noteV: I?.noteV, noteParts: I?.noteParts, ink, inkV: I?.inkV })
  useEffect(() => {
    if (rungNo === null) return
    const now = [rungNo, phase, guess, explainText, tried, idx, batchStart, hints, hintsKept, lookedIds, answer, choice, result, wrongs, dismissed, note, ink, diag, bridge]
    if (known.current && now.every((v, i) => Object.is(v, known.current![i]))) return
    const quiet = !known.current || byItself.current
    known.current = now
    byItself.current = false
    if (quiet) return
    const k = kept.current
    kept.current = { note, noteV: note === k.note ? k.noteV : edited(k.noteV, k.note), noteParts: note === k.note ? k.noteParts : undefined, ink, inkV: ink === k.ink ? k.inkV : edited(k.inkV, k.ink) }
    saveRef.current({ rung: rungNo, phase, guess, explainShown: explainText, tried, idx, batchStart, hints, hintsKept, lookedIds, answerDraft: answer, choice, result, wrongs, dismissed, ...kept.current, diag, bridge })
  }, [rungNo, phase, guess, explainText, tried, idx, batchStart, hints, hintsKept, lookedIds, answer, choice, result, wrongs, dismissed, note, ink, diag, bridge])

  // Reopening: the current question comes from the answers on record (the first one in this batch with none), so it cannot drift from the saved position. Runs once, when the step's questions are known.
  const reconciled = useRef(false)
  const qRef = useRef<HTMLDivElement>(null)
  const toQuestion = () => { window.setTimeout(() => qRef.current?.scrollIntoView?.({ block: 'start' }), 120) } // after the page has put itself back at the top
  useEffect(() => {
    const r = rungs.find((x) => x.rung === rungNo)
    if (reconciled.current || !r) return
    reconciled.current = true
    const q = currentQuestion(r.items, given, batchStart)
    const answeredHere = r.items.some((it) => given.some((e) => e.itemId === it.id))
    if (!I && answeredHere && q > 0 && q < r.items.length) { byItself.current = true; setPhase('practice'); setIdx(q); toQuestion() } // progress lost but answers kept: continue at the next question, not the explanation
    else if (I && phase === 'practice') {
      const cur = r.items[idx]
      if (!result && cur && given.some((e) => e.itemId === cur.id)) { // the answer was recorded but the position was not
        byItself.current = true
        if (q >= r.items.length) setPhase('done'); else setIdx(q)
        resetItem()
      }
      toQuestion()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rungs, rungNo])
  // Start every new concept at its gentlest rung: our teaching pattern first, adapt from evidence.
  useEffect(() => {
    if (rungNo === null && available.length) setRungNo(Math.min(...available))
  }, [available, rungNo])

  const rung: Rung | undefined = rungs.find((r) => r.rung === rungNo)
  const protection = inProtection(p.evidence, p.conceptId)
  const mastered = rung ? rungMastered(p.evidence, p.conceptId, rung.rung, cfg) : false
  // Suggest the next step from the latest answers on this idea: mostly wrong means go back over it, otherwise keep practising.
  const lastAnswers = rung ? p.evidence.filter((e) => e.conceptId === p.conceptId && e.rung === rung.rung).sort((a, b) => a.at - b.at).slice(-6) : []
  const suggestion = suggestNext(lastAnswers)

  function resetItem() {
    setHints(0)
    setAnswer('')
    setChoice(null)
    setResult(null)
    setWrongs(0)
    setErr(null)
  }
  // Back on that question, its hints are open again, and count with the answer.
  const curId = rung?.items[idx]?.id
  useEffect(() => { const kept = curId ? hintsKept[curId] : 0; if (kept && phase === 'practice') setHints((h) => Math.max(h, kept)) }, [curId, phase])
  function goRung(n: number) {
    if (curId && hints && !given.some((e) => e.itemId === curId)) setHintsKept((k) => ({ ...k, [curId]: Math.max(hints, k[curId] ?? 0) }))
    setRungNo(n)
    setPhase(given.some((e) => e.conceptId === p.conceptId && e.rung === n) ? 'explain' : 'predict') // a level already worked on skips the guess
    setBridge(null)
    setBridging(false)
    setGuess('')
    setExplainText(null)
    setTried([])
    setDiag(null)
    setReasoning('')
    setShowOrig(false)
    setIdx(0)
    setBatchStart(0)
    resetItem()
  }

  // Hooks must run on every render, so this sits above the early returns below.
  const [trap, setTrap] = useState<{ course: string; pattern: string } | null>(null)
  useEffect(() => {
    let live = true
    if (!diag?.tag) { setTrap(null); return }
    Promise.all([db.courses.toArray(), db.progress.toArray()]).then(([cs, pr]) => { if (live) setTrap(earlierTrap(diag.tag, courseIdOf(p.conceptId), cs, pr)) }).catch(() => {})
    return () => { live = false }
  }, [diag?.tag, p.conceptId])

  useEffect(() => {
    let live = true
    getTeach(p.conceptId).then((t) => { if (live) setTeach(t) }).catch(() => {})
    return () => { live = false }
  }, [p.conceptId, p.pack])

  if (p.loadError && !p.loading)
    return (
      <div className="panel">
        <p className="err">{p.loadError}</p>
        <button onClick={p.onRetry}>Try again</button>
      </div>
    )
  if (p.loading || !p.pack || !rung)
    return (
      <div className="panel">
        <div className="skeleton" />
        <p className="muted">Preparing a lesson on “{p.conceptTitle}” for you…</p>
      </div>
    )

  const items = rung.items
  const item: Item | undefined = items[idx]
  const unanswered = !!item && wrongs === 0 && !given.some((e) => e.itemId === item.id)
  const missRow = item && given.filter((e) => e.itemId === item.id && e.conceptId === p.conceptId && !e.correct).at(-1)
  const shownExplain = explainText?.text ?? rung.explanation
  const showDiag = !!diag && !explainText
  const orig = !explainText && (!diag || showOrig || !diag.reteach) // the extras of the original lesson (hook, example, mix-ups) show only with it
  const newest = latest(teach, rung.rung)
  const before = earlier(teach, rung.rung)
  const useHist = !!newest && before.length > 0 // more than one explanation of this step: newest on top, the rest in a fold
  // storage is the truth: read it, make sure the lesson's own text is kept as the first version, then add to it
  const baseTeach = async () => seedLesson(await getTeach(p.conceptId), rungs, p.pack?.meta?.at ?? 0)
  const saveTeach = async (t: Teach) => { setTeach(t); await putTeach(p.conceptId, t) }
  const ctxOf = (t: Teach) => ({ methodHistory: methodHistory(t.versions, p.evidence.filter((e) => e.conceptId === p.conceptId)), usedMethods: usedMethods(t), alreadyShown: alreadyShown(t, rung.rung), beliefs: t.beliefs })
  const rebuilt = () => { setReasoning(''); setExplainText(null); setDiag(null); setTried([]); setIdx(0); setBatchStart(0); setPhase('explain'); resetItem() }

  // What the learner answered on this rung (first try of each question), newest last. The server grades from its own sealed keys.
  const wrongOf = (r: Evidence) => items.find((i) => i.id === r.itemId)
  const attempts: Attempt[] = p.evidence.filter((e) => e.conceptId === p.conceptId && e.rung === rung.rung).sort((a, b) => a.at - b.at).slice(-8).flatMap((e) => { const it = wrongOf(e); return it?.keyId ? [{ itemId: it.keyId, prompt: it.prompt, learnerAnswer: e.answer ?? '', correct: e.correct, hints: e.hintsUsed }] : [] })
  const lastWrong = attempts.filter((a) => !a.correct).at(-1)
  const weak: Weak = { focus: diag?.focus ?? [], wrong: attempts.filter((a) => !a.correct).map((a) => ({ prompt: a.prompt, learnerAnswer: a.learnerAnswer })) }
  const openStems = items.filter((i) => !given.some((e) => e.itemId === i.id)).map((i) => i.prompt) // the open questions' texts: a figure's readout is masked when it would give one away
  const inlinePlan = (() => { // "Try it" sliders for display formulas in the explanation, then the derivation: 3 per lesson, none that would reveal an open drill
    const pr = rung.practical, d = pr?.drill
    const drills: OpenDrill[] = d ? [{ expr: d.expr, vars: d.vars, answered: p.evidence.some((e) => e.itemId.startsWith(`num:${p.conceptId}:${rung.rung}:`)) }] : []
    const mm = pr ? modelOrReason(pr) : null
    const main = mm && 'model' in mm ? { expr: mm.model.expr, vars: Object.fromEntries(mm.model.params.map((q) => [q.sym, { min: q.min, max: q.max, step: q.step }])) } : undefined
    return planFormulas([splitParts(shownExplain), pr?.derivation ?? []], pr, drills, [pr?.latex ?? '', pr?.formula ?? ''].filter(Boolean), main)
  })()
  const tryAfter = (i: number) => { const m = inlinePlan[0].get(i); return m ? <TryIt model={m} stems={openStems} /> : null }
  const seenPrompts = items.map((i) => i.prompt) // every question of this rung so far, so nothing earlier comes back

  const openIds = (answered: Set<string>) => items.flatMap((i) => (i.keyId && !answered.has(i.keyId) && !taughtThrough.has(i.keyId) ? [i.keyId] : [])) // the rung's questions not yet answered right: the server checks new text against their keys

  async function review() {
    setBusy(true)
    setErr(null)
    let got = false
    try {
      const t0 = await baseTeach()
      const shown = [...alreadyShown(t0, rung?.rung ?? 0).reverse(), rung?.example ?? ''].filter(Boolean).map((t) => t.slice(0, 600))
      const answered = new Set(attempts.filter((a) => a.correct).map((a) => a.itemId))
      const d = await diagnose(p.intent, p.conceptTitle, rung?.rung ?? 0, shown, attempts, openIds(answered), await loadProfile(p.conceptId), guess, ctxOf(t0), lastWrong ? reasoning : undefined)
      // Teach fully: a reteach that states an open question's answer is kept. That question is closed as taught-through (no credit; the fresh questions below replace it).
      const through = [...(d.taughtThrough ?? []), ...(d.reteach ? (rung?.items ?? []).filter((i) => i.keyId && !answered.has(i.keyId) && leaksAny(d.reteach, [i])).map((i) => i.keyId!) : [])]
      if (through.length) setTaughtThrough((s) => new Set([...s, ...through]))
      let t1 = t0
      if (d.reteach) t1 = addVersion(t1, { rung: rung?.rung ?? 0, method: d.method ?? '', text: d.reteach, at: Date.now(), why: d.beliefs?.[0] ?? d.focus[0] ?? 'Your answers on this step', from: 'reteach' })
      if (d.beliefs?.length) t1 = setDiagnosis(t1, d.beliefs, d.breaks ?? '')
      await saveTeach(t1)
      // the diagnosis is kept even if the new questions fail to come
      setDiag(d)
      setReasoning('')
      setShowOrig(false)
      setExplainText(null)
      got = true
      // fresh questions on exactly those weak spots: practice never restarts on the ones already answered
      const start = items.length
      const added = await p.onMore(rung?.rung ?? 0, seenPrompts, 3, { focus: d.focus, wrong: weak.wrong }).catch((e) => { setErr(e.message); return 0 })
      resetItem()
      if (added) { setBatchStart(start); setIdx(start) }
      else { setIdx(start); setErr((e) => e ?? 'No new questions came back. Use “More questions” in a moment.') } // idx past the end: never back to an answered question
      setPhase('explain')
    } catch (e: any) {
      setErr(e.message)
      if (got) { setIdx(items.length); setPhase('explain') }
    } finally {
      setBusy(false)
    }
  }

  // The learner's guess is never graded. First try the stored misconceptions (no call); only then, with saver mode off, one short model call.
  async function submitGuess(skip: boolean) {
    const g = skip ? '' : cleanGuess(guess)
    setGuess(g)
    setPhase('explain')
    if (!g || !rung) return
    const hit = bridgeFromPack(g, p.pack?.misconceptions ?? [])
    if (hit) return setBridge({ text: hit.text, from: 'pack', wrong: hit.wrong })
    if (loadTokenPrefs().saver) return setBridge({ text: SAVER_LINE, from: 'saver' })
    setBridging(true)
    try {
      const text = await getBridge({ intent: p.intent, concept: p.conceptTitle, rung: rung.label, hook: rung.predict, guess: g, wrongIdeas: (p.pack?.misconceptions ?? []).filter((m) => m.wrong).slice(0, 3).map((m) => m.wrong), openIds: openIds(new Set()) })
      setBridge({ text: text && !leaksAny(text, rung.items) ? text : SAVER_LINE, from: text ? 'ai' : 'saver' })
    } catch {
      setBridge({ text: SAVER_LINE, from: 'saver' })
    } finally {
      setBridging(false)
    }
  }

  async function anotherWay() {
    setBusy(true)
    setErr(null)
    try {
      const t0 = await baseTeach()
      const seenBefore = [...alreadyShown(t0, rung?.rung ?? 0).reverse(), rung?.example ?? ''].filter(Boolean).map((t) => t.slice(0, 200)).slice(-6)
      const r = await reexplain(p.intent, p.conceptTitle, shownExplain, explainText?.style ?? 'original', guess, seenBefore, tried.length, { wrongAttempts: weak.wrong, lastDiagnosis: diag?.pattern ?? '', missedIds: attempts.filter((a) => !a.correct).map((a) => a.itemId) }, openIds(new Set(attempts.filter((a) => a.correct).map((a) => a.itemId))), await loadProfile(p.conceptId), ctxOf(t0))
      const through = (rung?.items ?? []).filter((i) => i.keyId && leaksAny(r.text, [i])).map((i) => i.keyId!) // the explanation is kept; the questions it answers are closed without credit
      if (through.length) setTaughtThrough((s) => new Set([...s, ...through]))
      let t1 = addVersion(t0, { rung: rung?.rung ?? 0, method: r.method, text: r.text, at: Date.now(), why: 'You asked for another way', from: 'another' })
      if (r.beliefs.length) t1 = setDiagnosis(t1, r.beliefs, r.breaks)
      await saveTeach(t1)
      setExplainText(r)
      setTried((t) => [...t, r.style])
      if (through.length) await more(1) // a fresh instance replaces each question the explanation answered
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function check() {
    if (!item || !rung) return
    if (item.type === 'number' && parseNumber(answer) === null) {
      setResult({ ok: false, feedback: 'Type a number (units are optional).' })
      return
    }
    const unit = item.type === 'number' && unitProblem(item, answer)
    if (unit) { setResult({ ok: false, feedback: unit }); return }
    if (item.type === 'text' && !answer.trim()) return
    setBusy(true)
    setErr(null)
    let ok = false
    let feedback: string | undefined
    let belief: string | undefined
    let afterwards = ''
    let reference = ''
    try {
      if (item.type === 'mcq' && choice === null) return
      const g = await gradeItem(item, { choice, answer })
      ok = g.ok
      feedback = g.feedback || undefined
      belief = g.belief
      ;({ afterwards, reference } = solutionOf(item, g)) // empty until the answer is right
    } catch (e: any) {
      setBusy(false)
      if (e?.code === 'KEY_GONE') { setErr('This question was retired, so the lesson is being rewritten with fresh questions…'); p.onRenew().then(rebuilt).catch((x) => setErr(x.message)); return } // the server forgot its answer key: rebuild instead of dead-ending
      setErr(e.message)
      return
    }
    setBusy(false)
    // Only the first attempt on an item counts as evidence.
    if (!ok && feedback && leaksAny(feedback, [item])) feedback = SAFE_HINTS[1]
    const seen = given.some((e) => e.itemId === item.id)
    if (wrongs === 0 && !result && !seen) {
      p.onEvidence({ format: item.type, itemId: item.id, conceptId: p.conceptId, rung: rung.rung, kind: item.kind, correct: ok, hintsUsed: hints + (lookedIds.includes(item.id) ? 1 : 0), answer: (item.type === 'mcq' ? item.options?.[choice ?? -1] ?? '' : answer).slice(0, 400), session: sessionId(), at: Date.now(), ms: Date.now() - shownAt.current })
    }
    // a first miss always leaves something to work with: the likely idea behind it, the grader's note, or the first hint
    if (!ok && wrongs === 0 && !feedback && !belief) feedback = openHint()
    if (!ok && wrongs > 0) setHints((h) => Math.max(h, Math.min(wrongs + 1, 3))) // each further miss opens one more hint, never the answer
    setResult({ ok, feedback, belief, afterwards, reference })
    if (!ok) setWrongs((w) => w + 1)
  }

  function openHint(): string {
    setHints((h) => Math.max(h, 1))
    return hints ? 'Look at the hint again, then try once more.' : 'Here is a hint. Try once more.'
  }

  function next() {
    resetItem()
    if (idx + 1 >= items.length) setPhase('done')
    else setIdx(idx + 1)
    toQuestion() // on a phone the page is still down at the notes
  }

  async function more(count?: number) {
    if (!rung) return
    // two or more first-try misses since the last re-teach: the learner needs a new explanation first, then the questions
    const since = Math.max(0, ...teach.versions.filter((v) => v.rung === rung.rung && v.from !== 'lesson').map((v) => v.at))
    if (p.evidence.filter((e) => e.conceptId === p.conceptId && e.rung === rung.rung && !e.correct && e.at > since).length >= 2) return review()
    setBusy(true)
    setErr(null)
    try {
      const start = items.length
      const added = await p.onMore(rung.rung, seenPrompts, count, weak)
      if (!added) throw new Error('No new questions came back. Try again in a moment.')
      setReasoning('')
      setBatchStart(start)
      setIdx(start)
      setPhase('practice')
      resetItem()
      toQuestion()
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const nextRung = available.filter((r) => r > rung.rung).sort((a, b) => a - b)[0]
  const nextState =
    nextRung !== undefined
      ? rungState({ evidence: p.evidence, conceptId: p.conceptId, rung: nextRung, stage: p.intent.stage, available, protection, dismissed, cfg, ceiling: p.ceiling })
      : null
  const ceiling = p.ceiling
  const myRungs = stepsOf({ depth: p.depth, intent: p.intent }, p.conceptId) // the same list Contents and the gate use
  const skip = () => { p.onSkip?.(); if (p.onNext) p.onNext(); else p.shut?.onLook() }
  const complete = conceptComplete(p.evidence, p.conceptId, myRungs, cfg) // every one of them passed
  const leave = p.onNext ? <button className="link" onClick={skip}>Skip to next topic: {p.nextTitle} →</button> : p.shut && (
    <>
      <p className="muted small">“{p.shut.title}” is still closed. It opens after {p.shut.needs.map((t) => `“${t}”`).join(' and ')}.</p>
      <button className="link" onClick={complete ? p.shut.onLook : skip}>{complete ? 'Read what it is about →' : 'Skip this topic for now and read what the next one is about →'}</button>
    </>
  )

  const answeredHere = p.evidence.filter((e) => e.conceptId === p.conceptId && e.rung === rung.rung)
  const correctHere = answeredHere.filter((e) => e.correct).length
  const nextStep =
    phase === 'practice' && item
      ? `Next: question ${idx + 1 - batchStart} of ${items.length - batchStart}. Coming back tomorrow also counts toward understanding it.`
      : phase === 'done'
        ? 'Next: a few more questions, or come back tomorrow.'
        : 'Next: read the idea, then try a question.'

  // Three first-try misses in the last four answers on this step: offer to strengthen the weakest prerequisite first.
  const backId = breakerTarget(p.evidence, p.conceptId, rung.rung, p.prereqs.map((x) => x.id))
  const stepBack = backId ? p.prereqs.find((x) => x.id === backId) ?? null : null

  const hintCap = hintsOffered(p.evidence, p.conceptId)
  const rushing = gaming(p.evidence.filter((e) => e.conceptId === p.conceptId))

  if (pausing)
    return (
      <section className="panel stop" aria-labelledby="stop-h">
        <h2 id="stop-h" ref={headRef} tabIndex={-1}>Good place to stop</h2>
        <ol className="recap">
          <li>
            You worked on “{p.conceptTitle}”: {correctHere} of {answeredHere.length} answered right so far.
          </li>
          <li>{rung.explanation.replace(/\*\*/g, '').split(/(?<=[.!?])\s/)[0]}</li>
          <li>{nextStep}</li>
        </ol>
        <p className="muted small">Your place is saved. Nothing is lost if you close this.</p>
        <div className="row">
          <button className="primary" onClick={p.onHome}>Back to home</button>
          <button onClick={() => setPausing(false)}>Keep going</button>
        </div>
      </section>
    )

  return (
    <div className="panel">
      <div className="cardhead">
        <button className="link" onClick={p.onCourse}>← {p.conceptTitle.length > 0 ? 'Course' : 'Back'}</button>
        {p.step && <span className="stepno" aria-label={`Topic ${p.step.n} of ${p.step.of}`}>Topic {p.step.n} of {p.step.of}</span>}
        {(phase === 'predict' || phase === 'explain') && rung.rung === Math.min(...available) && <button className="link small" onClick={() => setPhase('overview')}>Overview</button>}
        <button onClick={() => setPausing(true)}>Pause</button>
      </div>
      <p className="muted tiny aibanner">AI-written draft. It can be wrong. Check anything important.</p>
      {p.fromClass && <p className="muted small">From class on {p.fromClass}</p>}
      {resumed && <p className="muted small">You’re back where you left off.</p>}
      {p.cameFrom && <p className="notice small">You are here because <b>{p.cameFrom.title}</b> kept slipping, and it builds on this. A short strengthen, then back. <button type="button" className="link" onClick={() => p.onGoTo(p.cameFrom!.id)}>Back to {p.cameFrom.title}</button></p>}
      <div className="rungbar" role="group" aria-label={`${myRungs.filter((r) => rungPassed(p.evidence, p.conceptId, r, cfg)).length} of ${myRungs.length} steps passed`}>
        {rungs.map((r) => {
          const st = rungState({ evidence: p.evidence, conceptId: p.conceptId, rung: r.rung, stage: p.intent.stage, available, protection, dismissed: [], cfg, ceiling: p.ceiling })
          const clickable = st === 'mastered' || st === 'learning' || st === 'offered'
          return (
            <button key={r.rung} className={`chip ${r.rung === rung.rung ? 'on' : ''} ${st}`} disabled={!clickable} onClick={() => { if (r.rung !== rung.rung) goRung(r.rung) }} aria-current={r.rung === rung.rung ? 'step' : undefined} title={st}>
              {st === 'mastered' ? '✓ ' : ''}
              {r.label}
            </button>
          )
        })}
      </div>

      {showSlowDown(p.evidence, p.conceptId, phase) && (
        <div className="notice">
          Let’s slow down. That was a tough stretch, and it’s fine. Try “Explain another way”, or take a short break.
        </div>
      )}

      <div className="workbench">
        <div className="work">
      {phase === 'overview' && notes}
      {phase === 'overview' && (
        <AboutLesson pack={p.pack} conceptId={p.conceptId} title={p.conceptTitle} oneLine={p.oneLine} concepts={p.courseConcepts ?? []} goal={p.intent.goal} needsFirst={p.pack.needsFirst} buildsOn={p.pack.buildsOn ?? []} onStart={() => setPhase('predict')} head={headRef} />
      )}
      {phase === 'predict' && (
        <div className="guess">
          <h1 className="h2" ref={headRef} tabIndex={-1}>{p.conceptTitle}</h1>
          {notes}
          {rung.predict && <p className="lead"><MathText text={rung.predict} /></p>}
          {rung.why && <p><b>Why this matters. </b>{rung.why}</p>}
          <label htmlFor="guess"><b>{rung.situation ? <MathText text={rung.situation} /> : 'What do you think is going on?'}</b> <span className="muted small">A short guess is fine. It is never marked.</span></label>
          <textarea id="guess" rows={3} maxLength={MAX_GUESS} value={guess} onChange={(e) => setGuess(e.target.value)} placeholder="Your best guess, in your own words" />
          <div className="row">
            <button className="primary" onClick={() => submitGuess(false)} disabled={cleanGuess(guess).length < 3}>Show me the idea</button>
            <button type="button" onClick={() => submitGuess(true)}>I don’t know yet</button>
            <span className="muted small">{guess.length} / {MAX_GUESS}</span>
          </div>
        </div>
      )}

      {phase === 'explain' && (
        <>
          <h1 className="h2" ref={headRef} tabIndex={-1}>{p.conceptTitle}</h1>
          {!(diag && showDiag) && notes}
          {diag && showDiag && (
            <>
              <div className="example">
                <b>Where it went wrong</b>
                <p><MathText text={diag.pattern} /></p>
                {trap && <p className="muted small">You hit this kind of trap before in {trap.course}: {trap.pattern}</p>}
                {diag.beliefs?.map((b) => <p key={b}><MathText text={/^you think\b/i.test(b) ? b.replace(/^you think/i, 'You may think') : `You may think: ${b}`} /></p>)}
                {diag.breaks && <p className="muted small">Where that breaks: <MathText text={diag.breaks} /></p>}
              </div>
              {diag.reteach && !useHist && <Rich text={diag.reteach} />}
              {diag.reteach && !useHist && <button type="button" className="link small" onClick={() => setShowOrig(!showOrig)}>{showOrig ? 'Hide the original explanation' : 'Show the original explanation'}</button>}
              {notes}
            </>
          )}
          {orig && rung.predict && <p className="lead"><MathText text={rung.predict} /></p>}
          {orig && guess.trim() && (
            <div className="example">
              <b>From your guess</b>
              <p className="muted small">You guessed: “{guess.trim()}”</p>
              {bridging ? <p className="muted small" role="status">Reading your guess…</p> : bridge && <p><MathText text={bridge.text} /></p>}
            </div>
          )}
          {orig && rung.why && <p><b>Why this matters. </b>{rung.why}</p>}
          {(useHist && newest) || !diag || !showDiag || !diag.reteach || showOrig ? <ReadAloud text={useHist && newest ? newest.text : shownExplain} /> : null}
          {useHist && newest ? <Versions head={anotherRef} now={newest} before={before} figures={rung.figures} legacy={rung.figure} /> : (!diag || !showDiag || !diag.reteach || showOrig) && <Rich text={shownExplain} figures={orig ? rung.figures : undefined} legacy={orig ? rung.figure : undefined} stems={openStems} after={tryAfter} />}
          {rung.terms?.some((t) => t.term && t.plain) ? <details className="small"><summary>Words in this lesson</summary><ul className="plain">{rung.terms.filter((t) => t.term && t.plain).map((t) => <li key={t.term}><b>{t.term}</b>: <MathText text={t.plain} /></li>)}</ul></details> : null}
          {orig && <ConceptImages query={buildSourceQuery(p.sourceTerm || p.conceptTitle, p.intent.subject, p.intent.field)} concept={{ title: p.conceptTitle, term: p.sourceTerm }} course={{ courseTitle: p.intent.topic, subject: p.intent.subject, field: p.intent.field, level: p.intent.level }} />}
          {orig && rung.worked?.map((w, i) => <WorkedSolution key={`${i}-${w.problem}`} w={w} n={i} />)}
          {orig && rung.example && (
            <div className="example">
              <b>Think of it like this: </b>
              <MathText text={rung.example} />
            </div>
          )}
          {orig && (p.pack?.misconceptions ?? []).filter((m) => m.wrong && m.fix).slice(0, 2).length > 0 && (
            <div className="example">
              <b>A common mix-up</b>
              <ul className="plain">{(p.pack?.misconceptions ?? []).filter((m) => m.wrong && m.fix).slice(0, 2).map((m, i) => <li key={i}><MathText text={`${m.wrong} ${m.fix}`} /></li>)}</ul>
            </div>
          )}
          {orig && (p.pack?.meetAgain ?? []).length > 0 && (
            <div className="example">
              <b>You will meet this idea again</b>
              <ul className="plain">{(p.pack?.meetAgain ?? []).map((m, i) => <li key={i}><MathText text={m} /></li>)}</ul>
            </div>
          )}
          {explainText && <p className="muted small">Explained as: {explainText.style}</p>}
          {rung.practical && <PracticalBlock p={rung.practical} tries={inlinePlan[1]} stage={fadeStage(p.evidence, p.conceptId, rung.rung)} open={rung.items.filter((it) => it.type === 'number' && !p.evidence.some((e) => e.itemId === it.id)).map((it) => it.prompt)} />}
          {rung.practical?.drill && <NumericDrill drill={rung.practical.drill} conceptId={p.conceptId} rung={rung.rung} evidence={p.evidence} onEvidence={p.onEvidence} />}
          {err && <p className="err" role="alert">{err}</p>}
          <div className="row">
            {!item && rung.thin && <p className="muted small">This step has only a few questions. Open “Something wrong with this lesson?” and choose Rebuild this lesson for more.</p>}
            {item ? <button className="primary" onClick={() => setPhase('practice')}>Got it, try questions</button>
              : items.length === 0 ? <button className="primary" onClick={() => more()} disabled={busy}>{busy ? 'Writing new questions…' : 'Write my questions'}</button>
              : <button className="primary" onClick={() => setPhase('done')}>Back to the summary</button>}
            <button onClick={anotherWay} disabled={busy}>{busy ? 'Thinking…' : tried.length ? 'Another way again' : 'Explain another way'}</button>
          </div>
        </>
      )}

      {phase === 'practice' && item && (
        <>
          <h1 className="sr">{p.conceptTitle}</h1>
          <div className="muted small" ref={qRef} tabIndex={-1}>
            Question {idx + 1 - batchStart} of {items.length - batchStart} · {item.kind === 'transfer' ? 'new situation' : item.kind === 'why' ? 'explain why' : 'try it'} · <button className="link small" onClick={() => { if (unanswered) setLookedIds((l) => (l.includes(item.id) ? l : [...l, item.id])); setPhase('explain') }}>Show explanation</button>{unanswered && <span className="small"> Counts as one hint</span>}
          </div>
          <div>
              {rung.thin && <p className="muted small">This step has only a few questions. Open “Something wrong with this lesson?” and choose Rebuild this lesson for more.</p>}
              {rushing && <p className="muted small">Slow down for one question: read it, then try before clicking a hint.</p>}
              {item.figure && <Figure figure={item.figure} stems={openStems} />}
              {item.type !== 'mcq' && <p className="lead"><MathText text={item.prompt} /></p>}

              {item.type === 'mcq' && (
                <fieldset className="opts">
                  <legend className="lead"><MathText text={item.prompt} /></legend>
                  {item.options?.map((o, i) => (
                    <label key={i} className={`opt ${choice === i ? 'sel' : ''}`}>
                      <input type="radio" name="o" disabled={!!result?.ok} checked={choice === i} onChange={() => { setChoice(i); setResult(null) }} />
                      <MathText text={o} />
                    </label>
                  ))}
                </fieldset>
              )}
              {item.type === 'number' && (
                <>
                  <label className="sr" htmlFor="ans">Your answer</label>
                  <input id="ans" className="line" inputMode="decimal" placeholder={`Your answer${item.answerUnit ? ` (${item.answerUnit})` : ''}`} value={answer} onChange={(e) => { setAnswer(e.target.value); setResult(null) }} onKeyDown={(e) => e.key === 'Enter' && check()} />
                </>
              )}
              {item.type === 'text' && (
                <>
                  <label className="sr" htmlFor="ans">Your answer</label>
                  <textarea id="ans" rows={3} placeholder="Explain in your own words" value={answer} onChange={(e) => { setAnswer(e.target.value); setResult(null) }} />
                </>
              )}
              {err && <p className="err" role="alert">{err}</p>}

              <div className="row">
                {!result?.ok && (
                  <button className="primary" onClick={check} disabled={busy || (item.type === 'mcq' ? choice === null : !answer.trim())}>
                    {busy ? 'Checking…' : 'Check'}
                  </button>
                )}
                {!result?.ok && hints < hintCap && <button onClick={() => setHints(hints + 1)}>{hints === 0 ? 'Give me a hint' : 'Another hint'}</button>}
                {!result?.ok && hints >= hintCap && hints < 3 && <span className="muted small">Try it before using another hint.</span>}
                {(result?.ok || wrongs >= 2) && <button className="primary" onClick={next}>Next</button>}
              </div>
          </div>
        </>
      )}

      {phase === 'done' && (
        <>
          {srcOn && <SourcesPanel sources={p.pack.sources ?? []} groundShare={(() => { const g = groundCounts(p.pack); return g.parts ? g.cited / g.parts : 0 })()} query={p.conceptTitle} />}
          <h1 className="h2" ref={qRef} tabIndex={-1}>{mastered ? `You’ve got “${rung.label}”` : 'Good work so far'}</h1>
          {mastered ? (
            <p className="body">
              You showed it on new questions, including a new situation and a “why”. That counts as understanding, not memorising.
              {nextState === 'offered' && ' There is a next layer, whenever you want it.'}
            </p>
          ) : (
            <p className="body">
              {p.demo
                ? 'Not at “understood” yet. A few more questions will show it.'
                : 'Understanding needs to hold up over time. Come back later with fresh questions, or try some more now.'}
            </p>
          )}
          {err && <p className="err" role="alert">{err}</p>}
          {nextRung === undefined && p.stepsError !== undefined && (p.stepsError === '' ? <p className="muted small" role="status">Writing the next steps…</p> : (
            <div className="invite" role="status">
              <p>The next steps of this topic could not be written. {p.stepsError}</p>
              <button onClick={p.onRetrySteps}>Try again</button>
            </div>
          ))}
          {mastered && nextState === 'offered' && nextRung !== undefined && (
            <div className="invite">
              <p>
                <b>Next layer:</b> {rungs.find((r) => r.rung === nextRung)?.label}. About 10 minutes.
              </p>
              <div className="row">
                <button className="primary" onClick={() => goRung(nextRung)}>Go deeper</button>
                <button onClick={() => { setDismissed([...dismissed, nextRung]); qRef.current?.focus({ preventScroll: true }) }}>Not now</button>
              </div>
            </div>
          )}
          {mastered && (nextRung === undefined || nextState === 'wonder') && p.pack.wonder && (
            <div className="wonder">
              <b>A question to carry with you</b>
              <p>{p.pack.wonder}</p>
              <p className="muted small">No need to answer. It opens up when you’re ready for it.</p>
            </div>
          )}
          {!mastered && (
            <>
              {suggestion === 'review' && lastWrong && (
                <details className="about">
                  <summary>Tell us how you reasoned (optional)</summary>
                  <p className="small">{lastWrong.prompt}</p>
                  {lastWrong.learnerAnswer && <p className="small">Your answer was “{lastWrong.learnerAnswer}”</p>}
                  <label htmlFor="review-reasoning" className="small">What led to your last incorrect answer?</label>
                  <textarea id="review-reasoning" rows={3} maxLength={300} disabled={busy} value={reasoning} onChange={(e) => setReasoning(e.target.value)} placeholder="Describe the step you took, or say if you guessed or misread it." />
                  <p className="muted small">Included when you review the idea again.</p>
                </details>
              )}
              <p className="body"><b>Suggested next:</b> {suggestion === 'next' ? 'You have shown enough on this idea. Move on, or try a few more.' : suggestion === 'review' ? 'Go over the idea once more. Your latest answers show it is not clear yet.' : 'Try a few fresh questions. You are close.'}</p>
              <div className="row">
                {suggestion === 'next' ? (
                  <>
                    {nextState === 'offered' && nextRung !== undefined && <button className="primary" onClick={() => goRung(nextRung)}>Next step: {rungs.find((r) => r.rung === nextRung)?.label} →</button>}
                    {!complete ? leave : p.onNext ? <button className="primary" onClick={p.onNext}>Next topic: {p.nextTitle} →</button> : p.shut ? leave : <><span className="body">You have finished this course.</span><button className="primary" onClick={p.onCourse}>Back to the course</button></>}
                    <button className="link" onClick={() => more(3)} disabled={busy}>{busy ? 'Writing new questions…' : 'A few more questions first'}</button>
                  </>
                ) : suggestion === 'review' ? (
                  <>
                    <button className="primary" onClick={review} disabled={busy}>{busy ? 'Looking at your answers…' : 'Review the idea again'}</button>
                    <button onClick={() => more()} disabled={busy}>{busy ? 'Writing new questions…' : 'More questions'}</button>
                    {leave}
                  </>
                ) : (
                  <>
                    <button className="primary" onClick={() => more()} disabled={busy}>{busy ? 'Writing new questions…' : 'More questions'}</button>
                    {leave}
                  </>
                )}
              </div>
            </>
          )}
          {mastered && <Suspense fallback={null}><ExplainBack key={rung.rung} intent={p.intent} concept={p.conceptTitle} rungLabel={rung.label} lesson={rung.explanation} openIds={openIds(new Set(attempts.filter((a) => a.correct).map((a) => a.itemId)))} /></Suspense>}
          {mastered && (p.onNext || p.shut) && <div className="row">{complete && p.onNext ? <button className="primary" onClick={p.onNext}>Next topic: {p.nextTitle} →</button> : leave}</div>}
          {mastered && rung.rung >= ceiling && <p className="muted small">That is as deep as your depth setting goes. Move the slider on the course page to go further.</p>}
          {p.pack.readNext.length > 0 && mastered && (
            <p className="muted small">Suggested reading (titles only, check them yourself): {p.pack.readNext.join(' · ')}</p>
          )}
        </>
      )}
      <details className="fold lessonfix"><summary>Something wrong with this lesson?</summary>
      <div className="report">
        {reporting === 'closed' && <button type="button" className="link small" onClick={() => setReporting('open')}>Report a mistake</button>}
        {reporting === 'closed' && (rebuild === 'ask' ? (
          <span role="group" aria-label="Rebuild this lesson" className="small"> This throws away this lesson and writes a new one. Your answers stay. Rebuild?{' '}
            <button type="button" className="link small" onClick={() => { setRebuild('idle'); p.onRenew().then(rebuilt).catch((x) => setErr(x.message)) }}>Rebuild</button>{' '}
            <button type="button" className="link small" autoFocus onClick={() => setRebuild('idle')}>Cancel</button>
          </span>
        ) : <button type="button" className="link small" onClick={() => setRebuild('ask')}>Rebuild this lesson</button>)}
        {reporting === 'open' && (
          <form onSubmit={(e) => { e.preventDefault(); if (!repText.trim()) return; saveReport({ conceptId: p.conceptId, courseTitle: p.intent.topic, conceptTitle: p.conceptTitle, part: repPart, text: repText.trim(), promptVersion: p.pack?.meta?.promptVersion ?? '', model: p.pack?.meta?.model ?? '' }); setRepText(''); setReporting('sent') }}>
            <label className="small" htmlFor="rep-part">Which part </label>
            <select id="rep-part" value={repPart} onChange={(e) => setRepPart(e.target.value)}>
              {['Explanation', 'A question', 'An answer', 'A source'].map((o) => <option key={o}>{o}</option>)}
            </select>
            <label className="sr" htmlFor="rep-text">What is wrong</label>
            <textarea id="rep-text" rows={3} maxLength={500} placeholder="What is wrong?" value={repText} onChange={(e) => setRepText(e.target.value)} />
            <div className="row"><button type="submit" disabled={!repText.trim()}>Save report</button><button type="button" className="link small" onClick={() => setReporting('closed')}>Cancel</button></div>
          </form>
        )}
        {reporting === 'sent' && <p className="muted small">Saved on this device. Use Settings &gt; Your data to download your backup and send it to the maintainer if you want it reviewed.</p>}
      </div>
      </details>
        </div>
        <aside className="margin" aria-label="Margin notes" ref={marginRef}>
          <div aria-live="polite">
            {phase === 'practice' && item && (
              <>
              {hints > 0 && (
                <ol className="hints">
                  {item.hints.slice(0, hints).map((h, i) => (
                    <li key={i} ref={i === hints - 1 ? lastHint : undefined} tabIndex={-1}>{item.genericHints?.[i] ? 'A general nudge (the specific hint was withheld to avoid giving the answer): ' : ''}<MathText text={h} /></li>
                  ))}
                </ol>
              )}
              {result && (
                <div className={`result ${result.ok ? 'good' : 'bad'}`} ref={resultRef} tabIndex={-1}>
                  <b>{result.ok ? 'Yes, that works.' : 'Not quite yet.'}</b> <MathText text={result.feedback ?? ''} />
                  {result.belief && (
                    <div className="belief">
                      <p className="muted small">A common reason for this choice:</p>
                      <p><MathText text={result.belief} /></p>
                      {wrongs < 2 && <p>If that was your idea, test it against the question and choose again.</p>}
                      {wrongs < 2 && <button className="link" onClick={() => setResult({ ...result, belief: undefined, feedback: openHint() })}>That’s not what I thought</button>}
                    </div>
                  )}
                  {!result.ok && wrongs >= 2 && <p>{hints >= item.hints.length ? 'Those are all the hints. ' : ''}Try again, look at the explanation, or go on: a new question on this idea comes later.</p>}
                  {!result.ok && wrongs < 2 && <button className="retry" onClick={() => { qRef.current?.focus({ preventScroll: true }); qRef.current?.scrollIntoView({ block: 'start' }) }}>Try again</button>}
                  {result.ok && (result.reference || result.afterwards) && <div className="after">{result.reference && <p><b>Full answer: </b><MathText text={result.reference} /></p>}{result.afterwards && <MathText text={result.afterwards} />}</div>}
                  {missRow && p.onAside && (result.ok || wrongs >= 2) && <Contest key={item.id} answer={missRow} question={item.prompt} evidence={p.evidence} aside={aside} onAside={p.onAside} />}
                </div>
              )}
              {stepBack && (
                <div className="notice">
                  <p>This one keeps slipping, and that is fine. It builds on <b>{stepBack.title}</b>. Let’s strengthen that first.</p>
                  <button onClick={() => p.onGoTo(stepBack.id, { id: p.conceptId, title: p.conceptTitle })}>Go to {stepBack.title}</button>
                </div>
              )}
              </>
            )}
          </div>
          {reading && (
            <div className="reader" aria-label="Reading">
              <div className="between"><b className="small">{page?.title || reading.title}</b><button type="button" className="link small" onClick={() => setReading(null)}>Close reading</button></div>
              <div className="readbody">
                {pageBusy && <p className="muted small" role="status">Opening…</p>}
                {page ? <><p className="small">{page.excerpt}…</p><p className="muted small">{page.note}</p></> : !pageBusy && <p className="small">{reading.blurb || 'No preview is available for this page.'}</p>}
                <p className="small"><a href={reading.url} target="_blank" rel="noreferrer noopener">Open the full page in your browser</a></p>
              </div>
            </div>
          )}
          <div className="sidetabs" role="tablist" aria-label="Your workspace">
            {([['notes', 'Notes'], ['pad', 'Scratchpad'], ['calc', 'Calculator'], ...(phase === 'done' ? [['src', 'Read more']] : []), ['why', 'Where this comes from']] as [string, string][]).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={side === id} className={side === id ? 'sel' : ''} onClick={() => setSide(id as 'notes' | 'pad' | 'calc' | 'src' | 'why')}>{label}</button>
            ))}
          </div>
          <div className="sidepanel" role="tabpanel">
            <div hidden={side !== 'calc'}><Calculator key={p.conceptId} /></div>
            {side === 'notes' && (
              <div className="mynote">
                <label className="sr" htmlFor="mynote">Notes in your own words</label>
                <textarea id="mynote" ref={noteRef} placeholder="What would you tell a friend about this? Your own words, kept with this concept." value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            )}
            {side === 'pad' && <Scratchpad key={item?.id ?? 'free'} height={Math.max(180, Math.round(window.innerHeight * (reading ? 0.22 : 0.36)))} strokes={ink[item?.id ?? 'free'] ?? []} onChange={(st) => setInk((m) => ({ ...m, [item?.id ?? 'free']: st }))} />}
            {side === 'src' && phase === 'done' && ahead.length > 0 && (
              <ul className="plain ahead" aria-label="Coming up">
                {ahead.map((a) => <li key={a.what}><span className="lockg"><Lock /></span> <b>{a.what}</b> <span className="muted small">unlock after {a.after}. {a.why}</span></li>)}
              </ul>
            )}
            {side === 'why' && (
              <div className="origin">
                <p><b>The lesson.</b> {p.pack.sources && p.pack.sources.length > 0 ? (() => { const g = groundCounts(p.pack); return `Written by AI from ${p.pack.sources.length} ${p.pack.sources.length === 1 ? 'source' : 'sources'}; ${g.cited} of ${g.parts} parts have a related source. Not checked by a teacher.` })() : 'Written by an AI model as a draft, not checked by a teacher.'} {p.pack.grounding && p.pack.grounding.length > 0 ? <>It was reframed for your level from these pages: {p.pack.grounding.map((g, i) => <span key={g.url}>{i > 0 && ', '}<a href={g.url} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => { e.preventDefault(); openReading({ url: g.url, title: g.title }) }}>{g.title}</a></span>)}.</> : 'No web page was found for it, so it comes from the model\'s general knowledge.'} Numbers in worked examples and drills are calculated by the app, and answers are checked on the server.</p>
                {p.pack.web && p.pack.web.length > 0 && <p><b>From the web.</b> Live search results given to the lesson writer: {p.pack.web.map((g, i) => <span key={g.url}>{i > 0 && ', '}<a href={g.url} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => { e.preventDefault(); openReading({ url: g.url, title: g.title }) }}>{g.title}</a> <span className="muted small">(fetched {g.fetched})</span></span>)}.</p>}
                <p><b>The course plan.</b> {p.basis && p.basis.length > 0 ? <>Built from what these pages say a course like this contains: {p.basis.map((b, i) => <span key={b.url}>{i > 0 && ', '}<a href={b.url} target="_blank" rel="noopener noreferrer nofollow">{b.title || 'page'}</a></span>)}.</> : 'Planned by the AI model from its general knowledge of courses like this, and from any outline or notes you pasted.'}</p>
                <p><b>Read more.</b> Encyclopedia articles come from Wikipedia, research papers from OpenAlex, and the pages you open come from the sites you choose. All have links, and none is rewritten by the AI.</p>
                {(p.pack.meta?.promptVersion || p.pack.meta?.model) && <p className="muted small">Written by {p.pack.meta.model ?? 'an unknown model'}.</p>}
                <p className="muted small">Check anything important against your textbook or the original pages.</p>
              </div>
            )}
            {side === 'src' && phase === 'done' && <SourceCards query={buildSourceQuery(p.sourceTerm || p.conceptTitle, p.intent.subject, p.intent.field)} subject={`${p.intent.subject} ${p.intent.field ?? ''}`} concept={{ title: p.conceptTitle, term: p.sourceTerm }} course={{ courseTitle: p.intent.topic, subject: p.intent.subject, field: p.intent.field, level: p.intent.level }} fallback={p.intent.topic} level={p.intent.level} depth={coveredDepth} onRead={openReading} />}
          </div>
        </aside>
      </div>
    </div>
  )
}
