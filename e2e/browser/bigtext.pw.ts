// Journeys for #95: a learner who has set the browser's text to twice the usual size can read and use every screen.
import { expect, test, type Page } from '@playwright/test'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

// Controls that are cut off sideways, by the window or by a box that does not scroll.
const cutOff = (page: Page) => page.evaluate(() => {
  const root = document.querySelector('dialog[open]') ?? document.body
  const out: string[] = []
  for (const el of root.querySelectorAll<HTMLElement>('button, input:not([type=file]), textarea, select, summary, label.opt, h1, h2')) {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2 || el.closest('.sr') || getComputedStyle(el).visibility === 'hidden') continue
    let left = 0, right = window.innerWidth, scrolls = false
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const x = getComputedStyle(a).overflowX, box = a.getBoundingClientRect()
      if ((x === 'auto' || x === 'scroll') && a.scrollWidth > a.clientWidth + 1 && !a.matches('.pane, main, dialog, .shell')) { scrolls = true; break }
      if (x !== 'visible') { left = Math.max(left, box.left); right = Math.min(right, box.right) }
    }
    // words wider than their own button or heading run over what is beside it
    if (el.matches('button, summary, h1, h2') && getComputedStyle(el).overflowX === 'visible' && el.scrollWidth > el.clientWidth + 4) out.push(`${el.tagName} "${(el.textContent ?? '').trim().slice(0, 40)}" words ${el.scrollWidth} wide in ${el.clientWidth}`)
    if (!scrolls && (r.left < left - 1 || r.right > right + 1)) out.push(`${el.tagName} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}" ${Math.round(r.left)}..${Math.round(r.right)} of ${Math.round(left)}..${Math.round(right)}`)
  }
  const tree = document.querySelector('.contents') // its scrollbar is not drawn, so anything wider than it is simply cut off
  if (tree && !document.querySelector('dialog[open]') && tree.scrollWidth > tree.clientWidth + 4) out.push(`contents ${tree.scrollWidth} wide in ${tree.clientWidth}`)
  return out
})
const check = async (page: Page, name: string) => {
  await page.waitForTimeout(300)
  await shot(page, `bigtext-${page.viewportSize()!.width}-${name}`)
  expect.soft(await cutOff(page), name).toEqual([])
}

for (const [size, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]] as const) {
  test(`text at 200%, ${size}`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize(viewport)
    await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 32 } })
    await setup(page)
    await newCourse(page)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('32px')
    await check(page, 'course')
    await openFirstLesson(page)
    await check(page, 'question')
    await page.getByRole('button', { name: 'Give me a hint' }).click()
    await answer(page, 'wrong')
    await expect(page.getByText('Not quite yet.')).toBeVisible()
    await check(page, 'miss')
    await answer(page, 'right')
    await check(page, 'right')
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    for (let q = 2; q <= 4; q++) { await answer(page, 'right'); await page.getByRole('button', { name: 'Next', exact: true }).click() }
    await check(page, 'done')
    await page.getByRole('button', { name: 'Home', exact: true }).first().click()
    await expect(page.getByText('Due for a look')).toBeVisible()
    await check(page, 'home')
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
    await check(page, 'settings')
  })
}
