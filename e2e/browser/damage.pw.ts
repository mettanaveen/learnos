// A damaged file, or damage in the browser itself, never keeps the learner out: the app starts, every page opens and Settings can be reached. Fake AI, no real key.
import { expect, test, type Page } from '@playwright/test'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, shot } from './flow.ts'

const TABLES = ['courses', 'evidence', 'meta', 'packs', 'progress', 'projects', 'tombstones']
const dump = (page: Page) => page.evaluate(async (names) => {
  const d: IDBDatabase = await new Promise((ok) => { const r = indexedDB.open('learnos'); r.onsuccess = () => ok(r.result) })
  const tables: any = {}
  for (const t of names) tables[t] = await new Promise((ok) => { const r = d.transaction(t).objectStore(t).getAll(); r.onsuccess = () => ok(r.result) })
  d.close(); return tables
}, TABLES)
let base: any
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage(); await setup(page)
  await newCourse(page); await openFirstLesson(page); await answer(page, 'wrong'); await page.getByRole('button', { name: 'Check' }).click(); await page.getByRole('button', { name: 'Next', exact: true }).click(); await answer(page, 'right'); await page.waitForTimeout(1200)
  base = await dump(page); await page.close()
  expect(base.packs.length && base.evidence.length === 2 && base.progress.length).toBeTruthy()
  base.projects.push({ id: 'p1', courseId: base.courses[0].id, title: 'P', kind: 'technical', pitch: '', uses: [], needsToLearn: [], steps: [], deliverable: '', notes: '', ink: [], status: 'done', createdAt: 1, updatedAt: 1 })
})
const pick = async (page: Page, f: (t: any) => void, local: object = {}) => {
  const tables = structuredClone(base); f(tables)
  await page.goto('/'); await page.getByRole('button', { name: 'Settings' }).first().click()
  await page.locator('#rf').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'learnos', schema: 2, exportedAt: '', tables, local: { 'learnos.age13': '1', ...local } })) })
}
const restore = async (page: Page) => { await page.locator('#rt').fill('restore'); await Promise.all([page.waitForEvent('load'), page.locator('dialog').getByRole('button', { name: 'Restore', exact: true }).click()]) }
const works = async (page: Page, shelf: boolean) => {
  const fine = async () => { await page.waitForTimeout(250); await expect(page.getByText('Something went wrong on this screen')).toHaveCount(0); expect((await page.locator('body').innerText()).length).toBeGreaterThan(60) }
  await page.goto('/'); await expect(page.getByRole('button', { name: 'Home', exact: true })).toBeVisible(); await fine()
  await page.getByRole('button', { name: 'You', exact: true }).click(); await fine()
  await page.getByRole('button', { name: 'Home', exact: true }).click(); await fine()
  if (shelf) {
    await page.locator('.spinebtn').first().click(); await fine()
    for (const t of await page.getByRole('tab').all()) { await t.click(); await fine() }
    await page.locator('.contents .crow button:not(.chev)').first().click(); await fine()
  } else await expect(page.locator('.spinebtn')).toHaveCount(0)
  await page.getByRole('button', { name: 'Settings' }).first().click(); await expect(page.getByLabel('Restore from a file')).toBeVisible(); await page.locator('dialog').getByRole('button', { name: 'Close' }).first().click()
}
const home = (page: Page, title: string) => expect(async () => { await page.getByRole('button', { name: 'Home', exact: true }).click({ timeout: 2000 }); await expect(page.locator('.spinebtn')).toContainText(title, { timeout: 1000 }) }).toPass()
const c = (t: any) => t.courses[0], step = (t: any) => t.packs[0].pack.rungs[0], place = (t: any) => t.progress[0]
const DAY = 864e5
const cases: [string, (t: any) => void, (string | RegExp)?][] = [
  ['nothing wrong', () => {}],
  ['course title is a number', (t) => { c(t).title = 7 }, '1 course'],
  ['course without intent', (t) => { delete c(t).intent }],
  ['topic without prereqs', (t) => { delete c(t).concepts[1].prereqs }],
  ['topic is null', (t) => { c(t).concepts[1] = null }, 'Repaired'],
  ['answer without topic id', (t) => { delete t.evidence[0].conceptId }, 'Set aside: 1 answer'],
  ['answer without question id', (t) => { delete t.evidence[0].itemId }, 'Set aside: 1 answer'],
  ['answer time is text', (t) => { t.evidence[0].at = 'yesterday' }, 'Set aside: 1 answer'],
  ['answer time far in the future', (t) => { t.evidence.forEach((e: any) => { e.at = Date.now() + 3650 * DAY }) }],
  ['answer text is an object', (t) => { t.evidence[0].answer = {} }, 'Repaired'],
  ['lesson without steps', (t) => { delete t.packs[0].pack.rungs }, 'Set aside: 1 lesson'],
  ['lesson row without a lesson', (t) => { delete t.packs[0].pack }, 'Set aside: 1 lesson'],
  ['step without a question list', (t) => { delete step(t).items }],
  ['explanation is null', (t) => { step(t).explanation = null }, 'Repaired'],
  ['place is null', (t) => { place(t).state = null }, 'Set aside: 1 place in a lesson'],
  ['place on a step that does not exist', (t) => { place(t).state.rung = 99 }],
  ['place text is a number', (t) => { place(t).state.answerDraft = 5; place(t).state.guess = 5 }, 'Repaired'],
  ['project without steps', (t) => { delete t.projects[0].steps }],
  ['exam date is nonsense', (t) => { c(t).examDate = 'soon' }, 'Repaired'],
  ['exam results are text', (t) => { t.meta.push({ key: `exam:${c(t).id}`, value: 'all right', updatedAt: 1 }) }, 'Set aside: 1 setting'],
]
for (const [name, f, says] of cases) test(`damaged file: ${name}`, async ({ page }) => {
  await setup(page); await pick(page, f)
  await expect(page.locator('#rt')).toBeVisible()
  if (says) await expect(page.locator('dialog .notice')).toContainText(says); else await expect(page.locator('dialog .notice')).toHaveCount(0)
  await restore(page); await works(page, true)
})
test('a file with no readable course is refused, and what is here stays', async ({ page }) => {
  await setup(page); await pick(page, () => {}); await restore(page)
  await pick(page, (t) => { delete c(t).concepts })
  await expect(page.getByText('None of the courses in this file can be read. Nothing was changed.')).toBeVisible()
  await page.keyboard.press('Escape')
  // Until the app has noted that Settings is closed, the next page opens it again.
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('learnos.resume') ?? '{}').settings ?? false)).toBe(false)
  await works(page, true)
})
test('damaged settings inside the file', async ({ page }) => {
  await setup(page); await pick(page, () => {}, { 'learnos.recent': '{"a":1}', 'learnos.resume': '7', 'learnos.status': '[]', 'learnos.route': '5', 'learnos.tokens': 'null' }); await restore(page); await works(page, true)
})
test('damage in the browser itself is found at the start, and said once', async ({ page }) => {
  await setup(page); await pick(page, () => {}); await restore(page); await works(page, true)
  await page.evaluate(async () => {
    const d: IDBDatabase = await new Promise((ok) => { const r = indexedDB.open('learnos'); r.onsuccess = () => ok(r.result) })
    const tx = d.transaction(['courses', 'packs', 'evidence', 'meta'], 'readwrite')
    for (const [t, f] of [['courses', (r: any) => { r.concepts[1] = null; delete r.intent }], ['packs', (r: any) => { r.pack = null }], ['evidence', (r: any) => { delete r.itemId }]] as const) { const s = tx.objectStore(t), q = s.getAll(); q.onsuccess = () => { const r = q.result[0]; f(r); s.put(r) } }
    await new Promise((ok) => { tx.oncomplete = ok }); d.close()
  })
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/')
  await expect(page.getByText(/saved items were damaged|Combined this device/).first()).toBeVisible(); await shot(page, 'damage-start-phone'); await page.setViewportSize({ width: 1280, height: 800 })
  await works(page, true)
})
test('the words before a restore, and the way back to the copy from before', async ({ page }) => {
  await setup(page); await pick(page, () => {}); await restore(page)
  await pick(page, (t) => { c(t).title = 'Another course'; delete t.packs[0].pack; delete t.evidence[0].itemId })
  for (const [kind, width, height] of [['wide', 1280, 800], ['phone', 390, 844]] as const) { await page.setViewportSize({ width, height }); await page.locator('#rt').scrollIntoViewIfNeeded(); await shot(page, `damage-restore-${kind}`) }
  await restore(page)
  await home(page, 'Another course')
  await page.getByRole('button', { name: 'Settings' }).first().click()
  await expect(page.getByText(/2 damaged items are kept apart/)).toBeVisible()
  const back = page.getByRole('button', { name: /Go back to the copy from before/ })
  for (const [kind, width, height] of [['wide', 1280, 800], ['phone', 390, 844]] as const) { await page.setViewportSize({ width, height }); await back.scrollIntoViewIfNeeded(); await shot(page, `damage-back-${kind}`) }
  await Promise.all([page.waitForEvent('load'), back.click()])
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(500); if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape')
  await home(page, 'guided course')
})
test('a page that cannot be drawn leaves the rest of the app in reach', async ({ page }) => {
  await setup(page); await pick(page, () => {}); await restore(page)
  await page.route(/components\/You|assets\/You/, (r) => r.abort())
  await page.goto('/'); await page.getByRole('button', { name: 'You', exact: true }).click()
  await expect(page.getByText('Something went wrong on this screen')).toBeVisible()
  for (const [kind, width, height] of [['wide', 1280, 800], ['phone', 390, 844]] as const) { await page.setViewportSize({ width, height }); await shot(page, `damage-error-${kind}`) }
  await page.locator('main').getByRole('button', { name: 'Open Settings' }).click(); await expect(page.getByLabel('Restore from a file')).toBeVisible(); await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Go to my courses' }).click(); await expect(page.locator('.spinebtn')).toBeVisible()
})
