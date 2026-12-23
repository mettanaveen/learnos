import type { Item, Worked } from '../src/types.ts'
import { cleanFigure } from '../src/engine/figure.ts'
import { evalCalc } from '../src/engine/calc.ts'
import { latexToCalc } from '../src/engine/texcalc.ts'
import { leadingUnit, scaleOf } from '../src/engine/units.ts'
import { groundedShare, keyStems } from '../src/engine/grounded.ts'
import { cleanWorkedSteps } from '../src/engine/workedcarry.ts'

// Question-strength rules and the "why it was needed" part, kept out of seal.ts so that file stays readable.
export const SKILLS = ['predict', 'why', 'read', 'calc', 'apply', 'reverse', 'trace', 'spot-error', 'compare'] as const
export type Skill = (typeof SKILLS)[number]
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export function skillOf(raw: any, o: { read: boolean; trace: boolean; calc: boolean }): Skill | undefined {
  const s = str(raw?.skill).toLowerCase() as Skill
  if (o.trace) return 'trace'
  if (o.read) return 'read'
  if (o.calc) return 'calc'
  return SKILLS.includes(s) ? s : undefined
}

// A number question may carry the calculation behind its answer. Null: the answer is wrong (drop the item). Otherwise the recomputed value, or undefined when there is no usable calc.
export function checkCalc(raw: any, answer: number): number | null | undefined {
  const c = str(raw?.calc)
  if (!c) return undefined
  const v = evalCalc(c)
  if (v === null) return undefined
  return Math.abs(v - answer) > 0.01 * Math.max(Math.abs(answer), Math.abs(v), 1e-9) ? null : v
}

// The correct option (or reference answer) must come from what was taught: at least half its key words appear in the lesson so far.
// Numbers, transfer items, figure items and route questions are exempt (new settings, values read from a picture).
export function answerFromLesson(it: any, lesson: string): boolean {
  if (!it || typeof it !== 'object' || it.kind === 'transfer' || it.type === 'number' || it.trace || it.figure || it.read) return true
  const ci = Number(it.correctIndex)
  const ans = it.type === 'mcq' ? (Array.isArray(it.options) && Number.isInteger(ci) ? str(it.options[ci]) : '') : str(it.referenceAnswer)
  return !ans || groundedShare(ans, lesson) >= 0.5
}
// Items with per-option explanations come first, so a trim keeps them.
export const rankItems = <T extends { type?: unknown; optionWhy?: unknown }>(items: T[]): T[] =>
  [...items].sort((a, b) => Number(a.type === 'mcq' && !Array.isArray(a.optionWhy)) - Number(b.type === 'mcq' && !Array.isArray(b.optionWhy)))

// Notes for the one retry: a rung needs 2 different skills, and an exact figure needs a read or trace item.
// Only applied once the model writes skills at all (older stored output has none).
export function rungNotes(kept: Item[], hasExactFigure: boolean): string[] {
  if (!kept.some((i) => i.skill)) return []
  const notes: string[] = []
  if (new Set(kept.map((i) => i.skill).filter(Boolean)).size < 2) notes.push('Use at least 2 different question skills in this rung.')
  if (hasExactFigure && !kept.some((i) => i.skill === 'read' || i.skill === 'trace')) notes.push('This rung has an exact figure: add a "read" or "trace" question about it.')
  return notes
}

// "Why it was needed": when rung 0 and 1 never mention the limit the concept answers, a short part built from the planner's motive is put first.
export function addMotive(rungs: any[], motive: unknown): void {
  const m = motive && typeof motive === 'object' ? (motive as any) : null
  const clean = (v: unknown, n: number) => str(v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').slice(0, n)
  const from = clean(m?.from, 120), limit = clean(m?.limit, 200).replace(/[.!?]+$/, '')
  if (!limit) return
  const early = rungs.filter((r) => r && (r.rung === 0 || r.rung === 1) && typeof r.explanation === 'string')
  if (!early.length) return
  const have = new Set(keyStems(early.map((r) => r.explanation).join(' ')))
  if (keyStems(limit).filter((w) => have.has(w)).length >= 2) return
  const first = early.sort((a, b) => a.rung - b.rung)[0]
  first.explanation = `**Why it was needed**\n${from ? `${from} had a limit: ` : 'The earlier idea had a limit: '}${limit}.\n\n${first.explanation}`
  const bump = (f: any) => (f && typeof f === 'object' && typeof f.at === 'number' ? { ...f, at: f.at + 1 } : f) // every figure follows one part later
  if (Array.isArray(first.figures)) first.figures = first.figures.map(bump)
}

// What the seal found short in a lesson. Teaching is never removed for these: P3's repair step adds or replaces (see REPAIR_SYSTEM).
export type Defect = {code:'BAD_JSON'|'MISSING_WORKED'|'UNTAUGHT_TERM'|'CALC_MISMATCH'|'FIGURE_INVALID'|'TOO_FEW_ITEMS'|'SKILL_MIX'|'COPIES_TEACHING'|'COPIES_SOURCE', rung?:number, itemId?:string, terms?:string[], idx?:number, reason?:string, have?:number, need?:number, missing?:string[], ref?:string}

// Does the written answer say the value v? Reads LaTeX, 1.8 × 10^6, 3/4, 20% and scaled units (1.5 kJ says 1500), and allows rounding (3 for 2.94).
export function saysValue(answer: string, v: number): boolean {
  const near = (n: number, round = 0) => Math.abs(n - v) <= Math.max(0.01 * Math.max(Math.abs(n), Math.abs(v), 1e-9), Math.min(round, 0.1 * Math.abs(v)))
  const tex = latexToCalc(answer.replace(/\$/g, '').trim())
  const whole = tex && !tex.names.length ? evalCalc(tex.expr) : null
  if (whole !== null && near(whole)) return true
  const t = answer
    .replace(/(\d)(?:,|\\,|\{,\})(?=\d{3}(?!\d))/g, '$1')
    .replace(/\\(?:mathrm|text|textrm|mbox)\s*\{([^{}]*)\}/g, ' $1')
    .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\(?:times|cdot)/g, '×').replace(/\\%/g, '%').replace(/\\[,;:! ]|[$~]/g, ' ').replace(/[−–]/g, '-')
    .replace(/[⁻⁰¹²³⁴-⁹]+/g, (x) => '^' + [...x].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).map((n) => (n < 0 ? '-' : n)).join(''))
  // a number, then maybe ×10^n, /n or ^n; digits inside an exponent, a name or a subscript (s^2, v_2) are not answers
  for (const m of t.matchAll(/(?<![\w.^{-])(-?\d+(?:\.(\d+))?)(?:\s*[×x*·]\s*10\s*\^\s*\{?\s*([+-]?\d+)\s*\}?|e([+-]?\d+)|\s*\/\s*(\d+(?:\.\d+)?)|\s*\^\s*\{?\s*([+-]?\d+)\s*\}?)?/g)) {
    const e = Number(m[3] ?? m[4] ?? 0)
    const n = m[5] ? Number(m[1]) / Number(m[5]) : m[6] ? Number(m[1]) ** Number(m[6]) : Number(m[1]) * 10 ** e
    const round = m[5] || m[6] ? 0 : 0.5 * 10 ** (e - (m[2]?.length ?? 0))
    const k = scaleOf(leadingUnit(t.slice(m.index + m[0].length, m.index + m[0].length + 40)) ?? '')
    if (near(n, round) || near(n * k, round * k)) return true
  }
  return false
}

