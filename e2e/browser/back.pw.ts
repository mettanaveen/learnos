// Back lands on the exact spot, whichever Back is used. Fake AI, no real key.
import { expect, test, type Page } from '@playwright/test'
import { setup } from './fake.ts'
import { newCourse, openFirstLesson } from './flow.ts'

test.beforeEach(async ({ page }) => { await setup(page); await page.setViewportSize({ width: 1280, height: 600 }) })
const top = (page: Page) => page.locator('#main').evaluate((e) => Math.round(e.scrollTop))
const down = async (page: Page, y: number) => { await expect.poll(() => page.locator('#main').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(y); await page.locator('#main').evaluate((e, v) => { e.scrollTop = v }, y); await page.waitForTimeout(100); return top(page) }

test('the app Back and the browser Back both return to the same line; Forward works too', async ({ page }) => {
  await newCourse(page)
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible()
  const y = await down(page, 260)
  expect(y).toBeGreaterThan(100)
  await page.locator('.contents .crow button', { hasText: 'Foundations' }).first().evaluate((e) => (e as HTMLElement).click())
  await expect(page.getByRole('button', { name: 'Start the lesson' })).toBeVisible()
  expect(await top(page)).toBe(0) // a new page starts at its top
  await page.getByRole('button', { name: 'Back', exact: false }).last().click()
  await expect(page.getByRole('tab', { name: '1. Learn' })).toBeVisible()
  await expect.poll(() => top(page)).toBe(y)
  await page.goForward()
  await expect(page.getByRole('button', { name: 'Start the lesson' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('tab', { name: '1. Learn' })).toBeVisible()
  await expect.poll(() => top(page)).toBe(y)
  await page.reload() // and a reload keeps the line as well
  await expect(page.getByRole('tab', { name: '1. Learn' })).toBeVisible()
  await expect.poll(() => top(page)).toBe(y)
})

test('Back closes an open window first and stays on the page', async ({ page }) => {
  await newCourse(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.locator('dialog[open]')).toBeVisible()
  await page.goBack()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(page.getByRole('tab', { name: '1. Learn' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: /shelves/i })).toBeVisible()
})

test('a chosen answer is still chosen after leaving the lesson and coming back', async ({ page }) => {
  await newCourse(page)
  await openFirstLesson(page)
  await page.getByText(/^a smaller /).first().click()
  await page.getByRole('button', { name: 'You', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'What you can do' })).toBeVisible()
  await page.goBack()
  await expect(page.getByText(/Question 1 of/)).toBeVisible()
  await expect(page.locator('main input[type=radio]:checked')).toHaveCount(1)
})
