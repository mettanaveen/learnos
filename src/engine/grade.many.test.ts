// Journeys for #95: thousands of typed answers made from a known value. A right answer marked wrong is the worst case.
import { describe, expect, it } from 'vitest'
import { gradeNumber } from './grade.ts'
import type { Item } from '../types.ts'

let seed = 95
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31 }
const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1))
const item = (answerNumber: number, answerUnit?: string): Item => ({ id: 'n', kind: 'core', type: 'number', skill: 'calc', prompt: 'p', hints: [], answerNumber, ...(answerUnit ? { answerUnit } : {}) } as unknown as Item)
/** A value with up to 4 significant digits, from a millionth to ten million, either sign. */
const value = () => Number((int(1, 9999) * 10 ** int(-6, 3)).toPrecision(4)) * (rnd() < 0.3 ? -1 : 1)
const plain = (n: number) => String(n).includes('e') ? n.toFixed(12).replace(/0+$/, '').replace(/\.$/, '') : String(n)
const grouped = (n: number, sep: string) => { const [i, d] = plain(Math.abs(n)).split('.'); return (n < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, sep) + (d ? `.${d}` : '') }
const wrong = (rows: [Item, string][], want: boolean) => rows.filter(([i, t]) => gradeNumber(i, t) !== want).map(([i, t]) => `${i.answerNumber} ${i.answerUnit ?? ''}: ${JSON.stringify(t)}`)

describe('right answers are right however they are written', () => {
  it('signs, spaces, commas, thousands, powers of ten and punctuation', () => {
    const rows: [Item, string][] = []
    for (let k = 0; k < 600; k++) {
      const v = value(), s = plain(v), [m, e] = v.toExponential().split('e')
      const forms = [s, `  ${s}  `, `${s}.`, `= ${s}`, s.replace('-', '−'), `${m}e${Number(e)}`, `${m} x 10^${Number(e)}`, `${m}×10^{${Number(e)}}`, `${m} \\times 10^{${Number(e)}}`]
      if (/^-?\d+\.(\d{1,2}|\d{4,})$/.test(s) || /^-?0\.\d+$/.test(s)) forms.push(s.replace('.', ',')) // a comma before three digits groups thousands, except after 0
      if (v > 0) forms.push(`+${s}`)
      for (const f of forms) rows.push([item(v), f])
    }
    for (let k = 0; k < 300; k++) {
      const v = int(1000, 9_999_999) * (rnd() < 0.3 ? -1 : 1)
      for (const f of [grouped(v, ','), grouped(v, ' '), grouped(v, ' '), `${grouped(v, ',')}.0`]) rows.push([item(v), f])
    }
    expect(rows.length).toBeGreaterThan(5000)
    expect(wrong(rows, true)).toEqual([])
  })
  it('fractions and percent', () => {
    const rows: [Item, string][] = []
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
    for (let p = 1; p <= 40; p++) for (let q = 2; q <= 40; q++) {
      if (gcd(p, q) !== 1) continue
      for (const f of [`${p}/${q}`, `${p} / ${q}`, `\\frac{${p}}{${q}}`]) rows.push([item(p / q), f], [item(-p / q), `-${f}`])
      if (p > q) rows.push([item(p / q), `${Math.floor(p / q)} ${p % q}/${q}`])
    }
    for (let n = 1; n <= 100; n++) rows.push([item(n / 100), `${n}%`], [item(n / 100), `${n} percent`], [item(n, '%'), `${n} %`], [item(n, '%'), String(n)])
    expect(wrong(rows, true)).toEqual([])
  })
  it('units, with prefixes and powers', () => {
    // [the unit of the item, the unit typed, how many of the typed unit make one of the item's]
    const units: [string, string, number][] = [['m', 'm', 1], ['m', 'km', 0.001], ['m', 'cm', 100], ['m', 'mm', 1000], ['kg', 'g', 1000], ['s', 'ms', 1000], ['N', 'kN', 0.001], ['J', 'kJ', 0.001], ['W', 'MW', 1e-6], ['Pa', 'kPa', 0.001], ['m/s', 'km/h', 3.6], ['m^2', 'cm^2', 1e4], ['m^3', 'm3', 1], ['kg/m^3', 'kg/m3', 1], ['m/s^2', 'm/s²', 1], ['V', 'mV', 1000], ['A', 'µA', 1e6], ['Hz', 'kHz', 0.001]]
    const rows: [Item, string][] = []
    for (let k = 0; k < 2000; k++) {
      const [unit, typed, factor] = units[k % units.length]
      const v = Number((int(1, 999) * 10 ** int(-2, 2)).toPrecision(3))
      const t = plain(Number((v * factor).toPrecision(10)))
      rows.push([item(v, unit), `${t} ${typed}`], [item(v, unit), `${t}${typed}`], [item(v, unit), plain(v)])
    }
    expect(wrong(rows, true)).toEqual([])
  })
})

describe('the 1% margin', () => {
  it('just inside is right, just outside is wrong', () => {
    const inside: [Item, string][] = [], outside: [Item, string][] = []
    for (let k = 0; k < 1000; k++) {
      const v = value()
      for (const way of [1, -1]) {
        inside.push([item(v), plain(Number((v * (1 + way * 0.0098)).toPrecision(9)))])
        outside.push([item(v), plain(Number((v * (1 + way * 0.0103)).toPrecision(9)))])
      }
      outside.push([item(v), plain(-v)])
    }
    expect(wrong(inside, true)).toEqual([])
    expect(wrong(outside, false)).toEqual([])
  })
  it('empty, wordy and very long answers are not right, and take no time', () => {
    const from = performance.now()
    for (const t of ['', '   ', 'abc', 'I do not know', '4 or 5', '('.repeat(100_000), '-'.repeat(100_000) + '5', '1,'.repeat(100_000), `${' '.repeat(100_000)}5`]) expect(gradeNumber(item(5), t), t.slice(0, 20)).toBe(false)
    expect(performance.now() - from).toBeLessThan(2000)
  })
})
