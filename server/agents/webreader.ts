// Web reader agent. Reads any public web page and returns clean text. Quality is judged by the caller (api.ts), not here.
// Safety rules, in code: https only; public-looking host names only (re-checked after every redirect, max 3); the IP actually connected to
// must not be private or local (checked inside the connection itself, so DNS cannot change between check and use);
// robots.txt is obeyed; size, time and redirect limits; no cookies or credentials sent.
// Copyright rule: callers show a short excerpt and the link, never the whole page.
import dns from 'node:dns/promises'
import https from 'node:https'
import net from 'node:net'
import { defaultTreeAdapter, html as spec, parse, type DefaultTreeAdapterTypes as Tree } from 'parse5'
import { UA } from '../find/cache.ts'

const MAX_BYTES = 1_500_000
const MAX_HTML = 500_000 // the text cleaner only ever sees this much

export interface Page { url: string; host: string; title: string; text: string; note: string }
export class ReadError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

// Obviously-not-public-web names: single label, odd TLDs, non-DNS characters, numeric last label.
export const publicName = (h: string) => /^[a-z0-9.-]+$/.test(h) && h.includes('.') && !/\.(local|localhost|internal|test|invalid|lan|home|corp|intranet|arpa)$/.test(h) && !/\.\d+$/.test(h) && !h.includes('..')

export function privateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split('.').map(Number)
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c <= 2) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113) || a >= 224
  }
  const v = ip.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0]
  if (!net.isIPv6(v)) return true // not an address we understand: refuse
  const mapped = v.match(/^(?:::ffff:|64:ff9b::)(.+)$/) // IPv4-mapped / NAT64, dotted or hex
  if (mapped) {
    const t = mapped[1]
    if (net.isIPv4(t)) return privateIp(t)
    const h = t.split(':').map((x) => parseInt(x, 16))
    return h.length === 2 && h.every((n) => n >= 0 && n <= 0xffff) ? privateIp(`${h[0] >> 8}.${h[0] & 255}.${h[1] >> 8}.${h[1] & 255}`) : true
  }
  return v === '::1' || v === '::' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff') || v.startsWith('2001:db8')
}

// Fetch for the fixed public APIs: https only, redirects followed by hand, and every hop (including the first) must resolve to a public address.
export async function safeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let u = new URL(url)
  for (let hop = 0; hop < 4; hop++) {
    if (u.protocol !== 'https:') throw new Error('blocked: https only')
    const addrs = net.isIP(u.hostname.replace(/^\[|\]$/g, '')) ? [{ address: u.hostname }] : await dns.lookup(u.hostname, { all: true })
    if (addrs.length === 0 || addrs.some((a) => privateIp(a.address))) throw new Error('blocked: private address')
    const r = await fetch(u, { ...init, redirect: 'manual' })
    const loc = r.headers.get('location')
    if (r.status < 300 || r.status >= 400 || !loc) return r
    u = new URL(loc, u)
  }
  throw new Error('too many redirects')
}

// Runs at connect time: the address it returns is the address the socket uses.
function safeLookup(host: string, opts: any, cb: any) {
  dns.lookup(host, { all: true }).then(
    (addrs) => {
      if (addrs.length === 0 || addrs.some((a) => privateIp(a.address))) return cb(new ReadError('BLOCKED', 'That address points to a private network and is blocked.'))
      return opts?.all ? cb(null, addrs) : cb(null, addrs[0].address, addrs[0].family)
    },
    (e) => cb(e),
  )
}

function checkUrl(u: URL): void {
  if (u.protocol !== 'https:') throw new ReadError('BAD_URL', 'Only https links can be read.')
  if (u.port && u.port !== '443') throw new ReadError('BAD_URL', 'Unusual ports are not allowed.')
  if (u.username || u.password) throw new ReadError('BAD_URL', 'Links with a login are not allowed.')
  const host = u.hostname.toLowerCase()
  if (net.isIP(host)) throw new ReadError('BAD_URL', 'Use a normal web address, not an IP number.')
  if (!publicName(host.replace(/\.$/, ''))) throw new ReadError('BAD_URL', 'That is not a public web address.')
}

