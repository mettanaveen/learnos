import { expect, test } from '@playwright/test'
import { setup } from './fake.ts'
import { newCourse, openFirstLesson } from './flow.ts'

test('full storage: a note that cannot be saved is announced, kept on screen and saved once there is room', async ({ page }) => {
  page.setDefaultTimeout(8000)
  await setup(page)
  await page.addInitScript(() => { // the browser refuses every write while window.full is set
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...a: [unknown, IDBValidKey?]) { if ((window as any).full) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, a) }
  })
  await newCourse(page)
  await openFirstLesson(page)
  await page.waitForTimeout(600)
  const note = page.getByLabel('Notes in your own words'), notice = page.getByText(/^Saving is off in this browser/)
  await expect(notice).toHaveCount(0)
  await page.evaluate(() => { (window as any).full = true })
  await note.fill('Do not lose this')
  await expect(notice).toBeVisible()
  await page.getByRole('button', { name: 'Home', exact: true }).first().click()
  await page.getByRole('button', { name: /^Continue/ }).first().click()
  await expect(note).toHaveValue('Do not lose this')
  await page.evaluate(() => { (window as any).full = false })
  await expect(notice).toHaveCount(0, { timeout: 25_000 })
  await page.reload()
  await expect(note).toHaveValue('Do not lose this')
})
