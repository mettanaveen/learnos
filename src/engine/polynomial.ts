// Exact integer polynomials only. Unsupported notation falls back to the existing numerical check.
type Poly = Map<string, bigint>
function combine(a: Poly, b: Poly, op: string): Poly {
  const out: Poly = op === '*' ? new Map() : new Map(a)
  function put(k: string, n: bigint) {
    if (k.length > 32 || out.size > 96 || n.toString().length > 160) throw Error()
    const value = (out.get(k) ?? 0n) + n
    if (value) out.set(k, value)
    else out.delete(k)
  }
  for (const [k,v] of b) {
    if (op === '*') for (const [l,w] of a) put([...l,...k].sort().join(''),w*v)
    else put(k, op === '-' ? -v : v)
  }
  return out
}
function parse(s: string, vars: string[]) {
  if (s.length > 120 || /[^\dA-Za-z\s()*+^-]/.test(s)) throw Error()
  const t = s.match(/\d+|[^\s]/g) ?? []
  let i = 0
  function atom(): Poly {
    const k = t[i++]
    let p: Poly
    if (k === '(') {
      p = sum()
      if (t[i++] !== ')') throw Error()
    } else if (/^\d+$/.test(k)) p = new Map([['',BigInt(k)]])
    else if (vars.includes(k) && /^[a-zA-Z]$/.test(k)) p = new Map([[k,1n]])
    else throw Error()
    if (t[i] === '^') {
      i++
      const n = Number(t[i++])
      if (!(n >= 1 && n <= 8)) throw Error()
      const base = p
      for (let j=1;j<n;j++) p = combine(p,base,'*')
    }
    return p
  }
  function term() {
    const negative = t[i] === '-'
    if (negative) i++
    let p = atom()
    if (negative) p = combine(new Map(),p,'-')
    while (t[i] === '*') { i++; p = combine(p,atom(),'*') }
    return p
  }
  function sum(): Poly {
    let p = term()
    while (t[i] === '+' || t[i] === '-') {
      const op = t[i++]
      p = combine(p,term(),op)
    }
    return p
  }
  const p = sum()
  if (i !== t.length) throw Error()
  return p
}
export function polynomialEqual(a: string, b: string, vars: string[]): boolean | null {
  try { return combine(parse(a,vars),parse(b,vars),'-').size === 0 }
  catch { return null }
}