// robots.txt per RFC 9309: groups by user-agent; the group that names us replaces the "*" group; the longest matching
// rule wins and Allow beats Disallow on a tie; "*" and "$" work as wildcards.
export function robotsAllows(robots: string, path: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; pat: string }[] }[] = []
  let cur: (typeof groups)[number] | null = null
  let lastWasAgent = false
  for (const raw of robots.split(/\r?\n/)) {
    const m = raw.replace(/#.*/, '').trim().match(/^([A-Za-z-]+)\s*:\s*(.*)$/)
    if (!m) continue
    const k = m[1].toLowerCase(), v = m[2].trim()
    if (k === 'user-agent') {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [] }))
      cur.agents.push(v.toLowerCase())
      lastWasAgent = true
    } else {
      lastWasAgent = false
      if (cur && (k === 'allow' || k === 'disallow') && v) cur.rules.push({ allow: k === 'allow', pat: v })
    }
  }
  const ours = groups.filter((g) => g.agents.some((a) => a !== '*' && a.split('/')[0] === 'learnos'))
  const use = ours.length ? ours : groups.filter((g) => g.agents.includes('*'))
  let best = -1
  let allowed = true
  for (const g of use) {
    for (const r of g.rules) {
      const re = new RegExp('^' + r.pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'))
      if (re.test(path) && (r.pat.length > best || (r.pat.length === best && r.allow))) {
        best = r.pat.length
        allowed = r.allow
      }
    }
  }
  return allowed
}

export type Getter = (u: URL, accept: string, signal: AbortSignal, typeOk?: RegExp) => Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>
export interface Io { lookup: (host: string) => Promise<{ address: string }[]>; get: Getter }
const TEXTY = /^(text\/(html|plain)|application\/xhtml\+xml)/i

const get: Getter = (u, accept, signal, typeOk) => {
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname: u.hostname, port: 443, path: u.pathname + u.search, method: 'GET', headers: { 'user-agent': UA, accept }, lookup: safeLookup as any, signal }, (res) => {
      const status = res.statusCode ?? 0
      if (status >= 300 && status < 400) {
        res.resume()
        return resolve({ status, headers: res.headers, body: '' })
      }
      if (typeOk && !typeOk.test(String(res.headers['content-type'] ?? ''))) {
        res.destroy()
        return reject(new ReadError('TYPE', 'Only web pages and plain text can be read here (not PDFs or files).'))
      }
      let got = 0
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => {
        got += c.length
        if (got > MAX_BYTES) {
          res.destroy()
          reject(new ReadError('TOO_BIG', 'That page is too large to read.'))
        } else chunks.push(c)
      })
      res.on('end', () => resolve({ status, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }))
      res.on('error', () => reject(new ReadError('NET', 'The connection dropped while reading.')))
    })
    req.on('error', (e) => reject(e instanceof ReadError ? e : (e as any)?.cause instanceof ReadError ? (e as any).cause : new ReadError('NET', 'Could not reach that site.')))
    req.end()
  })
}

// Hidden text is where prompt injections live: elements a person cannot see are dropped with their children while the parsed tree is read.
// Not covered: external stylesheets, scripts, anything that needs layout (covered text, tiny boxes set by a class), and in <style> anything
// beyond display and visibility set by a plain tag, .class or #id selector (or a list of them). So .a.b, .a .b, [attr], *, :pseudo and nested
// rules are ignored, as are @-rules other than @media all/screen and @layer. When two plain rules disagree the usual order decides
// (!important, then id, class, tag, then the later one); a complex selector that shows the element again is not seen, so its text stays dropped.
// A <style> beyond MAX_HTML (or MAX_NODES, below) is not seen either.
const DROP = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'title', // never page text
  'datalist', 'noembed', 'noframes', 'audio', 'video', 'canvas', 'rp', 'annotation', 'annotation-xml']) // browsers do not draw what is inside these
