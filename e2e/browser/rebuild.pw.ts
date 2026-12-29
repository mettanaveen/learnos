import { expect, test, type Page } from '@playwright/test'
import { fake, setup } from './fake.ts'
import { newCourse, openFirstLesson } from './flow.ts'

test.beforeEach(() => { fake.tweak = undefined })
test.afterEach(() => { fake.tweak = undefined })

// The saved lesson and the steps already asked for, straight from the browser's database.
const saved = (page: Page) => page.evaluate(() => new Promise<{ text: string; items: number; rungs: number[]; tried: number[] } | null>((ok) => {
  const o = indexedDB.open('learnos')
  o.onsuccess = () => {
    const t = o.result.transaction(['packs', 'meta']), p = t.objectStore('packs').getAll(), m = t.objectStore('meta').getAll()
    t.oncomplete = () => { o.result.close(); const r = p.result.find((x: any) => /Foundations/.test(x.pack.title)); ok(r ? { text: r.pack.rungs[0].explanation, items: r.pack.rungs.flatMap((x: any) => x.items).length, rungs: r.pack.rungs.map((x: any) => x.rung), tried: m.result.find((x: any) => x.key === `tried:${r.conceptId}`)?.value ?? [] } : null) }
  }
}))
// From now on a lesson is asked for but never arrives; go() lets everything through again.
const hold = async (page: Page) => {
  let asked = 0
  await page.route('**/api/concept', (r) => { if (r.request().postDataJSON().reteach) asked++ }) // the background steps ask too
  return { asked: () => asked, go: () => page.unroute('**/api/concept') }
}
const rebuild = async (page: Page) => {
  await page.locator('summary', { hasText: 'Something wrong with this lesson?' }).click()
  await page.getByRole('button', { name: 'Rebuild this lesson' }).click()
  await page.getByRole('button', { name: 'Rebuild', exact: true }).click()
}

test('closing the app while a lesson is rewritten keeps the lesson, and its questions', async ({ page }) => {
  page.setDefaultTimeout(8000)
  await setup(page)
  await newCourse(page)
  await openFirstLesson(page)
  await expect.poll(async () => (await saved(page))?.tried.length, { timeout: 15_000 }).toBe(7) // the later steps are written in the background
  await page.waitForTimeout(500)
  const before = (await saved(page))!
  const h = await hold(page)
  await rebuild(page)
  await expect.poll(h.asked).toBe(1)
  expect(await saved(page)).toEqual(before)
  await page.reload()
  await expect(page.getByText(/Question 1 of/)).toBeVisible()
  expect(await saved(page)).toEqual(before)

  // leaving the lesson and coming back while it is rewritten asks only once
  await rebuild(page)
  await expect.poll(h.asked).toBe(2)
  await page.getByRole('button', { name: 'Home', exact: true }).first().click()
  await page.getByRole('button', { name: /^Continue/ }).first().click()
  await page.waitForTimeout(500)
  expect(h.asked()).toBe(2)
  await page.reload()

  // a rewrite that arrives takes its place
  await h.go()
  fake.tweak = (kind, json) => { if (kind === 'concept') for (const r of json.rungs) r.explanation = 'Rewritten. ' + r.explanation; return json }
  await rebuild(page)
  await expect.poll(async () => (await saved(page))?.text).toMatch(/^Rewritten\. /)
  expect((await saved(page))!.items).toBeLessThanOrEqual(before.items)
  await expect(page.getByText(/^Rewritten\./).first()).toBeVisible()
})

test('a rewrite that fails leaves the old lesson on screen and on the device', async ({ page }) => {
  page.setDefaultTimeout(8000)
  await setup(page)
  await newCourse(page)
  await openFirstLesson(page)
  await expect.poll(async () => (await saved(page))?.tried.length, { timeout: 15_000 }).toBe(7) // the later steps are written in the background
  await page.waitForTimeout(500)
  const before = await saved(page)
  await page.route('**/api/concept', (r) => r.fulfill({ status: 500, json: { error: 'The model is busy.' } }))
  await rebuild(page)
  await expect(page.getByText('The model is busy.').first()).toBeVisible()
  await expect(page.getByText(/Question 1 of/)).toBeVisible()
  expect(await saved(page)).toEqual(before)
})

test('a lesson from before the course was planned again stays stored while it is rewritten on opening', async ({ page }) => {
  page.setDefaultTimeout(8000)
  await setup(page)
  await newCourse(page)
  await openFirstLesson(page)
  await expect.poll(async () => (await saved(page))?.tried.length, { timeout: 15_000 }).toBe(7)
  await page.waitForTimeout(500)
  const before = await saved(page)
  await page.evaluate(() => new Promise<void>((ok) => {
    const o = indexedDB.open('learnos')
    o.onsuccess = () => { const t = o.result.transaction('courses', 'readwrite'), s = t.objectStore('courses'), g = s.getAll(); g.onsuccess = () => s.put({ ...g.result[0], rebuiltAt: Date.now() + 1000 }); t.oncomplete = () => { o.result.close(); ok() } }
  }))
  const h = await hold(page)
  await page.reload()
  await expect.poll(h.asked).toBe(1)
  await page.reload()
  await expect.poll(h.asked).toBe(2)
  expect(await saved(page)).toEqual(before)
})
