// Journeys for #95: from the first visit to a finished first step of every topic, with things going wrong on the way, then into a fresh browser.
import fs from 'node:fs'
import { expect, test, type Page, type Request } from '@playwright/test'
import { fake, FAKE_KEY_TEXT, setup } from './fake.ts'
import { answer, newCourse, TOPIC } from './flow.ts'

// What the learner entered or was given. The app writes later lessons ahead of time, so those may be more after a restore, never fewer.
type Row = Record<string, any>
const tables = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('learnos'); r.onsuccess = () => ok(r.result) })
  const all = (name: string) => new Promise<Record<string, any>[]>((ok) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => ok(r.result) })
  const out = { courses: await all('courses'), packs: await all('packs'), evidence: await all('evidence') }
  db.close()
  return JSON.parse(JSON.stringify(out)) as { courses: Row[]; packs: Row[]; evidence: Row[] }
})
const kept = (t: { courses: Row[]; evidence: Row[] }) => ({ courses: t.courses.map((c) => ({ title: c.title, intent: c.intent, concepts: c.concepts })), evidence: t.evidence })

// The whole course on the small screen; the wide one walks the first two topics, to keep the run short.
for (const [size, viewport, topics] of [['phone', { width: 390, height: 844 }, 6], ['desktop', { width: 1280, height: 800 }, 2]] as const) {
  test(`first visit to the last topic and into a fresh browser, ${size}`, async ({ page, browser }, info) => {
    test.setTimeout(120_000)
    fake.tweak = undefined
    // Lesson 2 fails from the start: the app writes it ahead of time, so a rule set later can come after it is already written.
    fake.rule = (c) => (c.kind === 'concept' && /"concept":\{[^}]*?"title":"[^"]*Core rules"/.test(c.user) ? '429' : undefined)
    const isLesson2 = (r: Request) => r.url().endsWith('/api/concept') && !!r.postDataJSON()?.concept?.title?.endsWith('Core rules')
    // Requests for lesson 2 still under way, how many have come back, and when anything last happened to one.
    const pending = new Set<Request>()
    let back = 0, at = 0
    page.on('request', (r) => { if (isLesson2(r)) { pending.add(r); at = Date.now() } })
    page.on('requestfinished', (r) => { if (pending.delete(r)) { back++; at = Date.now() } })
    page.on('requestfailed', (r) => { if (pending.delete(r)) at = Date.now() })
    page.on('load', () => pending.clear()) // a reload drops a request that is under way without saying so
    await page.setViewportSize(viewport)
    await setup(page, {}, { keyed: false })
    await page.goto('/')
    await page.getByLabel('Provider').selectOption('openrouter')
    await page.getByLabel('API key').fill(FAKE_KEY_TEXT)
    await page.getByRole('button', { name: 'Save key' }).click()
    await page.getByRole('button', { name: 'Start learning' }).click()
    await newCourse(page)
    await page.getByRole('button', { name: 'Start', exact: true }).last().dblclick() // a double press
    for (let topic = 0; topic < topics; topic++) {
      if (topic === 1) { // the reply for this lesson failed once
        const again = page.getByRole('button', { name: 'Try again' }).first()
        await expect(again).toBeVisible({ timeout: 30_000 })
        fake.rule = undefined
        await again.click()
      }
      await page.getByRole('button', { name: 'Start the lesson' }).click()
      await page.getByPlaceholder('Your best guess, in your own words').fill('I think it grows')
      await page.getByRole('button', { name: 'Show me the idea' }).click()
      await page.getByRole('button', { name: 'Got it, try questions' }).click()
      for (let q = 1; q <= 4; q++) {
        await expect(page.getByText(new RegExp(`Question ${q} of 4`))).toBeVisible()
        if (topic === 0 && q === 2) { await page.waitForTimeout(600); await page.reload() /* the place is stored a moment after it changes */; await expect(page.getByText(/Question 2 of 4/)).toBeVisible() }
        if (topic === 0 && q === 3) { await page.goBack(); await page.goForward(); await expect(page.getByText(/Question 3 of 4/)).toBeVisible() }
        await answer(page, 'right', false)
        await page.getByRole('button', { name: 'Check' }).dblclick()
        await expect(page.locator('.result')).toBeVisible()
        await page.getByRole('button', { name: /^(Next|Done|Finish|Continue)/ }).first().click()
      }
      const next = page.getByRole('button', { name: /^Skip to next topic/ })
      await expect(page.getByText('Good work so far')).toBeVisible()
      if (topic === topics - 1) { if (topics === 6) await expect(next).toHaveCount(0); break }
      await next.click()
      // The app may or may not have asked for lesson 2 early, and opening it asks again. A "Try again" from the early failure goes away
      // under the click, so wait until the asking is over.
      if (topic === 0) { const opened = Date.now(); await expect.poll(() => back > 0 && pending.size === 0 && Date.now() - Math.max(at, opened) > 2000, { timeout: 30_000 }).toBe(true) }
    }
    await page.waitForTimeout(800)
    const before = await tables(page)
    expect(before.evidence).toHaveLength(4 * topics) // every answer once, however often it was pressed
    expect(before.packs.length).toBeGreaterThanOrEqual(topics)
    const dlg = page.getByRole('dialog', { name: 'Settings' })
    await page.getByRole('button', { name: 'Home', exact: true }).first().click()
    await page.getByRole('button', { name: 'Settings' }).click()
    const [dl] = await Promise.all([page.waitForEvent('download'), dlg.getByRole('button', { name: 'Download my data' }).click()])
    const file = info.outputPath('export.json')
    await dl.saveAs(file)
    expect(fs.readFileSync(file, 'utf8')).not.toContain(FAKE_KEY_TEXT)

    const other = await browser.newContext({ viewport, baseURL: info.project.use.baseURL })
    const fresh = await other.newPage()
    await setup(fresh)
    await fresh.goto('/')
    await fresh.getByRole('button', { name: 'Settings' }).click()
    await fresh.getByRole('dialog', { name: 'Settings' }).locator('input[type=file]').first().setInputFiles(file)
    await fresh.locator('#rt').fill('restore')
    await Promise.all([fresh.waitForEvent('load'), fresh.getByRole('dialog').getByRole('button', { name: 'Restore', exact: true }).click()])
    await expect(async () => expect(kept(await tables(fresh))).toEqual(kept(before))).toPass({ timeout: 15_000 })
    expect((await tables(fresh)).packs.map((p) => p.conceptId)).toEqual(expect.arrayContaining(before.packs.map((p) => p.conceptId)))
    await other.close()
  })
}