// Worked solutions: shape checked, figure cleaned, calc recomputed in code. The answer text is never edited: either side may be the wrong one, so a disagreement is flagged for the repair step and marked unchecked for the learner. The calc stays: a second seal must find the disagreement again.
export function cleanWorked(raw: unknown, rung: number): { worked: Worked[]; defects: Defect[] } {
  const defects: Defect[] = []
  const worked: Worked[] = []
  if (!Array.isArray(raw)) return { worked, defects }
  raw.slice(0, 4).forEach((w: any, idx) => {
    const problem = str(w?.problem), writeAs = str(w?.writeAs)
    const answer = typeof w?.answer === 'number' && Number.isFinite(w.answer) ? String(w.answer) : str(w?.answer)
    const steps = cleanWorkedSteps(w?.steps) // per-step expr/result/unit are recomputed here; a step that disagrees keeps its text only
    if (!problem || !steps.length || !answer) { defects.push({ code: 'MISSING_WORKED', rung, idx, reason: 'incomplete worked solution' }); return }
    const out: Worked = { problem, steps, answer, writeAs: writeAs || answer }
    if (steps.some((x: { why: string }) => !x.why)) defects.push({ code: 'MISSING_WORKED', rung, idx, reason: 'a step has no why' })
    if (w.figure) { const f = cleanFigure(w.figure); if (f) out.figure = f; else defects.push({ code: 'FIGURE_INVALID', rung, idx, reason: 'worked figure' }) }
    const unit = str(w?.unit); if (unit) out.unit = unit
    const calc = str(w?.calc)
    if (calc) {
      const v = evalCalc(calc)
      if (v === null || !Number.isFinite(v)) defects.push({ code: 'CALC_MISMATCH', rung, idx, reason: 'calc cannot be computed' })
      else {
        out.calc = calc
        if (!saysValue(answer, v)) {
          out.unchecked = true
          defects.push({ code: 'CALC_MISMATCH', rung, idx, reason: `answer "${answer.slice(0, 40)}" but calc "${calc.slice(0, 40)}" gives ${Number(v.toPrecision(6))}: addWorked with the same "problem" replaces it` })
        }
      }
    }
    worked.push(out)
  })
  return { worked, defects }
}

const NEW_INSTANCE = ['calc', 'apply'], DIFFERENT_WAY = ['reverse', 'read', 'trace', 'spot-error', 'why', 'compare', 'transfer'], METHOD = ['calc', 'apply', 'reverse', 'spot-error', 'read']
// Rung-level defects from the kept items. Only judged once the model writes skills at all (older stored output has none), except the worked rule.
export function rungDefects(rung: number, kept: Item[], o: { hasWorked: boolean }): Defect[] {
  const out: Defect[] = []
  const skills = kept.map((i) => i.skill)
  const methodItems = skills.some((s) => s && METHOD.includes(s))
  if (!o.hasWorked && kept.length && (rung >= 3 || methodItems)) out.push({ code: 'MISSING_WORKED', rung, reason: 'the learner must produce an answer by a method but no solution is worked' })
  if (kept.length < 2) out.push({ code: 'TOO_FEW_ITEMS', rung, have: kept.length, need: 2 })
  if (skills.some(Boolean) || o.hasWorked) {
    const missing: string[] = []
    if (o.hasWorked || methodItems) {
      if (!skills.some((s) => s && NEW_INSTANCE.includes(s))) missing.push('new-instance')
      if (!kept.some((i) => (i.skill && DIFFERENT_WAY.includes(i.skill)) || i.kind === 'transfer' || i.kind === 'why')) missing.push('different-way')
    } else if (new Set(skills.filter(Boolean)).size < 2) missing.push('different-way')
    if (missing.length) out.push({ code: 'SKILL_MIX', rung, missing })
  }
  return out
}
