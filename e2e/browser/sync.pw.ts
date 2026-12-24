import { expect, test, type Page } from '@playwright/test'
import { fake, setup } from './fake.ts'
import { answer, newCourse, openFirstLesson } from './flow.ts'

// Two devices that share the copy saved on the computer (server/datafile.ts), which is kept in memory here.
type Disk = { snapshot: any; savedAt: string; savedBy: string } | null
async function join(page: Page, disk: { now: Disk; n: number }, onSave?: () => Promise<void>) { // onSave: runs while this device's copy is on its way
  await setup(page)
  await page.route('**/api/datapatch', (route) => route.fulfill({ status: 409, json: { code: 'NO_SNAPSHOT' } })) // the full save is what these tests follow
  await page.route('**/api/data*', async (route) => {
    const req = route.request(), url = new URL(req.url())
    if (url.pathname !== '/api/data') return route.fallback()
    if (req.method() === 'GET') return route.fulfill({ json: !disk.now ? { exists: false } : url.searchParams.has('meta') ? { exists: true, savedAt: disk.now.savedAt, savedBy: disk.now.savedBy } : { exists: true, ...disk.now } })
    const snapshot = JSON.parse(req.postData()!)
    if (disk.now && disk.now.savedBy !== snapshot.device && (req.headers()['x-learnos-base'] ?? '') < disk.now.savedAt) return route.fulfill({ status: 409, json: { code: 'CONFLICT' } })
    const savedAt = new Date(Date.now() + disk.n++).toISOString()
    disk.now = { snapshot, savedAt, savedBy: snapshot.device }
    await onSave?.()
    return route.fulfill({ json: { ok: true, savedAt } })
  })
}
const back = async (page: Page) => { await page.reload(); await expect(page.locator('.dock, nav').first()).toBeVisible() }
// Tried again when the app, still reopening the last lesson, moves away from it.
const openCourse = (page: Page) => expect(async () => {
  await page.getByRole('navigation', { name: 'Course contents' }).getByRole('button', { name: /guided course$/ }).click({ timeout: 3000 })
  await page.getByRole('tab', { name: 'Learn' }).click({ timeout: 1500 })
}).toPass({ timeout: 15_000 })
const meta = (d: Disk, key: string) => d?.snapshot.tables.meta.find((r: any) => r.key === key)?.value
const you = (page: Page) => page.getByRole('button', { name: 'You', exact: true }).click()
const aim = (page: Page) => page.getByLabel('Working toward')

test.beforeEach(() => { fake.tweak = undefined })

test('a goal outlives a save from another device', async ({ page, browser }) => {
  const disk = { now: null as Disk, n: 0 }
  await join(page, disk)
  await newCourse(page)
  await expect.poll(() => disk.now?.snapshot.tables.courses.length).toBe(1)
  await you(page)
  await aim(page).fill('GATE 2027')
  await expect.poll(() => meta(disk.now, 'aim')).toBe('GATE 2027') // saved by itself, with no other change

  const other = await (await browser.newContext()).newPage()
  await join(other, disk)
  await other.goto('/')
  await you(other)
  await expect(aim(other)).toHaveValue('GATE 2027')
  await aim(other).fill('A portfolio')
  await expect.poll(() => meta(disk.now, 'aim')).toBe('A portfolio')

  await back(page)
  await you(page)
  await expect(aim(page)).toHaveValue('A portfolio')
  await other.context().close()
})

