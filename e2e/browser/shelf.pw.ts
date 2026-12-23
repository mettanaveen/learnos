// A new course goes on the shelf that already means the same field; nothing the learner has moves. Fake AI, no real key.
import { expect, test, type Page } from '@playwright/test'
import { fake, setup } from './fake.ts'
import { newCourse } from './flow.ts'

let field = ''
test.beforeEach(async ({ page }) => {
  fake.tweak = (kind, json) => (kind === 'outline' ? { ...json, intent: { ...json.intent, field } } : json)
  await setup(page)
})
test.afterEach(() => { fake.tweak = undefined })
const add = async (page: Page, topic: string, f: string) => { field = f; await newCourse(page, topic); await page.getByRole('button', { name: 'Home', exact: true }).first().click(); await expect(page.getByRole('heading', { name: /shelves/i })).toBeVisible() }
const shelf = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

test('a course in Robotics Engineering joins the Robotics shelf, also after a reload; Software Engineering gets its own', async ({ page }) => {
  await add(page, 'Path planning for mobile robots', 'Robotics')
  await add(page, 'Gripper design for robot arms', 'Robotics Engineering')
  await expect(shelf(page, 'Robotics')).toContainText('Path planning')
  await expect(shelf(page, 'Robotics')).toContainText('Gripper design')
  await expect(shelf(page, 'Robotics Engineering')).toHaveCount(0)
  await add(page, 'Version control for teams', 'Software Engineering')
  await expect(shelf(page, 'Software Engineering')).toContainText('Version control')
  await expect(shelf(page, 'Robotics')).not.toContainText('Version control')
  await page.reload()
  await expect(shelf(page, 'Robotics')).toContainText('Gripper design')
})

test('courses that are already on two near-identical shelves stay where they are', async ({ page }) => {
  await add(page, 'Path planning for mobile robots', 'Robotics')
  await add(page, 'Gripper design for robot arms', 'Law')
  page.on('dialog', (d) => void d.accept())
  await shelf(page, 'Law').getByRole('button', { name: /rename/i }).click() // the learner's own choice of name
  await page.getByRole('textbox', { name: /name/i }).fill('Robotics Engineering')
  await page.keyboard.press('Enter')
  await expect(shelf(page, 'Robotics Engineering')).toContainText('Gripper design')
  await add(page, 'Sensors for walking robots', 'Robotics')
  await expect(shelf(page, 'Robotics')).toContainText('Sensors')
  await expect(shelf(page, 'Robotics')).toContainText('Path planning')
  await expect(shelf(page, 'Robotics')).not.toContainText('Gripper design')
  await expect(shelf(page, 'Robotics Engineering')).toContainText('Gripper design')
})
