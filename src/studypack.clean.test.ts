// Text from a pack loses HTML tags, never maths that merely has < and > in it.
import { expect, it } from 'vitest'
import { cleanText } from './studypack.ts'

it('keeps inequalities', () => {
  for (const t of ['Find x with $0<x$ and $x>2$', 'a<b and c>d', 'If $x<y$ then $y>x$', 'x<y<z and z>0']) expect(cleanText(t, 200)).toBe(t)
})
it('still strips real tags', () => {
  expect(cleanText('<b>Bold</b> <br/> <a href="https://x.org/a">link</a> <img src=x onerror=alert(1)>', 200)).toBe('Bold  link')
  expect(cleanText('<SCRIPT type="text/javascript">alert(1)</SCRIPT><!-- note --><!DOCTYPE html><div hidden class=\'c\'>ok</div >', 200)).toBe('alert(1)ok')
})
it('takes no more than a moment on text made to stall it', () => {
  const nasty = ['<a x=1' + '/x=1'.repeat(26) + '"', '<!--'.repeat(50000), '<!a'.repeat(50000), '<a' + ' x=1'.repeat(50000), '<a'.repeat(50000), '$<a x='.repeat(20000)]
  const from = performance.now()
  for (const t of nasty) cleanText(t, 200)
  expect(performance.now() - from).toBeLessThan(2000)
})
it('keeps maths between dollar signs, and leaves no tag in it', () => {
  expect(cleanText('$p<q>r$', 200)).toBe('$p< q>r$')
  expect(cleanText('$$a<b>c$$ and <b>bold</b>', 200)).toBe('$$a< b>c$$ and bold')
  for (const t of ['$<img src=x onerror=alert(1)>$', '$x <img src="$" onerror=alert(1)>', "$x <a title='$'>y</a>", 'costs $5 <img src=x> and $', '$5, so <script>$']) expect(cleanText(t, 200)).not.toMatch(/<[a-z!\/]/i)
  expect(cleanText('<a href=https://x.org/a/>link</a>', 200)).toBe('link')
})