test('practice exams taken on two devices are both kept, and clearing them clears both', async ({ page, browser }) => {
  page.setDefaultTimeout(8000)
  const disk = { now: null as Disk, n: 0 }
  const exam = async (p: Page) => {
    const again = p.getByRole('button', { name: 'Another check' })
    await (await again.isVisible() ? again : p.locator('summary', { hasText: 'Independent practice exam' })).click()
    await p.getByRole('group', { name: 'Topics' }).getByRole('checkbox').first().check()
    await p.getByRole('button', { name: 'Generate exam' }).click()
    await expect(p.getByRole('radio', { name: /a larger/ })).toHaveCount(5)
    for (const o of await p.getByRole('radio', { name: /a larger/ }).all()) await o.check()
    await p.getByRole('button', { name: 'Submit all answers' }).click()
    await expect(p.getByText('5 of 5 correct')).toBeVisible()
  }
  const course = async (p: Page) => { // the app reopens where the learner was, so go to the course page from its contents list
    await p.goto('/')
    await openCourse(p)
    await p.locator('summary', { hasText: 'Independent practice exam' }).waitFor()
  }
  const saved = () => { const m = disk.now?.snapshot.tables.meta.find((r: any) => r.key.startsWith('exam:')); return m?.value.marks.length ?? 0 }

  await join(page, disk)
  await newCourse(page)
  await openFirstLesson(page)
  await answer(page, 'right')
  await expect.poll(() => disk.now?.snapshot.tables.evidence.length).toBeGreaterThan(0)
  await course(page)
  let asked = 0 // an exam only takes questions the learner has not seen; the fake writes the same ones every time
  fake.tweak = (kind, json) => { if (kind === 'concept') { const n = ++asked; for (const r of json.rungs) for (const i of r.items) i.prompt = `Set ${n}. ${i.prompt}` } return json }
  // results from the version that kept them in this browser only
  await page.evaluate(async () => {
    const id = await new Promise<string>((ok) => { const o = indexedDB.open('learnos'); o.onsuccess = () => { const g = o.result.transaction('courses').objectStore('courses').getAllKeys(); g.onsuccess = () => { o.result.close(); ok(String(g.result[0])) } } })
    localStorage.setItem(`learnos.course:${id}:exam`, JSON.stringify([{ conceptId: id + '.0', at: 1000, rung: 0, kind: 'transfer', format: 'mcq', ok: true, prompt: 'An older question', outcomes: [] }]))
  })
  await course(page)
  await expect.poll(saved).toBe(1)
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.endsWith(':exam')))).toEqual([])
  await exam(page)
  await expect.poll(saved).toBe(6)

  const other = await (await browser.newContext()).newPage()
  await join(other, disk)
  await course(other)
  await expect(other.getByText('last 6 questions')).toHaveCount(1)
  // both devices now test themselves without seeing each other's result
  await exam(other)
  await expect.poll(saved).toBe(11)
  await exam(page)
  await expect.poll(saved).toBe(16)

  await course(page)
  await page.locator('summary', { hasText: 'Independent practice exam' }).click()
  await page.getByText('last 16 questions').click()
  await page.getByRole('button', { name: 'Clear exam results' }).click()
  await expect.poll(saved).toBe(0)
  await course(other)
  await expect(other.getByText(/last \d+ questions/)).toHaveCount(0)
  await other.context().close()
})

test('results and a goal saved by the earlier version survive a sync that comes first', async ({ page, browser }) => {
  const disk = { now: null as Disk, n: 0 }
  await join(page, disk)
  await newCourse(page)
  await expect.poll(() => disk.now?.snapshot.tables.courses.length).toBe(1)
  const id = disk.now!.snapshot.tables.courses[0].id as string
  const other = await (await browser.newContext()).newPage()
  await join(other, disk)
  await other.goto('/')
  await expect(other.getByRole('button', { name: 'You', exact: true })).toBeVisible()
  // the first device saves something newer before the other one opens again
  const before = disk.now!.savedAt
  await openCourse(page)
  await page.getByRole('textbox', { name: 'Exam date' }).fill('2027-02-01')
  await expect.poll(() => disk.now!.savedAt > before).toBe(true)
  // what the earlier version left in this browser, there before the app starts
  await other.addInitScript((c) => {
    if (sessionStorage.getItem('old-left')) return
    sessionStorage.setItem('old-left', '1')
    localStorage.setItem(`learnos.course:${c}:exam`, JSON.stringify([{ conceptId: c + '.0', at: 1000, rung: 0, kind: 'transfer', format: 'mcq', ok: true, prompt: 'An older question', outcomes: [] }]))
    localStorage.setItem('learnos.aim', 'GATE 2027')
  }, id)
  await other.reload()
  await expect.poll(() => meta(disk.now, `exam:${id}`)?.marks.length).toBe(1)
  await expect.poll(() => meta(disk.now, 'aim')).toBe('GATE 2027')
  await other.context().close()
})

