import { describe, expect, it } from 'vitest'
import { mainText } from './webreader.ts'

const text = (html: string) => mainText(html).text
const words = (html: string) => text(html).split(/\s+/).join(' ')
const styled = (css: string, body: string) => words(`<!doctype html><style>${css}</style><p>before</p>${body}<p>after</p>`)

describe('mainText: hidden elements', () => {
  it('drops everything inside a hidden element, however it is nested', () => {
    expect(words('<p>a</p><div hidden><div><p>X</p><div>X</div></div>X</div><p>b</p>')).toBe('a b')
    expect(words('<div>a<div style="display:none">X<div>X<span>X</span></div></div>b</div>')).toBe('a b')
    expect(words('<p>a</p><div data-note=">" hidden>X</div><p>b</p>')).toBe('a b')
  })
  it('a hidden element that is never closed ends where a browser ends it', () => {
    expect(words('<p hidden>X<p>seen')).toBe('seen')
    expect(words('<section><div hidden>X<b>X</section>seen')).toBe('seen')
    expect(words('<p>seen</p><div hidden>X<p>X')).toBe('seen')
  })
  it('visibility can be set back by a child, display cannot', () => {
    expect(words('<div style="visibility:hidden">X<b style="visibility:visible">seen</b>X</div>')).toBe('seen')
    expect(words('<div style="display:none">X<b style="display:block;visibility:visible">X</b></div>a')).toBe('a')
  })
  it('aria-hidden, popover, closed dialogs, fallbacks browsers never draw', () => {
    expect(words('<i aria-hidden=" TRUE ">X</i><i aria-hidden="false">a</i><div popover>X</div><dialog>X</dialog><dialog open>b</dialog><video>X</video><datalist><option>X</datalist>')).toBe('a b')
    expect(words('<math><semantics><mi>x</mi><annotation>X</annotation></semantics></math>')).toBe('x')
  })
  it('CSS comments and escapes in a style attribute do not help it hide', () => {
    expect(words('a<p style="display:/**/none">X</p><p style="d\\69splay:none">X</p>')).toBe('a')
  })
  it('words such as "hidden" in other attributes hide nothing', () => {
    expect(words('<p title="a hidden gem" data-style="display:none">seen</p>')).toBe('seen')
  })
  it('template, noscript, script, style and comments, closed or not', () => {
    for (const t of ['template', 'noscript', 'script', 'style']) {
      expect(words(`<p>a</p><${t}><p>X</p></${t}><p>b</p>`), t).toBe('a b')
      expect(words(`<p>a</p><${t}><p>X</p>`), t).toBe('a')
    }
    expect(words('<p>a</p><template><template>X</template>X</template><p>b</p>')).toBe('a b')
    expect(words('<p>a</p><!-- X > X --><p>b</p><!-- X')).toBe('a b')
  })
})

describe('mainText: hidden by a <style> rule', () => {
  it('class, id, tag and lists of them', () => {
    expect(styled('.x{display:none}', '<p class="y x">X</p>')).toBe('before after')
    expect(styled('#x{visibility:hidden}', '<p id=x>X</p>')).toBe('before after')
    expect(styled('aside, .q , I{color:red;DISPLAY : NONE !important}', '<i>X</i><p class=q>X</p>')).toBe('before after')
    expect(styled('.x:hover, .y{display:none}', '<p class=x>seen</p><p class=y>X</p>')).toBe('before seen after')
    expect(styled('.x{display:none', '<p class=x>X</p>')).toBe('before after')
  })
  it('a rule applies wherever the <style> is, but not from a template or for print', () => {
    expect(words('<p>a</p><p class=x>X</p><div hidden><style>.x{display:none}</style></div>')).toBe('a')
    expect(words('<p class=x>seen</p><template><style>.x{display:none}</style></template>')).toBe('seen')
    expect(words('<p class=x>seen</p><style media=print>.x{display:none}</style>')).toBe('seen')
  })
  it('reads @media all/screen and @layer, and skips conditional @-rules', () => {
    expect(styled('@media screen{.x{display:none}} @layer a{.y{display:none}}', '<p class=x>X</p><p class=y>X</p>')).toBe('before after')
    expect(styled('@media print{.x{display:none}} @media (max-width:9px){.x{display:none}} .y{display:none}', '<p class=x>seen</p><p class=y>X</p>')).toBe('before seen after')
  })
  it('the stronger or later rule wins', () => {
    expect(styled('.x{display:none}.x{display:block}', '<p class=x>seen</p>')).toBe('before seen after')
    expect(styled('.x{display:none}', '<p class=x style="display:block">seen</p>')).toBe('before seen after')
    expect(styled('.x{display:none!important}', '<p class=x style="display:block">X</p>')).toBe('before after')
    expect(styled('#i{display:none}.x{display:block}', '<p id=i class=x>X</p>')).toBe('before after')
    expect(styled('.x{display:none;display:nonsense}', '<p class=x>X</p>')).toBe('before after')
  })
  it('strings, comments, escapes and nesting do not confuse it', () => {
    expect(styled('/* } */ .a{content:"}"} @import "a;b{"; <!-- .x{display:none} -->', '<p class=x>X</p>')).toBe('before after')
    expect(styled('.w-\\[1\\,2\\], .\\78 {display:n\\6fne}', '<p class="w-[1,2]">X</p><p class=x>X</p>')).toBe('before after')
    expect(styled('.p{.k{display:none}color:red} .a:not(.b, .k, .c){display:none}', '<p class="k">seen</p>')).toBe('before seen after')
  })
  it('names ignore case only on a page without a doctype', () => {
    expect(styled('.X{display:none}', '<p class=x>seen</p>')).toBe('before seen after')
    expect(words('<style>.X{display:none}</style>a<p class=x>X</p>')).toBe('a')
  })
  it('a page that hides its own body until a script runs is still read', () => expect(styled('body{display:none !important}', '')).toBe('before after'))
})

