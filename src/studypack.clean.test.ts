// Text from a pack loses HTML tags, never the maths in it.
import { describe, expect, it } from 'vitest'
import { cleanText } from './studypack.ts'

const TAG = /<[a-z!/?]/i

it('keeps maths exactly', () => {
  for (const t of [
    '\\(a<b>c\\)', '$p<q>r$', '$$a<b>c$$', '\\[a<b>c\\]', '$0<x$ and $x>2$', 'Find x with $0<x$ and $x>2$', 'If $x<y$ then $y>x$',
    '\\(0<x\\) and \\(x>2\\)', '\\[ x<y<z \\]', '$a<b$ and $b<c=d$, so $c>a$', '$$\n x<a \\\\ y>b \n$$', 'costs $5 and $10', 'x < y and y > z',
  ]) expect(cleanText(t, 200)).toBe(t)
  expect(cleanText('$$a<b>c$$ and <b>bold</b>', 200)).toBe('$$a<b>c$$ and bold')
  // a name that only begins like an element is maths
  for (const t of ['$n<base$ and $m>2$', '\\(n<input_1\\) and \\(m>2\\)']) expect(cleanText(t, 200)).toBe(t)
})

it('leaves no tag made from maths signs that carries a handler or a link', () => {
  expect(cleanText('$a<b$ onclick=alert(1) $>c$', 200)).toBe('$a< b$ onclick=alert(1) $>c$')
  for (const t of ['$a<b$ x="1"onclick=go() $>c$', '\\(a<b\\)/onmouseover = go() >', '$x<a$ href=javascript:go() $>y$', '$n<base$ style="top:0" $m>2$']) {
    expect(cleanText(t, 200), t).not.toMatch(TAG)
  }
})

it('stays quick on many openers that share one far closer', () => {
  for (const s of ['\\\\$x'.repeat(40000) + ' $', '\\\\$x'.repeat(40000) + '$', '\n' + '\\\\$x'.repeat(40000) + 'x$']) {
    const from = performance.now()
    cleanText(s, 200)
    expect(performance.now() - from).toBeLessThan(1500)
  }
}, 60000)

describe('lets no tag through', () => {
  it('takes real tags out', () => {
    expect(cleanText('<b>Bold</b> <br/> <a href="https://x.org/a">link</a> <img src=x onerror=alert(1)>', 200)).toBe('Bold  link')
    expect(cleanText('<SCRIPT type="text/javascript">alert(1)</SCRIPT><!-- note --><!DOCTYPE html><div hidden class=\'c\'>ok</div >', 200)).toBe('alert(1)ok')
    expect(cleanText('<img src="a"onerror=alert(1)>', 200)).toBe('')
    expect(cleanText('<a href=https://x.org/a/>link</a>', 200)).toBe('link')
  })
  it('also for tags made to slip past', () => {
    for (const t of [
      '<<b>script>', '<<b>script>alert(1)<</b>/script>', '<scr<b>ipt>x</scr</b>ipt>', '<title><img src=x></title>', '<script><img src=x>', '<a title=">" onclick=x()>y',
      '<a title="> <img src=x onerror=1>', '<!-- > <img src=x>', '<svg/onload=alert(1)>', '<![CDATA[<img src=x>]]>',
      '$<img src=x onerror=alert(1)>$', '\\(<img src=x onerror=alert(1)>\\)', '$$<iframe srcdoc="x">$$', '$x <img src="$" onerror=alert(1)>', "$x <a title='$'>y</a>",
      '$x<a onclick=go()>$', 'costs $5 <img src=x> and $', '$5, so <script>$', '$<b>bold</b>$',
    ]) expect(cleanText(t, 200), t).not.toMatch(TAG)
  })
})

it('stays quick on a megabyte made to stall it', () => {
  const big = (s: string) => s.repeat(Math.ceil(1_000_000 / s.length))
  for (const s of ['<', '<a', '<!--', '<!a', '</', '>', '$', '$$', '\\(', '\\[', '\\$', '$\\', '$<a x=', '<a x=1/', '<<b>', '<b>', '$a<b$ ', '\\(<a \\)', 'x<y ']) {
    for (const t of [big(s), `<a ${big(s)}`, `$$${big(s)}$$`]) {
      const from = performance.now()
      cleanText(t, 200)
      expect(performance.now() - from, s).toBeLessThan(1500)
    }
  }
  const attrs = `<a ${big(' x')}>`, maths = `$$<a ${big('onx ')}$$`
  const from = performance.now()
  cleanText(attrs, 200); cleanText(maths, 200)
  expect(performance.now() - from).toBeLessThan(1500)
}, 60000)
