// Home pressed in the moment the last lesson is being opened again.
import { expect, test, type Page } from '@playwright/test'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson } from './flow.ts'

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

test('Settings opened and closed right after the start stays closed after a reload', async ({ page }) => {
  await setup(page)
  await newCourse(page)
  await page.getByRole('button', { name: 'Settings' }).last().click()
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
  await page.waitForTimeout(500)
  // Closes Settings as soon as it is there, which is right after the start.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('closed')) return
    const o = new MutationObserver(() => { const b = [...document.querySelectorAll<HTMLElement>('dialog[open] button')].find((x) => x.textContent?.trim() === 'Close'); if (b) { o.disconnect(); sessionStorage.setItem('closed', '1'); b.click() } })
    o.observe(document, { childList: true, subtree: true, attributes: true })
  })
  let asked = 0 // while developing, React starts the app twice: the second start is the slow one here
  await page.route('**/api/data?*', async (r) => { if (++asked === 2) await new Promise((ok) => setTimeout(ok, 1500)); await r.fallback() })
  await page.reload()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('closed'))).toBe('1')
  await page.waitForTimeout(3000)
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Manage this course')).toBeVisible()
  await page.waitForTimeout(800)
  await expect(page.locator('dialog[open]')).toHaveCount(0)
})

test('starting again finds no damage in what the app itself saved', async ({ page }) => {
  await setup(page)
  await newCourse(page)
  await openFirstLesson(page)
  await answer(page, 'right')
  await page.waitForTimeout(800)
  await page.reload()
  await expect(page.getByText(/Question 1 of/)).toBeVisible()
  const apart = await page.evaluate(() => new Promise((ok, no) => {
    const r = indexedDB.open('learnos')
    r.onerror = () => no(r.error)
    r.onsuccess = () => { const q = r.result.transaction('kept').objectStore('kept').getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result) }; q.onerror = () => no(q.error) }
  }))
  expect(apart).toEqual([])
})
