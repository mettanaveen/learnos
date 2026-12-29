import { expect, test, type Page } from '@playwright/test'
import { fake, setup } from './fake.ts'
import { newCourse, openFirstLesson } from './flow.ts'

const kept = (page: Page) => page.evaluate(async () => ({
  local: Object.keys(localStorage).filter((k) => k.startsWith('learnos.')), session: Object.keys(sessionStorage).filter((k) => k.startsWith('learnos.')),
  databases: (await indexedDB.databases()).map((d) => d.name),
}))
const rows = (page: Page, database: string, table: string) => page.evaluate(([d, t]) => new Promise<unknown[]>((ok, no) => {
  const o = indexedDB.open(d)
  o.onerror = () => no(o.error)
  o.onsuccess = () => { const g = o.result.transaction(t).objectStore(t).getAll(); g.onsuccess = () => { o.result.close(); ok(g.result) } }
}), [database, table])
const gate = (page: Page) => page.getByRole('heading', { name: 'Before you start' })
const erase = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
  await page.locator('#erase').fill('erase my data')
  await page.getByRole('button', { name: 'Erase all my data' }).click()
}

test.beforeEach(() => { fake.tweak = undefined })

test('nothing is stored before the age question is answered', async ({ page }) => {
  await setup(page, { 'learnos.age13': '' })
  await page.goto('/')
  await expect(gate(page)).toBeVisible()
  await page.waitForTimeout(1500)
  expect(await kept(page)).toEqual({ local: ['learnos.age13'], session: [], databases: [] }) // the empty entry is the test's own
  await page.getByRole('button', { name: 'I am 13 or older' }).click()
  await expect(page.getByPlaceholder('Say it in your own words: level, subject, place, topic')).toBeVisible()
})

test('erasing removes the text of uploaded files too, while another tab is open', async ({ page, context }) => {
  await setup(page)
  let asked = 0
  await page.route('**/api/dataerase', (route) => { asked++; return route.fulfill({ json: { erased: 1 } }) })
  await newCourse(page)
  await openFirstLesson(page)
  const other = await context.newPage()
  await setup(other)
  await other.goto('/')
  await other.getByLabel('Notes in your own words').fill('Typed in the other tab')

  await page.getByRole('button', { name: 'Home', exact: true }).first().click()
  await page.locator('summary', { hasText: 'More options' }).first().click()
  await page.getByRole('button', { name: 'This is for a course' }).click()
  await page.getByLabel('Add files').setInputFiles({ name: 'handbook.txt', mimeType: 'text/plain', buffer: Buffer.from('1 Heat\nHeat moves from warm to cold.\n2 Work\nWork is force times distance.\n'.repeat(20)) })
  await page.getByRole('button', { name: 'Read my course' }).click()
  await expect.poll(() => rows(page, 'learnos-docs', 'docs').then((r) => r.length).catch(() => 0)).toBe(1)

  await erase(page)
  await expect(gate(page)).toBeVisible()
  await expect(gate(other)).toBeVisible()
  await page.waitForTimeout(1500)
  expect(asked).toBe(1)
  for (const p of [page, other]) expect(await kept(p)).toEqual({ local: [], session: [], databases: [] })
})

test('the uploaded files of a course deleted on another device go too', async ({ page }) => {
  await setup(page)
  await newCourse(page)
  await page.evaluate(async () => {
    const open = (name: string, v?: number, up?: (d: IDBDatabase) => void) => new Promise<IDBDatabase>((ok) => { const o = indexedDB.open(name, v); o.onupgradeneeded = () => up?.(o.result); o.onsuccess = () => ok(o.result) })
    const put = (d: IDBDatabase, t: string, rows: object[]) => new Promise<void>((ok) => { const x = d.transaction(t, 'readwrite'); rows.forEach((r) => x.objectStore(t).put(r)); x.oncomplete = () => ok() })
    const docs = await open('learnos-docs', 10, (d) => { const s = d.createObjectStore('docs', { keyPath: 'id' }); s.createIndex('courseId', 'courseId'); s.createIndex('hash', 'hash'); d.createObjectStore('courses', { keyPath: 'courseId' }) })
    await put(docs, 'docs', ['gone', 'mine'].map((c) => ({ id: `${c}:h`, courseId: c, hash: 'h', doc: { text: 'x' } }))); docs.close()
    const app = await open('learnos'); await put(app, 'tombstones', [{ kind: 'course', id: 'gone', deletedAt: Date.now() }]); app.close()
  })
  await page.reload()
  await expect.poll(() => rows(page, 'learnos-docs', 'docs').then((r: any[]) => r.map((x) => x.courseId))).toEqual(['mine'])
})

test('when the copy on the computer cannot be erased, it says so and nothing is lost', async ({ page }) => {
  await setup(page)
  await page.route('**/api/dataerase', (route) => route.abort())
  await newCourse(page)
  await erase(page)
  await expect(page.getByRole('alert').filter({ hasText: 'Nothing was erased' })).toBeVisible()
  expect(await rows(page, 'learnos', 'courses')).toHaveLength(1)
  await page.reload()
  await expect(gate(page)).toHaveCount(0)
})

test('"What was sent" is in Settings without developer tools', async ({ page }) => {
  await setup(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
  await expect(page.getByRole('button', { name: 'What was sent' })).toBeVisible()
})
