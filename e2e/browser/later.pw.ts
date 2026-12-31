// Journeys for #95: every step of a topic, then coming back on later days. A miss there gives hints and never the answer.
import { expect, test, type Page } from '@playwright/test'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, TOPIC } from './flow.ts'

const evidence = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('learnos'); r.onsuccess = () => ok(r.result) })
  const rows = await new Promise<Record<string, any>[]>((ok) => { const r = db.transaction('evidence').objectStore('evidence').getAll(); r.onsuccess = () => ok(r.result) })
  db.close()
  return rows
})
const main = (page: Page) => page.locator('main')
const questions = async (page: Page) => {
  for (let q = 1; q <= 4; q++) {
    await expect(page.getByText(new RegExp(`Question ${q} of 4`))).toBeVisible()
    await answer(page, 'right')
    await page.getByRole('button', { name: 'Next', exact: true }).click()
  }
  await expect(page.getByRole('heading', { name: 'Good work so far' })).toBeVisible()
}
const goHome = async (page: Page, hoursOn: number, from: number) => {
  await page.waitForTimeout(600) // the place is stored a moment after it changes
  await page.clock.setSystemTime(from + hoursOn * 3600_000)
  await page.reload()
  await page.getByRole('button', { name: 'Home', exact: true }).first().click()
  await expect(page.getByText('Due for a look')).toBeVisible()
}
// Misses the question on screen (the fake marks written answers right, so those are answered right) and says whether it was a miss.
const review = async (page: Page) => {
  const radio = page.getByRole('radio', { name: /^a smaller / })
  const miss = (await radio.count()) > 0
  if (miss) await radio.check(); else await main(page).locator('textarea').fill('Because a larger rate leads to a larger change.')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(page.locator('.result')).toBeVisible()
  if (!miss) return false
  await expect(page.locator('.result')).toContainText('Not quite yet.')
  await expect(main(page)).not.toContainText(/Because a larger|Full answer/)
  await page.getByRole('radio', { name: /^no change / }).check() // a second miss: a hint, still no answer
  await page.getByRole('button', { name: 'Check again' }).click()
  await expect(page.locator('.aftermiss .hint').first()).toBeVisible()
  await expect(main(page)).not.toContainText(/Because a larger|Full answer/)
  return true
}

for (const [size, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]] as const) {
  test(`every step of a topic, the next topic, then reviews on later days, ${size}`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.setViewportSize(viewport)
    await setup(page)
    await newCourse(page)
    await openFirstLesson(page)
    await questions(page)
    let steps = 1
    const nextStep = page.getByRole('button', { name: /^Next step:/ })
    while (await nextStep.count()) {
      expect(steps).toBeLessThan(8)
      const name = await nextStep.innerText()
      await nextStep.click()
      await expect(page.getByRole('button', { name: name.replace(/^Next step: | →$/g, ''), exact: true })).toHaveAttribute('aria-current', 'step')
      await page.getByPlaceholder('Your best guess, in your own words').fill('I think it grows')
      await page.getByRole('button', { name: 'Show me the idea' }).click()
      await page.getByRole('button', { name: 'Got it, try questions' }).click()
      await questions(page)
      steps++
    }
    expect(steps).toBe(7)
    await page.getByRole('button', { name: /^Next topic: / }).click()
    await page.getByRole('button', { name: 'Start the lesson' }).click()
    await page.getByPlaceholder('Your best guess, in your own words').fill('I think it grows')
    await page.getByRole('button', { name: 'Show me the idea' }).click()
    await page.getByRole('button', { name: 'Got it, try questions' }).click()
    await questions(page)
    await expect.poll(async () => (await evidence(page)).length).toBe(32)
    const learned = await evidence(page)
    expect(new Set(learned.map((e) => `${e.conceptId}|${e.rung}`)).size).toBe(8)
    expect(new Set(learned.map((e) => e.itemId + e.conceptId)).size).toBe(32) // no answer twice

    const start = Date.now()
    await goHome(page, 30, start)
    await page.getByRole('button', { name: /^One question from last time/ }).click()
    await expect(page.getByText(/^Question 1 of 1\./)).toBeVisible()
    expect(await review(page)).toBe(true)
    await page.getByRole('button', { name: 'Finish' }).click()
    await page.getByRole('button', { name: 'Back to Home' }).click()
    await expect.poll(async () => (await evidence(page)).length).toBe(33) // only the first try is counted
    expect((await evidence(page)).filter((e) => !e.correct)).toHaveLength(1)

    // weeks later both topics are fading: one question from each
    await goHome(page, 24 * 40, start)
    await page.getByRole('button', { name: 'Mixed review' }).click()
    let missed = 0
    for (let q = 1; q <= 2; q++) {
      await expect(page.getByText(new RegExp(`^Question ${q} of 2\\.`))).toBeVisible()
      missed += Number(await review(page))
      await page.getByRole('button', { name: /^(Next|Finish)$/ }).click()
    }
    expect(missed).toBeGreaterThan(0)
    await expect(page.getByText(`Done — ${2 - missed} of 2 right`)).toBeVisible()
    await page.getByRole('button', { name: 'Back to Home' }).click()
    await expect.poll(async () => (await evidence(page)).length).toBe(35)
    const after = await evidence(page)
    for (const row of learned) expect(after).toContainEqual(row) // nothing learned was lost or rewritten
    await expect(page.getByText(TOPIC.split(':')[0], { exact: false }).first()).toBeVisible()
  })
}
