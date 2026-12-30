// The screens say only what was seen: one step is not the whole topic, and a skipped topic says so. Fake AI, no real key.
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

const both = async (page: Page, name: string) => { for (const [kind, width, height] of [['phone', 390, 844], ['wide', 1280, 800]] as const) { await page.setViewportSize({ width, height }); await page.waitForTimeout(250); await shot(page, `words-${name}-${kind}`); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true) } }
const home = (page: Page) => page.getByRole('button', { name: 'Home', exact: true }).click()
const batch = async (page: Page, which: 'right' | 'wrong') => {
  for (let n = 0; n < 4; n++) {
    await answer(page, which); const next = page.getByRole('button', { name: 'Next', exact: true })
    await expect(page.getByText(/^(Not quite yet|Yes, that works)\.$/)).toBeVisible(); if (!(await next.isVisible())) await page.getByRole('button', { name: 'Check' }).click()
    await next.click()
  }
}
// Answers from the lesson, moved to two days, as if the learner had come back.
const twoDays = (page: Page) => page.evaluate(async () => {
  const d: IDBDatabase = await new Promise((ok) => { const r = indexedDB.open('learnos'); r.onsuccess = () => ok(r.result) }), tx = d.transaction('evidence', 'readwrite'), s = tx.objectStore('evidence'), q = s.getAll()
  q.onsuccess = () => q.result.forEach((e, i) => s.put({ ...e, at: e.at - (i % 2 ? 0 : 2 * 864e5), session: `s${i % 2}` }))
  await new Promise((ok) => { tx.oncomplete = ok }); d.close()
})

test('a topic that is still closed is said to be closed before the learner leaves; the skipped one says "Skipped", also after a reload', async ({ page }) => {
  await setup(page); await newCourse(page); await openFirstLesson(page); await batch(page, 'wrong')
  await expect(page.getByRole('button', { name: /^Skip to next topic/ })).toHaveCount(0)
  await expect(page.getByText(/^“.*Core rules” is still closed\. It opens after “.*Foundations”\.$/)).toBeVisible()
  const leave = page.getByRole('button', { name: 'Skip this topic for now and read what the next one is about →' })
  await leave.scrollIntoViewIfNeeded(); await both(page, 'closed')
  await leave.click()
  await expect(page.getByText('This one opens after the fundamentals.')).toBeVisible()
  const first = page.locator('.contents .crow').first()
  await expect(first).toContainText('Skipped'); await expect(page.locator('.ccount')).toHaveText('0 of 6 topics understood')
  await both(page, 'skipped')
  await page.waitForTimeout(600); await page.reload(); await expect(first).toContainText('Skipped')
  await home(page); await expect(page.locator('.dots i').first()).toHaveAttribute('title', 'Skipped')
})
test('once the first step is understood, "Skip to next topic" opens the next one', async ({ page }) => {
  await setup(page); await newCourse(page); await openFirstLesson(page); await batch(page, 'right')
  await page.getByRole('button', { name: /^Skip to next topic: .*Core rules/ }).click()
  await expect(page.getByRole('button', { name: 'Start the lesson' })).toBeVisible(); await expect(page.getByText('This one opens after the fundamentals.')).toHaveCount(0)
})
test('one step of a topic: "in part" everywhere, and the copies say what they prove', async ({ page }) => {
  await setup(page); await newCourse(page); await openFirstLesson(page); await batch(page, 'right'); await page.waitForTimeout(800)
  await twoDays(page); await page.reload()
  await home(page)
  await expect(page.locator('.dots').first()).toHaveAttribute('aria-label', '0 of 6 topics understood, 1 in part'); await both(page, 'home')
  await page.locator('.spinebtn').first().click()
  await expect(page.locator('.ccount')).toHaveText('0 of 6 topics understood, 1 in part'); await both(page, 'contents')
  await page.getByRole('button', { name: /my book/i }).first().click()
  await expect(page.getByText(/^Understood to Notice, step 1 of \d$/)).toBeVisible(); await expect(page.getByText('Own practice on my own computer, not supervised.')).toBeVisible()
  await both(page, 'book')
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export as Markdown' }).click()])
  expect(fs.readFileSync((await file.path())!, 'utf8')).toMatch(/step 1 of \d[\s\S]*not supervised\./)
})