const note = (page: Page) => page.getByLabel('Notes in your own words')
// Home, then the last lesson; tried again when a sync reloads the page in between
const lesson = (page: Page) => expect(async () => {
  await page.getByRole('button', { name: 'Home', exact: true }).first().click({ timeout: 1500 })
  await page.getByRole('button', { name: /^Continue/ }).first().click({ timeout: 1500 })
  await expect(note(page)).toBeVisible({ timeout: 1500 })
}).toPass({ timeout: 15_000 })
const states = (d: Disk): any[] => d?.snapshot.tables.progress.map((r: any) => r.state) ?? []

test('opening a lesson on a second device keeps the note, choice and place saved on the first', async ({ page, browser }) => {
  const disk = { now: null as Disk, n: 0 }
  await join(page, disk)
  await newCourse(page)
  await openFirstLesson(page)
  await expect.poll(() => states(disk.now).some((s) => s.phase === 'practice')).toBe(true)
  const other = await (await browser.newContext()).newPage()
  await join(other, disk)
  await other.goto('/')
  await you(other) // open and visible, away from the lesson

  await answer(page, 'right')
  await page.getByRole('button', { name: /^Next/ }).first().click()
  await note(page).fill('Written on the laptop')
  await answer(page, 'wrong', false) // chosen, not checked
  await expect.poll(() => states(disk.now).some((s) => s.note === 'Written on the laptop' && s.idx === 1 && s.choice !== null)).toBe(true)
  const { choice } = states(disk.now)[0]

  await lesson(other)
  await other.waitForTimeout(3000) // time for a save: the second device makes one only when something changed there
  await expect(note(other)).toHaveValue('Written on the laptop')
  expect(states(disk.now)[0]).toMatchObject({ note: 'Written on the laptop', choice, idx: 1 })
  await back(page)
  await lesson(page)
  await expect(note(page)).toHaveValue('Written on the laptop')

  // both write without seeing each other's text: both texts stay
  await note(page).fill('Laptop again')
  await expect.poll(() => states(disk.now)[0].note).toBe('Laptop again')
  await note(other).fill('Tablet again')
  await expect.poll(() => states(disk.now)[0].note).toMatch(/^(Laptop again\n\nTablet again|Tablet again\n\nLaptop again)$/)
  await other.context().close()
})

test('an answer given while the combined copy is uploaded is saved too', async ({ page, browser }) => {
  const disk = { now: null as Disk, n: 0 }
  await join(page, disk)
  await newCourse(page)
  await openFirstLesson(page)
  await expect.poll(() => states(disk.now).some((s) => s.phase === 'practice')).toBe(true)
  const other = await (await browser.newContext()).newPage()
  let answering = false, answered = false
  await join(other, disk, async () => {
    if (!answering || answered) return
    answered = true
    await answer(other, 'right')
    await expect(other.getByRole('button', { name: /^Next/ }).first()).toBeVisible()
  })
  await other.goto('/')
  await expect(other.getByText(/Question 1 of/)).toBeVisible()
  await note(page).fill('From the laptop')
  await expect.poll(() => states(disk.now)[0].note).toBe('From the laptop')
  answering = true
  await other.locator('summary, [role=tab]').filter({ hasText: 'Notes' }).first().click()
  await note(other).fill('From the tablet') // a change here: the two copies are combined and uploaded
  await expect.poll(() => answered).toBe(true)
  await expect.poll(() => disk.now?.snapshot.tables.evidence.length, { timeout: 15_000 }).toBe(1)
  await expect.poll(() => other.evaluate(() => localStorage.getItem('learnos.dirty'))).toBeNull()
  await other.context().close()
})

test('two devices with the same lesson open come to rest after a change on both', async ({ page, browser }) => {
  const disk = { now: null as Disk, n: 0 }
  await join(page, disk)
  await newCourse(page)
  await openFirstLesson(page)
  await expect.poll(() => states(disk.now).some((s) => s.phase === 'practice')).toBe(true)
  const other = await (await browser.newContext()).newPage()
  await join(other, disk)
  await other.goto('/')
  await expect(other.getByText(/Question 1 of/)).toBeVisible()
  await other.locator('summary, [role=tab]').filter({ hasText: 'Notes' }).first().click()
  await Promise.all([note(page).fill('From the laptop'), note(other).fill('From the tablet')]) // neither has seen the text of the other
  await expect.poll(() => states(disk.now)[0].note).toMatch(/laptop[^]*tablet|tablet[^]*laptop/)
  await expect(async () => { const n = disk.n; await page.waitForTimeout(5000); expect(disk.n).toBe(n) }).toPass({ timeout: 25_000 }) // no save for five seconds
  expect(states(disk.now)[0].note).toMatch(/laptop[^]*tablet|tablet[^]*laptop/)
  // a reload alone is no change: a save here would make the other device reload and save as well, and so on
  const n = disk.n
  await other.reload()
  await expect(other.getByText(/Question 1 of/)).toBeVisible()
  await page.waitForTimeout(4000)
  expect(disk.n).toBe(n)
  await other.context().close()
})