describe('mainText: text and title', () => {
  it('decodes entities once, in text and title', () => {
    expect(mainText('<title>A &amp; B &amp;lt;</title><p>&lt;b&gt; &amp;lt; &eacute; &#x41;&#66; &#128512; a&nbsp;b</p>')).toEqual({ title: 'A & B &lt;', text: '<b> &lt; é AB 😀 a b' })
  })
  it('takes the page title, not one in a comment or an svg', () => {
    expect(mainText('<!--<title>X</title>--><svg><title>X</title></svg><title>\n Real\n title </title><p>x').title).toBe('Real title')
    expect(mainText('<p>x').title).toBe('')
  })
  it('blocks end a line, tags part words, a comment does not', () => {
    expect(text('<div>one</div><div>two</div>three<br>four').split('\n').map((l) => l.trim())).toEqual(['one', 'two', 'three', 'four'])
    expect(words('<ul><li>one<li>two</ul>10<sup>6</sup> wo<!-- X -->rd')).toBe('one two 10 6 word')
  })
  it('malformed markup keeps its visible words', () => {
    expect(words('<p>5 < 6 and 7 > 3</p>')).toBe('5 < 6 and 7 > 3')
    expect(words('<b><i>one</b>two</i></div></p>three<')).toBe('one two three<')
    expect(words('<table>one<tr><td>two')).toBe('one two')
    expect(words('<p class="x>one</p><p>two</p>')).toBe('')
    expect(text('')).toBe('')
  })
  it('starts at the first article or main, and leaves out closed menus only', () => {
    expect(words('<p>X</p><nav>X</nav><main>a<footer>X</footer></main><p>b</p>')).toBe('a b')
    expect(words('<nav>menu<p>the page')).toBe('menu the page')
  })
})

describe('mainText: large and hostile pages', () => {
  const fill = (unit: string, before = '') => before + unit.repeat(Math.ceil((2_000_000 - before.length) / unit.length))
  const many = (f: (i: number) => string, n: number) => Array.from({ length: n }, (_, i) => f(i)).join('')
  const pages: Record<string, string> = {
    'an ordinary page': fill('<div class="a b"><h2>Head</h2><p style="color:red">Some <b>bold</b> text &amp; a <a href="/x">link</a>.</p><ul><li>one<li>two</ul></div>', '<!doctype html><style>.x{display:none}</style><main>'),
    'unclosed div': fill('<div>'), 'unclosed b': fill('<b>'), 'unclosed unknown tags': fill('<x>'), 'unclosed hidden': fill('<p hidden><div hidden>'), 'misnested': fill('<b><i><u><div></b>'),
    'formatting repeated in every block': many((i) => `<b a${i}>`, 20_000) + '<p>x'.repeat(75_000),
    'one huge class repeated in every block': `<b class="${'a '.repeat(100_000)}">` + '<p>x'.repeat(75_000),
    'text pushed out of a table': fill('a<b>', '<table>'),
    'many attributes': `<p${many((i) => ` a${i}`, 60_000)}>`,
    'many style rules': `<style>${many((i) => `.c${i}{display:none}`, 20_000)}</style><p class="c1 c2">x`,
    'one rule, many selectors and declarations': `<style>${many((i) => `.c${i},`, 30_000)}p{${'display:none;'.repeat(15_000)}}</style><p>x`,
    'unclosed css': `<style>${'@media all{.a{'.repeat(30_000)}</style><p>x`, 'css brackets': `<style>${'(url('.repeat(90_000)}{display:none}</style><p>x`,
    'spaces in a style': `<p style="color:a${' '.repeat(480_000)}b;background:red">x`,
  }
  for (const [name, page] of Object.entries(pages)) it(`${name}: in reasonable time`, () => {
    const t0 = performance.now()
    mainText(page)
    expect(performance.now() - t0).toBeLessThan(5000)
  })
  it('finds visible and hidden text below 50,000 levels', () => {
    expect(words('<div>'.repeat(50_000) + 'deep<p hidden>X')).toBe('deep')
    expect(words('<div hidden>' + '<div>'.repeat(50_000) + 'X')).toBe('')
  })
  it('a page that multiplies its own tags is cut short, not run to the end', () => expect(text(pages['formatting repeated in every block'])).toMatch(/^x[x\s]*$/))
})
