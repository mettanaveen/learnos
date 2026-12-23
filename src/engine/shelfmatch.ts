// Which shelf a new course goes on. Wrongly merging two fields is worse than an extra shelf, so anything unsure is null.

// Words that say how deep a course goes, not what it is about: "German Basics" is German.
const LEVEL = new Set(['basics', 'fundamental'])

// "Engineering" and "Studies" often change the meaning (Software Engineering, German Studies),
// so they are dropped only after a last word where the short name is known to mean the same field.
const SUFFIX: Record<string, RegExp> = {
  engineering: /^(?:robotics|mechatronics|(?:micro)?electronics?|mechanical|electrical|structural|geotechnical|aerospace|aeronautical|automotive|railway|telecommunication)$/,
  study: /^(?:\p{L}+(?:ics|(?<!techn)ology|graphy)|chemistry|astronomy|history|philosophy|law|music|business|media|film|theatre|theater|gender)$/u,
}

// Plurals that name something other than their singular (Securities is finance, Security is not).
const NOT_PLURAL = new Set(['securities', 'humanities', 'antiquities', 'utilities', 'futures', 'goods', 'customs', 'savings', 'sales', 'blues', 'windows', 'rails', 'pandas'])

// Simple English plurals only. Words in -ics (Mechanics, Genetics) are names of fields, never plurals; short words (Arts, News, AWS) stay too.
const singular = (w: string): string =>
  !/^[a-z]{4,}s$/.test(w) || /(?:ics|ss|us|is)$/.test(w) || NOT_PLURAL.has(w) ? w
  : w.endsWith('ies') ? w.slice(0, -3) + 'y'
  : /(?:ss|x|ch|sh)es$/.test(w) ? w.slice(0, -2)
  : w.slice(0, -1)

const fold = (s: string): string => s.normalize('NFC').trim().toLowerCase()

// Accents and Indic vowel signs are part of the word; so are the signs in C++, C# and F*.
const words = (s: string): string[] =>
  s.normalize('NFKC').toLowerCase().replace(/['’]/g, '').replace(/&/g, ' and ')
    .split(/[^\p{L}\p{M}\p{N}\p{S}#*]+/u).filter(Boolean).map(singular)

// Spacing does not count, except between digits ("1.1" is not "11").
const join = (ws: string[]): string => ws.join(' ').replace(/(?<!\d) | (?!\d)/g, '')

// core: the name without a level word. short: also without Engineering or Studies, when that is safe.
function keys(name: string): { core: string; short: string | null } {
  let ws = words(name)
  if (ws.length > 1 && LEVEL.has(ws.at(-1)!)) ws = ws.slice(0, -1)
  const safe = ws.length > 1 && Object.hasOwn(SUFFIX, ws.at(-1)!) && SUFFIX[ws.at(-1)!].test(ws.at(-2)!)
  return { core: join(ws), short: safe ? join(ws.slice(0, -1)) : null }
}

// Returns the existing shelf to use, or null to make a new one.
export function matchShelf(proposed: string, existing: string[]): string | null {
  const want = fold(proposed)
  if (!want) return null
  // sorted, so the order of the shelves never changes the answer
  const same = existing.filter((e) => fold(e) === want).sort()
  if (same.length) return same.includes(proposed) ? proposed : same[0]

  const p = keys(proposed)
  if (!p.core) return null
  // The suffix may be missing on one side only: Robotics Engineering and Robotics Studies are not the same.
  const near = existing.filter((e) => {
    const k = keys(e)
    return k.core === p.core || k.short === p.core || (k.core !== '' && k.core === p.short)
  }).sort()
  return new Set(near.map(fold)).size === 1 ? near[0] : null
}
