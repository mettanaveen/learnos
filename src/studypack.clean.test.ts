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
