import { expect, test, type Page } from '@playwright/test'
import { E2E_SWITCHES, E2E_USER } from './seed'

const [aurora, borealis, comet] = E2E_SWITCHES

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

test.describe('public', () => {
  test('home page loads', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Welcome to Switchbook' })).toBeVisible()
  })

  test('browse list shows seeded switches', async ({ page }) => {
    await page.goto('/switches/browse')
    await expect(page.getByRole('heading', { name: 'Browse Master Switches' })).toBeVisible()
    for (const sw of E2E_SWITCHES) await expect(page.getByText(sw.name, { exact: true })).toBeVisible()
  })

  test('search and manufacturer filter narrow the list', async ({ page }) => {
    await page.goto('/switches/browse')
    await expect(page.getByText(aurora.name, { exact: true })).toBeVisible()

    await page.getByPlaceholder('Search switches...').fill('Borealis')
    await expect(page.getByText(borealis.name, { exact: true })).toBeVisible()
    await expect(page.getByText(aurora.name, { exact: true })).toHaveCount(0)
    await expect(page.getByText(comet.name, { exact: true })).toHaveCount(0)

    await page.getByPlaceholder('Search switches...').fill('')
    await page.locator('select').filter({ has: page.locator('option', { hasText: 'All Manufacturers' }) }).selectOption(comet.manufacturer)
    await expect(page.getByText(comet.name, { exact: true })).toBeVisible()
    await expect(page.getByText(aurora.name, { exact: true })).toHaveCount(0)
    await expect(page.getByText(borealis.name, { exact: true })).toHaveCount(0)
  })

  test('switch detail page shows name and specs', async ({ page }) => {
    await page.goto('/switches/' + aurora.id)
    await expect(page.getByRole('heading', { level: 1, name: aurora.name })).toBeVisible()
    const spec = (label: string) => page.locator('dt', { hasText: new RegExp('^' + label + '$') }).locator('xpath=following-sibling::dd[1]')
    await expect(spec('Manufacturer')).toContainText(aurora.manufacturer)
    await expect(spec('Actuation Force')).toContainText(String(aurora.actuationForce))
    await expect(spec('Spring Weight')).toContainText(aurora.springWeight)
  })

  test('sign-in page offers Discord and credentials', async ({ page }) => {
    await page.goto('/auth/login')
    await expect(page.getByRole('button', { name: 'Sign in with Discord' })).toBeVisible()
    await expect(page.getByLabel('Username', { exact: true })).toBeVisible()
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible()
  })

  test('unauthenticated API is rejected and oversized bodies get 413', async ({ request }) => {
    const health = await request.get('/api/health')
    expect(health.status()).toBe(401)
    expect(await health.json()).toEqual({ error: 'Unauthorized' })

    const oversized = await request.post('/api/switches', {
      headers: { 'content-type': 'application/json' },
      data: JSON.stringify({ notes: 'x'.repeat(11 * 1024 * 1024) }),
    })
    expect(oversized.status()).toBe(413)
    expect(await oversized.json()).toEqual({ error: 'Request body too large' })
  })

  test('invalid master switch query params get a 400 with validation details', async ({ request }) => {
    for (const query of ['sort=bogus', 'order=sideways']) {
      const response = await request.get('/api/master-switches?' + query)
      expect(response.status()).toBe(400)
      const body = await response.json()
      expect(body.error).toBe('Invalid query parameters')
      expect(body.details[0].path).toEqual([query.split('=')[0]])
    }
    const valid = await request.get('/api/master-switches?sort=name&order=desc')
    expect(valid.status()).toBe(200)
  })
})

test.describe.serial('signed in', () => {
  test('collection page loads for the seeded user', async ({ page }) => {
    await signIn(page)
    await expect(page.getByText('Welcome back, ' + E2E_USER.username + '!')).toBeVisible()
    // The seed empties the collection, so the write test below starts from zero.
    await expect(page.getByText(aurora.name)).toHaveCount(0)
  })

  test('adding a master switch puts it in the collection', async ({ page }) => {
    await signIn(page)
    await page.goto('/switches/' + aurora.id)
    await expect(page.getByRole('heading', { level: 1, name: aurora.name })).toBeVisible()
    const added = page.waitForResponse(r => r.url().endsWith('/api/master-switches/' + aurora.id + '/add-to-collection') && r.request().method() === 'POST')
    await page.getByRole('button', { name: 'Add to Collection', exact: true }).click()
    expect((await added).ok()).toBe(true)

    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: 'My Switch Collection' })).toBeVisible()
    await expect(page.getByText(aurora.name).first()).toBeVisible()
  })
})
