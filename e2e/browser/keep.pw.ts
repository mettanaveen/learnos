// More journeys for #95: what the learner wrote stays through a lost connection, two tabs, the archive and back; delete forever removes it.
import { expect, test, type Page } from '@playwright/test'
import { setup } from './fake.ts'
import { answer, newCourse, openFirstLesson, TOPIC } from './flow.ts'

const tables = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('learnos'); r.onsuccess = () => ok(r.result) })
  const all = (name: string) => new Promise<Record<string, any>[]>((ok) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => ok(r.result) })
  const out = { courses: await all('courses'), packs: await all('packs'), evidence: await all('evidence'), progress: await all('progress') }
  db.close()
  return out
})
const NOTE = 'My own words about rates'
const DATE = '2031-03-04'

test('a note, an exam date and every answer are kept until the course is deleted forever', async ({ page, context }) => {
  test.slow()
  await setup(page)
  await newCourse(page)
  await page.getByLabel('Exam date').fill(DATE)
  await openFirstLesson(page)
  await page.getByRole('tab', { name: 'Notes' }).click()
  await page.getByLabel('Notes in your own words').fill(NOTE)

  // the connection is lost while an answer is checked: nothing counts, and the same answer can be sent again
  const lost = (r: { abort: (why: string) => Promise<void> }) => r.abort('internetdisconnected')
  await page.route('**/api/grade', lost)
  await answer(page, 'right')
  await expect(page.getByRole('alert').first()).toBeVisible()
  expect((await tables(page)).evidence).toHaveLength(0)
  await page.unroute('**/api/grade', lost)
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(page.locator('.result')).toBeVisible()
  await expect.poll(async () => (await tables(page)).evidence.length).toBe(1)

  // a second tab, opened on the same course: the first tab goes on, and neither loses the other's work
  const second = await context.newPage()
  await setup(second)
  await second.goto('/')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await answer(page, 'right')
  await expect.poll(async () => (await tables(page)).evidence.length).toBe(2)
  await second.reload()
  await second.getByRole('button', { name: 'Home', exact: true }).first().click()
  await second.getByRole('button', { name: `Archive ${TOPIC.split(':')[0]}`, exact: false }).first().click()
  await second.getByRole('button', { name: /^Archive \(1\)/ }).click()
  await second.getByRole('button', { name: /^Restore / }).click()
  await second.getByRole('button', { name: 'Close' }).click()
  await second.close()

  await page.reload()
  await page.getByRole('button', { name: 'Home', exact: true }).first().click()
  const kept = await tables(page)
  expect(kept.courses).toHaveLength(1)
  expect(kept.courses[0].examDate).toBe(DATE)
  expect(kept.evidence).toHaveLength(2)
  expect(JSON.stringify(kept.progress)).toContain(NOTE)

  // into the archive once more, and away for good
  await page.getByRole('button', { name: /^Archive (?!\()/ }).first().click()
  await page.getByRole('button', { name: /^Archive \(1\)/ }).click()
  await page.getByRole('button', { name: /^Delete .* forever$/ }).click()
  await page.getByRole('textbox', { name: /Type “delete”/ }).fill('delete')
  await page.getByRole('button', { name: 'Delete forever', exact: true }).click()
  await expect(page.getByText('Nothing is archived.')).toBeVisible()
  await expect.poll(async () => { const t = await tables(page); return Object.values(t).map((rows) => rows.length) }).toEqual([0, 0, 0, 0])
})
