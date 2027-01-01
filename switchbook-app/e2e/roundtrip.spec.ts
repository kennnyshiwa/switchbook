import { expect, type Page } from '@playwright/test'
import { test as base } from '@playwright/test'
import { execFileSync } from 'child_process'
import { E2E_USER } from './seed'

async function signIn(page: Page) {
  const password = process.env.E2E_USER_PASSWORD
  if (!password) throw new Error('E2E_USER_PASSWORD is required')
  await page.goto('/auth/login')
  await page.getByLabel('Username', { exact: true }).fill(E2E_USER.username)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('**/dashboard')
  await expect(page.getByRole('heading', { name: 'My Switch Collection' })).toBeVisible()
}

async function stubFormLookups(page: Page) {
  // The add/edit form waits for materials and stem shapes, which CI doesn't seed.
  await page.route('**/api/materials', route =>
    route.fulfill({ json: [{ id: 'mat-1', name: 'Nylon' }, { id: 'mat-2', name: 'POM' }] }))
  await page.route('**/api/stem-shapes', route =>
    route.fulfill({ json: [{ id: 'stem-1', name: 'MX' }, { id: 'stem-2', name: 'Box' }] }))
}

// These tests write to the E2E user's collection and notifications; leave it
// empty again so the signed-in smoke tests that run afterwards start from zero.
function cleanUpE2EUser() {
  const user = '(SELECT id FROM "User" WHERE username = \'' + E2E_USER.username + '\')'
  sql('DELETE FROM "Switch" WHERE "userId" IN ' + user)
  sql('DELETE FROM "Notification" WHERE "userId" IN ' + user)
  sql('DELETE FROM "MasterSwitch" WHERE id = \'e2e-rejected-master\'')
  sql('UPDATE "User" SET role = \'USER\' WHERE id IN ' + user)
}

const test = base.extend<{ cleanCollection: void }>({
  cleanCollection: [async ({}, use) => {
    cleanUpE2EUser()
    await use()
    cleanUpE2EUser()
  }, { auto: true }],
})

const combo = (page: Page, name: string) =>
  page.locator('select[name="' + name + '"] ~ input[role="combobox"]')

const card = (page: Page, name: string) =>
  page.locator('div.overflow-hidden').filter({ has: page.getByRole('heading', { name, exact: true }) }).first()

async function openEdit(page: Page, name: string) {
  await card(page, name).locator('button[title="Edit switch"]').click()
  await expect(page.locator('input[name="name"]')).toHaveValue(name)
}

async function openDashboard(page: Page) {
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: 'My Switch Collection' })).toBeVisible()
}

test('manual switch keeps Type and Technology chosen by keyboard, click and blur, through edit', async ({ page }) => {
  await stubFormLookups(page)
  await signIn(page)
  const name = 'E2E Roundtrip Manual'

  await page.getByRole('button', { name: /^Add (your first switch|Switch)$/ }).first().click()
  await page.locator('input[name="name"]').fill(name)
  // Keyboard: type and Enter.
  await combo(page, 'type').click()
  await page.keyboard.type('tact')
  await page.keyboard.press('Enter')
  // Mouse: click the option.
  await combo(page, 'technology').click()
  await page.getByRole('option', { name: 'Optical', exact: true }).click()
  await expect(combo(page, 'type')).toHaveValue('Tactile')
  await expect(combo(page, 'technology')).toHaveValue('Optical')
  const created = page.waitForResponse(r => r.url().endsWith('/api/switches') && r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Create Switch' }).click()
  const createdBody = await (await created).json()
  expect(createdBody.type).toBe('TACTILE')
  expect(createdBody.technology).toBe('OPTICAL')

  await openDashboard(page)
  await openEdit(page, name)
  await expect(combo(page, 'type')).toHaveValue('Tactile')
  await expect(combo(page, 'technology')).toHaveValue('Optical')

  // Edit: keyboard + Tab for type, typing then clicking elsewhere (blur) for technology.
  await combo(page, 'type').click()
  await page.keyboard.type('clicky')
  await page.keyboard.press('Tab')
  await combo(page, 'technology').click()
  await page.keyboard.type('inductive')
  await page.locator('input[name="compatibility"]').click()
  await expect(combo(page, 'technology')).toHaveValue('Inductive')
  const updated = page.waitForResponse(r => /\/api\/switches\/[^/]+$/.test(r.url()) && r.request().method() === 'PUT')
  await page.getByRole('button', { name: 'Update Switch' }).click()
  const updatedBody = await (await updated).json()
  expect(updatedBody.type).toBe('CLICKY')
  expect(updatedBody.technology).toBe('INDUCTIVE')

  await openDashboard(page)
  await openEdit(page, name)
  await expect(combo(page, 'type')).toHaveValue('Clicky')
  await expect(combo(page, 'technology')).toHaveValue('Inductive')
  await expect(page.locator('select[name="type"]')).toHaveValue('CLICKY')
  await expect(page.locator('select[name="technology"]')).toHaveValue('INDUCTIVE')
})

test('a switch whose name is a long URL still shows its edit button', async ({ page }) => {
  await stubFormLookups(page)
  await signIn(page)
  const name = 'https://ysyswitch.saberkeebs.com/images/e2e-example-switch-photo.jpg'
  await page.getByRole('button', { name: /^Add (your first switch|Switch)$/ }).first().click()
  await page.locator('input[name="name"]').fill(name)
  await page.getByRole('button', { name: 'Create Switch' }).click()
  await expect(page.locator('input[name="name"]')).toHaveCount(0)

  await openDashboard(page)
  const urlCard = page.locator('div.overflow-hidden').filter({ hasText: 'e2e-example-switch-photo.jpg' }).first()
  const edit = urlCard.locator('button[title="Edit switch"]')
  await edit.scrollIntoViewIfNeeded()
  await expect(edit).toBeVisible()
  const inside = await edit.evaluate(b => {
    const br = b.getBoundingClientRect()
    const cr = b.closest('div.overflow-hidden')!.getBoundingClientRect()
    const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2)
    return br.right <= cr.right + 1 && !!hit && (hit === b || b.contains(hit))
  })
  expect(inside).toBe(true)
  await edit.click()
  await expect(page.locator('input[name="name"]')).toHaveValue(name)
  await page.locator('input[name="name"]').fill('E2E Renamed From URL')
  await page.getByRole('button', { name: 'Update Switch' }).click()
  await openDashboard(page)
  await expect(page.getByRole('heading', { name: 'E2E Renamed From URL', exact: true })).toBeVisible()
})

