// "Is this answer right?": the lines of a calculation that code has checked, with one result made wrong on purpose, or none.
// Only the named line is wrong in itself: every later line is worked out again from what it shows. Never eval: see calc.ts.
import { calcMatches, evalCalc } from './calc.ts'
import { formatNumber, substSteps, type Numerical } from './numerical.ts'

export interface Line { expr: string; result: number; unit: string }
export interface Planted { lines: Line[]; right: Line[]; wrong: number | null }
const shown = (v: number) => Number(formatNumber(v)) // later lines go on from the number as it is shown

const swaps = (expr: string, a: RegExp, to: Record<string, string>) => [...expr.matchAll(a)].map((m) => expr.slice(0, m.index) + to[m[0]] + expr.slice(m.index + 1))
type Change = (expr: string, right: number, rnd: () => number) => number | null
const swapped = (a: RegExp, to: Record<string, string>): Change => (expr, _right, rnd) => {
  const all = swaps(expr, a, to)
  return all.length ? evalCalc(all[Math.floor(rnd() * all.length)]) : null
}
const CHANGES: Change[] = [
  swapped(/(?<![\d.][eE])[+-]/g, { '+': '-', '-': '+' }), // not the sign of an exponent
  swapped(/[*/]/g, { '*': '/', '/': '*' }),
  (_expr, right) => right * 10,
  (_expr, right) => right / 10,
]

// The lines, with line `at` showing `value` instead of its own result. null: a line cannot be worked out.
function work(n: Numerical, at: number | null, value = 0): Line[] | null {
  const out: Line[] = []
  for (const [i, step] of n.steps.entries()) {
    const { sub, ok } = substSteps(step.expr.replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/−/g, '-'), (k) => (k >= 1 && k <= out.length ? out[k - 1].result : null))
    const v = i === at ? value : ok ? evalCalc(sub) : null
    if (!ok || v === null) return null
    out.push({ expr: sub, result: shown(v), unit: step.unit })
  }
  return out
}

export function plant(n: Numerical, rnd: () => number = Math.random): Planted | null {
  if (n.steps.length < 2 || n.steps.length > 6 || !n.steps.every((s) => s.verified)) return null
  const right = work(n, null)
  if (!right || !right.every((l, i) => calcMatches(String(l.result), n.steps[i].result))) return null // rounding moved a result too far
  if (rnd() < 0.25) return { lines: right, right, wrong: null }
  for (let tries = 0; tries < 10; tries++) {
    const k = Math.floor(rnd() * right.length), line = right[k]
    const v = CHANGES[Math.floor(rnd() * CHANGES.length)](line.expr, line.result, rnd)
    if (v === null || !Number.isFinite(v) || Math.abs(shown(v) - line.result) <= 0.05 * Math.abs(line.result) || calcMatches(line.expr, shown(v))) continue
    const lines = work(n, k, v)
    if (lines) return { lines, right, wrong: k }
  }
  return null
}