test('a note typed while the copy of the other device arrives, just before the reload, is kept', async ({ page, browser }) => {
  const disk = { now: null as Disk, n: 0 }
  await join(page, disk)
  await newCourse(page)
  await openFirstLesson(page)
  await expect.poll(() => states(disk.now).some((s) => s.phase === 'practice')).toBe(true)
  const other = await (await browser.newContext()).newPage()
  await join(other, disk)
  await other.goto('/')
  await expect(other.getByText(/Question 1 of/)).toBeVisible()
  await other.locator('summary, [role=tab]').filter({ hasText: 'Notes' }).first().click()
  await expect(async () => { const n = disk.n; await page.waitForTimeout(2500); expect(disk.n).toBe(n) }).toPass()
  await note(page).fill('From the laptop')
  await expect.poll(() => states(disk.now)[0].note).toBe('From the laptop')
  let typed = false
  await other.route('**/api/data', async (route) => {
    if (route.request().method() === 'GET' && !typed) { typed = true; await note(other).fill('From the tablet') }
    return route.fallback()
  })
  await other.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))) // back to this window: it looks for newer work
  await expect.poll(() => typed).toBe(true)
  await expect.poll(() => states(disk.now)[0].note, { timeout: 10_000 }).toMatch(/laptop[^]*tablet|tablet[^]*laptop/)
  await other.context().close()
})

const topics = (d: Disk): string[] => d?.snapshot.tables.courses[0]?.concepts.map((c: any) => c.title) ?? []
const addTopic = async (page: Page, title: string) => { await page.locator('summary', { hasText: 'Add what you learned today' }).click(); await page.getByPlaceholder('Say it in your own words: the topic you covered').fill(title); await page.getByRole('button', { name: 'Add to course' }).click() }

test('topics added on one device stay when the other opens a lesson of the course', async ({ page, browser }) => {
  const disk = { now: null as Disk, n: 0 }
  await join(page, disk)
  await newCourse(page)
  await openFirstLesson(page)
  await expect.poll(() => states(disk.now).some((s) => s.phase === 'practice')).toBe(true)
  const other = await (await browser.newContext()).newPage()
  await join(other, disk)
  await other.goto('/')
  await you(other)
  await expect.poll(() => meta(disk.now, 'resume')?.view).toBe('you')
  await lesson(page) // a sync just now may have brought this device to the page of the other one

  await openCourse(page)
  await addTopic(page, 'Ice cores')
  await expect.poll(() => topics(disk.now)).toContain('Ice cores')
  const laptop = disk.now!.savedBy
  await lesson(other)
  await expect.poll(() => disk.now!.savedBy).not.toBe(laptop)
  expect(topics(disk.now)).toContain('Ice cores')
  await other.reload()
  await openCourse(other)
  await expect(other.getByText('Ice cores').first()).toBeVisible()
  await other.context().close()
})

test('a second tab that still holds the old course keeps the topics added in the first', async ({ page, context }) => {
  const disk = { now: null as Disk, n: 0 }
  await join(page, disk)
  await newCourse(page)
  const tab = await context.newPage()
  await join(tab, disk)
  await tab.goto('/')
  await openCourse(tab)
  await openCourse(page)
  await addTopic(page, 'Ice cores')
  await expect.poll(() => topics(disk.now)).toContain('Ice cores')
  await tab.getByRole('textbox', { name: 'Exam date' }).fill('2027-02-01')
  await expect.poll(() => disk.now?.snapshot.tables.courses[0].examDate).toBe('2027-02-01')
  expect(topics(disk.now)).toContain('Ice cores')
  await expect(tab.getByText('Ice cores').first()).toBeVisible()
})
