// After a miss: hints, one more each time, never the answer. It is neither on the screen nor in any reply until the learner has it right. Fake AI, no real key.
import { expect, test, type Page } from '@playwright/test'
import { bodies, setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

const fits = (page: Page) => page.evaluate(() => { const m = document.querySelector('#main') ?? document.documentElement; return m.scrollWidth <= m.clientWidth && document.documentElement.scrollWidth <= innerWidth })
const both = async (page: Page, name: string) => { // phone and wide; the phone is left on
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(200); await shot(page, `${name}-wide`); expect(await fits(page)).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200); await shot(page, `${name}-phone`); expect(await fits(page)).toBe(true)
}
const learnt = async (page: Page) => {
  await setup(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await newCourse(page); await openFirstLesson(page)
  for (let n = 0; n < 4; n++) { await answer(page, 'right'); await expect(page.getByText('Yes, that works.')).toBeVisible(); await page.getByRole('button', { name: 'Next', exact: true }).click() }
  await page.waitForTimeout(600)
}
const later = async (page: Page, days: number) => { await page.clock.setSystemTime(Date.now() + days * 864e5); await page.reload(); await page.getByRole('button', { name: 'Home', exact: true }).click() }
const retry = async (page: Page, option: RegExp) => { await page.getByRole('radio', { name: option }).check(); await page.getByRole('button', { name: 'Check again' }).click() }

test('mixed review: misses bring hints, never the answer; a right try brings the answer and why', async ({ page }) => {
  await learnt(page); await later(page, 1)
  await page.getByRole('button', { name: /^One question from last time/ }).click()
  await page.getByRole('radio', { name: /^a smaller / }).check()
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(page.getByText(/^Try again with the hint/)).toBeVisible()
  expect(await page.evaluate(() => document.activeElement?.className)).toContain('result') // the keyboard stays in place
  await expect(page.getByText(/Full answer/)).toHaveCount(0)
  await both(page, 'right-mixed-miss')
  bodies.length = 0
  for (const [k, o] of [/^no change/, /^a random/, /^a smaller /].entries()) { await retry(page, o); await expect(page.getByText(/^Hint /)).toHaveCount(Math.min(k + 2, 3)); await expect(page.getByText(/This topic comes back later/)).toBeVisible() }
  await expect(page.getByText(/Full answer|Because a larger/)).toHaveCount(0)
  expect(bodies.filter((b) => b.includes('"verdict"')).join()).not.toMatch(/a larger|Because/)
  await both(page, 'right-mixed-hints')
  await retry(page, /^a larger /)
  await expect(page.getByText(/Full answer/)).toBeVisible(); await expect(page.getByText(/Because a larger/)).toBeVisible()
  await both(page, 'right-mixed-shown')
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByText('Done — 0 of 1 right')).toBeVisible()
})
test('did it stick: “I don’t remember” brings hints, and only the first answer is kept', async ({ page }) => {
  await learnt(page); await later(page, 8)
  await page.getByRole('button', { name: /Did it stick\?/ }).click()
  await page.getByRole('button', { name: 'I don’t remember' }).click({ timeout: 15_000 })
  await both(page, 'right-stick-miss')
  bodies.length = 0
  await retry(page, /^a smaller /)
  await expect(page.getByRole('button', { name: 'Check again' })).toBeDisabled() // checked: a new choice is needed
  expect(bodies.filter((b) => b.includes('"verdict"')).join()).not.toMatch(/a larger|Because/)
  await retry(page, /^a smaller /)
  await expect(page.getByText(/Try again, or go on/)).toBeVisible(); await expect(page.getByText(/Full answer/)).toHaveCount(0)
  await both(page, 'right-stick-hints')
  await expect(page.getByRole('button', { name: 'See your page' })).toBeVisible() // the way on
})
test('practice exam: missed questions can be tried again with hints after the result', async ({ page }) => {
  await learnt(page)
  await page.getByRole('button', { name: /Course$/ }).first().click()
  await page.getByText('Independent practice exam').click()
  await page.getByRole('group', { name: 'Topics' }).getByRole('checkbox').first().check()
  await page.getByRole('button', { name: 'Generate exam' }).click()
  // how many questions can be written depends on what was written in the background before: answer all there are, wrongly
  const wrong = page.getByRole('radio', { name: /^a smaller / })
  await expect(wrong.first()).toBeVisible({ timeout: 15_000 })
  const count = await wrong.count(), none = page.getByText(new RegExp(`^0 of ${count} correct$`))
  for (let i = 0; i < count; i++) await wrong.nth(i).check()
  await page.getByRole('button', { name: 'Submit all answers' }).click()
  await expect(none).toBeVisible()
  await page.getByText(/^Try it again with hints/).first().click()
  await page.getByText(/^Try it again with hints/).first().scrollIntoViewIfNeeded()
  await both(page, 'right-exam-miss')
  await retry(page, /^no change/)
  await expect(page.getByText(/^Hint/).first()).toBeVisible(); await expect(page.getByText(/Full answer/)).toHaveCount(0)
  await both(page, 'right-exam-hints')
  await expect(none).toBeVisible()
})
