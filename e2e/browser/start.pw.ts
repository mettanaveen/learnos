// Home pressed in the moment the last lesson is being opened again.
import { expect, test, type Page } from '@playwright/test'
import { setup } from './fake.ts'
import { newCourse, openFirstLesson } from './flow.ts'

const strip = (page: Page) => page.getByRole('region', { name: 'Pick up where you left off' })
const place = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('learnos.resume') ?? '{}').view)
// Presses Home as soon as the button is there: earlier than the saved place of the lesson has been read.
const pressAtOnce = (page: Page) => page.addInitScript(() => {
  if (!sessionStorage.getItem('press-home')) return
  sessionStorage.removeItem('press-home')
  const o = new MutationObserver(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Home'); if (b) { o.disconnect(); b.click(); sessionStorage.setItem('pressed', '1') } })
  o.observe(document, { childList: true, subtree: true })
})

test('Home pressed right after the start stays Home, instead of going back into the last lesson', async ({ page }) => {
  await setup(page)
  await pressAtOnce(page)
  await newCourse(page)
  await openFirstLesson(page)
  await page.waitForTimeout(800)
  await page.evaluate(() => sessionStorage.setItem('press-home', '1'))
  await page.reload()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('pressed'))).toBe('1')
  await page.waitForTimeout(1500)
  await expect(strip(page)).toBeVisible()
  await expect(page.getByText(/Question 1 of/)).toHaveCount(0)
  expect(await place(page)).toBe('home')
  await strip(page).getByRole('button', { name: 'Continue' }).click() // the lesson is still one press away
  await expect(page.getByText(/Question 1 of/)).toBeVisible()
  await page.reload() // without a press the last lesson opens again
  await expect(page.getByText(/Question 1 of/)).toBeVisible()
})