test('browse manufacturer filter changes the results', async ({ page }) => {
  await page.goto('/switches/browse')
  await expect(page.getByText('E2E Aurora Linear', { exact: true })).toBeVisible()
  const input = combo(page, '') .first()
  const manufacturer = page.locator('select').filter({ has: page.locator('option', { hasText: 'All Manufacturers' }) })
    .locator('xpath=following-sibling::input[@role="combobox"]')
  await manufacturer.click()
  await page.getByRole('option', { name: 'Nova Switch Co', exact: true }).click()
  await expect(manufacturer).toHaveValue('Nova Switch Co')
  await expect(page.getByText('E2E Comet Clicky', { exact: true })).toBeVisible()
  await expect(page.getByText('E2E Aurora Linear', { exact: true })).toHaveCount(0)
  void input
})

function sql(statement: string) {
  const url = process.env.DATABASE_URL
  if (url) return execFileSync('psql', [url, '-At', '-c', statement], { encoding: 'utf8' }).trim()
  return execFileSync('docker', ['compose', '-f', 'e2e/docker-compose.e2e.yml', 'exec', '-T', 'postgres', 'psql', '-U', 'switchbook', '-d', 'switchbook_e2e', '-At', '-c', statement], { encoding: 'utf8' }).trim()
}

test('rejecting a master switch submission unlinks collection switches tied to it', async ({ page }) => {
  await signIn(page)
  const userId = sql('SELECT id FROM "User" WHERE username = \'' + E2E_USER.username + '\'')
  expect(userId).toBeTruthy()
  sql('UPDATE "User" SET role = \'ADMIN\' WHERE id = \'' + userId + '\'')
  await page.context().clearCookies()
  await signIn(page)
  try {
    sql('INSERT INTO "MasterSwitch" (id, name, status, "submittedById", "updatedAt") VALUES (\'e2e-rejected-master\', \'E2E Rejected Master\', \'PENDING\', \'' + userId + '\', now()) ON CONFLICT (id) DO UPDATE SET status = \'PENDING\'')
    sql('INSERT INTO "Switch" (id, name, "userId", "masterSwitchId", "masterSwitchVersion", "updatedAt") VALUES (\'e2e-linked-switch\', \'E2E Linked Switch\', \'' + userId + '\', \'e2e-rejected-master\', 1, now()) ON CONFLICT (id) DO UPDATE SET "masterSwitchId" = \'e2e-rejected-master\', "masterSwitchVersion" = 1')

    const res = await page.request.post('/api/admin/master-switches/e2e-rejected-master/reject', { data: { reason: 'E2E rejection' } })
    expect(res.status()).toBe(200)
    expect(sql('SELECT status FROM "MasterSwitch" WHERE id = \'e2e-rejected-master\'')).toBe('REJECTED')
    expect(sql('SELECT coalesce("masterSwitchId", \'null\') || \',\' || coalesce("masterSwitchVersion"::text, \'null\') FROM "Switch" WHERE id = \'e2e-linked-switch\'')).toBe('null,null')
  } finally {
    sql('UPDATE "User" SET role = \'USER\' WHERE id = \'' + userId + '\'')
  }
})