const FRAME = new Set(['nav', 'header', 'footer', 'aside', 'form']) // visible, but not the page's own text
const LINE = new Set(['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr', 'br'])
const HIDDEN_CSS = /display\s*:\s*none|font-size\s*:\s*0(?![.\d]*[1-9])|opacity\s*:\s*0(?![.\d]*[1-9])|(?:left|top|right|text-indent|margin-left)\s*:\s*-\d{3,}|(?:width|height)\s*:\s*0(?:px|em|%)?\s*(?:;|"|'|$)|clip\s*:\s*rect\(\s*0|clip-path\s*:\s*inset\(\s*(?:100|50)%|(?:^|[\s;"'])color\s*:\s*transparent/i
// Text coloured like its own background (inline styles only) cannot be read either.
const WHITE = /^(?:#f{3}(?:f{3})?|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\)|#f{3}f{3}f{2})$/i
function sameColour(sty: string): boolean {
  const get = (re: RegExp) => sty.match(re)?.[1]?.trim().replace(/\s*!important$/i, '')
  const fg = get(/(?:^|[\s;"'])color\s*:\s*([^;"']+)/i)
  const bg = get(/background(?:-color)?\s*:\s*([^;"']+)/i)
  return !!fg && !!bg && (fg.toLowerCase() === bg.toLowerCase() || (WHITE.test(fg) && WHITE.test(bg)))
}

// CSS made safe to cut at { } ; and commas: comments gone, strings and url() emptied, escapes resolved (an escaped sign becomes a private-use
// character, so "\{" cannot pass for a brace; plain() turns it back), spaces collapsed.
const CSS_NOISE = /\/\*[\s\S]*?(?:\*\/|$)|<!--|-->|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?|url\((?!\s*["'])[^)]*\)?|\\(?:([0-9a-f]{1,6})\s?|([\s\S]))/gi
const cleanCss = (css: string) => css.replace(CSS_NOISE, (m, hex?: string, ch?: string) => {
  if (m[0] !== '\\') return m[0] === '"' || m[0] === "'" ? '""' : /^u/i.test(m) ? 'url()' : ' '
  const n = hex ? parseInt(hex, 16) : ch!.codePointAt(0)!
  const c = n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '\ufffd'
  return n < 128 && !/[\w-]/.test(c) ? String.fromCharCode(0xe000 + n) : c
}).replace(/\s+/g, ' ')
const plain = (s: string) => s.replace(/[\ue000-\ue07f]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xe000))

// What a set of declarations says about display and visibility. `w` is the weight: a higher or equal one replaces it.
interface Said { v: string; w: number }
interface Look { display?: Said; visibility?: Said }
const VALUE = { display: /^(?:none|contents|block|flow-root|list-item|ruby|math|(?:inline-)?(?:block|flex|grid|table)|inline|table-[a-z-]+|-webkit-(?:inline-)?box|inherit|initial|unset|revert|revert-layer)$/, visibility: /^(?:visible|hidden|collapse|inherit|initial|unset|revert|revert-layer)$/ }
const INLINE = 5e8 // a style attribute beats every selector
const IMPORTANT = 1e9
function say(look: Look, prop: 'display' | 'visibility', s?: Said) {
  if (s && s.w >= (look[prop]?.w ?? 0)) look[prop] = s
}
function declare(look: Look, decl: string) {
  const at = decl.indexOf(':')
  const prop = decl.slice(0, Math.max(at, 0)).trim().toLowerCase()
  if (prop !== 'display' && prop !== 'visibility') return
  const [v, bang] = decl.slice(at + 1).toLowerCase().split('!', 2).map((x) => x.trim())
  if (VALUE[prop].test(v) && (bang === undefined || bang === 'important')) say(look, prop, { v, w: bang ? IMPORTANT : 0 }) // a browser ignores a value it does not know
}

interface Rules { by: Map<string, Look>; n: number } // by '.class', '#id' or tag; n counts rules, for "the later one wins"
const SIMPLE = /^([.#]?)((?:[\w-]|[^ -~])+)$/ // [^ -~]: any non-ASCII character, allowed in names
const RANK: Record<string, number> = { '': 0, '.': 1e8, '#': 2e8 }
// One pass over a stylesheet. Each open { is a frame: a group that may hold rules, or one rule with its declarations.
function readCss(css: string, rules: Rules, fold: (s: string) => string) {
  const stack: { group: boolean; sel: string; look: Look }[] = []
  const close = () => {
    const f = stack.pop()
    if (!f || !f.sel || (!f.look.display && !f.look.visibility)) return
    rules.n++
    let depth = 0
    const sel = f.sel.replace(/[()[\],]/g, (c) => (c === ',' ? (depth > 0 ? ' ' : c) : ((depth += c === '(' || c === '[' ? 1 : -1), c))) // only commas outside brackets split the list
    for (const one of sel.split(',')) {
      const m = SIMPLE.exec(one.trim())
      if (!m) continue
      const key = m[1] ? m[1] + fold(plain(m[2])) : m[2].toLowerCase()
      if (key === 'html' || key === 'body') continue // pages hide themselves until a script runs; the reader still wants them
      const look = rules.by.get(key) ?? {}
      for (const p of ['display', 'visibility'] as const) { const s = f.look[p]; say(look, p, s && { v: s.v, w: s.w + RANK[m[1]] + rules.n }) }
      rules.by.set(key, look)
    }
  }
  let from = 0
  css = cleanCss(css)
  for (const m of css.matchAll(/[{};]/g)) {
    const part = css.slice(from, m.index).trim()
    from = m.index + 1
    const top = stack.at(-1)
    if (m[0] === '{') {
      const open = !top || top.group
      const at = part[0] === '@'
      stack.push({ group: open && at && /^@(?:media (?:only )?(?:all|screen)|layer(?: [\w.-]+)?)$/i.test(part), sel: open && !at ? part : '', look: {} })
    } else {
      if (top?.sel) declare(top.look, part)
      if (m[0] === '}') close()
    }
  }
  if (stack.at(-1)?.sel) declare(stack.at(-1)!.look, css.slice(from)) // the end of the sheet closes whatever is open
  while (stack.length) close()
}

// parse5 follows the browsers' own rules, so unclosed and misnested tags land where a browser would put them. Those rules can also turn a small
// page into millions of elements (every open <b> is repeated in each new <p>), so building stops at MAX_NODES; what was built by then is read.
const MAX_NODES = 200_000
class Enough extends Error {}
function parsePage(html: string): Tree.Document {
  let made = 0
  let doc = defaultTreeAdapter.createDocument()
  const treeAdapter: typeof defaultTreeAdapter = {
    ...defaultTreeAdapter,
    createDocument: () => (doc = defaultTreeAdapter.createDocument()),
    createElement: (tag, ns, attrs) => { if (++made > MAX_NODES) throw new Enough(); return defaultTreeAdapter.createElement(tag, ns, attrs) },
  }
  try { return parse(html, { treeAdapter, sourceCodeLocationInfo: true }) } catch (e) { if (e instanceof Enough) return doc; throw e }
}

const attr = (el: Tree.Element, name: string) => el.attrs.find((a) => a.name === name)?.value
const rawText = (el: Tree.Element) => el.childNodes.map((c) => (c.nodeName === '#text' ? (c as Tree.TextNode).value : '')).join('')
// Loops, not recursion, here and below: a page can be nested deeper than the call stack allows. Template contents are not childNodes, so they are never visited.
function* elements(doc: Tree.Document): Generator<Tree.Element> {
  const todo: Tree.Node[] = [doc]
  for (let n = todo.pop(); n; n = todo.pop()) {
    if ('tagName' in n) yield n
    if ('childNodes' in n) for (let i = n.childNodes.length - 1; i >= 0; i--) todo.push(n.childNodes[i])
  }
}

// gone: dropped with everything inside. shown: visibility, which children inherit but may set again (undefined = inherit).
interface Sight { gone: boolean; shown?: boolean }
function sight(el: Tree.Element, rules: Rules, fold: (s: string) => string): Sight {
  if (attr(el, 'hidden') !== undefined || attr(el, 'popover') !== undefined || attr(el, 'aria-hidden')?.trim().toLowerCase() === 'true') return { gone: true }
  if (el.tagName === 'dialog' && attr(el, 'open') === undefined) return { gone: true }
  const sty = cleanCss(attr(el, 'style') ?? '')
  if (sty && (HIDDEN_CSS.test(sty) || sameColour(sty))) return { gone: true }
  const look: Look = {}
  const keys = [el.tagName, ...(attr(el, 'class') ?? '').split(/\s+/).map((c) => '.' + fold(c)), '#' + fold(attr(el, 'id') ?? '')]
  if (rules.by.size) for (const k of keys) { const r = rules.by.get(k); say(look, 'display', r?.display); say(look, 'visibility', r?.visibility) }
  if (sty) {
    const own: Look = {}
    for (const d of sty.split(';')) declare(own, d)
    for (const p of ['display', 'visibility'] as const) { const s = own[p]; say(look, p, s && { v: s.v, w: s.w + INLINE }) }
  }
  const v = look.visibility?.v
  return { gone: look.display?.v === 'none', shown: v === 'hidden' || v === 'collapse' ? false : v === 'visible' || v === 'initial' ? true : undefined }
}

export function mainText(htmlIn: string): { title: string; text: string } {
  const doc = parsePage(htmlIn.slice(0, MAX_HTML))
  const fold = doc.mode === 'quirks' ? (s: string) => s.toLowerCase() : (s: string) => s // without a doctype, class and id names ignore case
  const rules: Rules = { by: new Map(), n: 0 }
  let title: string | undefined
  for (const el of elements(doc)) {
    if (el.tagName === 'title' && el.namespaceURI === spec.NS.HTML) title ??= rawText(el).replace(/\s+/g, ' ').trim()
    if (el.tagName === 'style' && el.namespaceURI !== spec.NS.MATHML && /^(?:text\/css)?$/i.test(attr(el, 'type') ?? '') && /^\s*(?:all|screen)?\s*$/i.test(attr(el, 'media') ?? '')) readCss(rawText(el), rules, fold)
  }
  const seen = new Map<Tree.Element['attrs'], Sight>() // copies the parser makes of one tag share its attribute list, so each list is judged once
  let out: string[] = []
  let started = false
  const todo: { n: Tree.Node | string; shown: boolean }[] = [{ n: doc, shown: true }]
  for (let t = todo.pop(); t; t = todo.pop()) {
    const { n } = t
    let { shown } = t
    if (typeof n === 'string') { out.push(n); continue }
    if (n.nodeName === '#text') { if (shown) out.push((n as Tree.TextNode).value); continue }
    if (!('childNodes' in n)) continue
    if ('tagName' in n) {
      out.push(' ') // every tag parts words, inline ones too, so "10<sup>6</sup>" never reads as 106
      // An unclosed <nav> or <form> would swallow the rest of the page, so only closed ones are left out.
      if (DROP.has(n.tagName) || (FRAME.has(n.tagName) && n.sourceCodeLocation?.endTag)) continue
      let s = seen.get(n.attrs)
      if (!s) seen.set(n.attrs, (s = sight(n, rules, fold)))
      if (s.gone) continue
      shown = s.shown ?? shown
      if (!started && shown && (n.tagName === 'article' || n.tagName === 'main')) { started = true; out = [] } // the page's own text starts here
      todo.push({ n: LINE.has(n.tagName) ? '\n' : ' ', shown })
    }
    for (let i = n.childNodes.length - 1; i >= 0; i--) todo.push({ n: n.childNodes[i], shown })
  }
  const text = out.join('').replace(/[ \t\u00a0]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim()
  return { title: title ?? '', text }
}

export async function readPage(input: string, io: Io = { lookup: (h) => dns.lookup(h, { all: true }), get }): Promise<Page> {
  let u: URL
  try { u = new URL(input.trim()) } catch { throw new ReadError('BAD_URL', 'That does not look like a web address.') }
  const signal = AbortSignal.timeout(10000) // one deadline for the whole read, not per request
  for (let hop = 0; hop < 4; hop++) {
    checkUrl(u)
    const addrs = await io.lookup(u.hostname).catch(() => [])
    if (addrs.length === 0) throw new ReadError('DNS', 'That address could not be found.')
    if (addrs.some((a) => privateIp(a.address))) throw new ReadError('BLOCKED', 'That address points to a private network and is blocked.')
    // robots.txt: a missing file (404 and other 4xx) means allowed; anything we cannot read cleanly means we do not read.
    const robots = await io.get(new URL('/robots.txt', u), 'text/plain', signal).catch(() => null)
    if (!robots || (robots.status >= 500 || (robots.status >= 300 && robots.status < 400))) throw new ReadError('ROBOTS', 'Could not check what that site allows, so the page was not read.')
    if (robots.status === 200 && !robotsAllows(robots.body, u.pathname + u.search)) throw new ReadError('ROBOTS', 'That site asks automated tools not to read this page.')
    const { status, headers, body } = await io.get(u, 'text/html,text/plain', signal, TEXTY)
    if (status >= 300 && status < 400) {
      const loc = headers.location
      if (!loc || Array.isArray(loc)) throw new ReadError('REDIRECT', 'The page redirected without saying where.')
      u = new URL(loc, u)
      continue
    }
    if (status !== 200) throw new ReadError('HTTP', `The site answered ${status}.`)
    if (!TEXTY.test(String(headers['content-type'] ?? ''))) throw new ReadError('TYPE', 'Only web pages and plain text can be read here (not PDFs or files).')
    if (body.length > MAX_BYTES) throw new ReadError('TOO_BIG', 'That page is too large to read.')
    const html = /html/i.test(String(headers['content-type']))
    const { title, text } = html ? mainText(body) : { title: u.pathname, text: body }
    if (text.length < 80) throw new ReadError('EMPTY', 'There was not enough readable text on that page.')
    return { url: u.toString(), host: u.hostname, title: title.slice(0, 200), text: text.slice(0, 8000), note: 'Read from the open web. Only a short excerpt is shown; open the link for the full page and check its licence.' }
  }
  throw new ReadError('REDIRECT', 'Too many redirects.')
}
