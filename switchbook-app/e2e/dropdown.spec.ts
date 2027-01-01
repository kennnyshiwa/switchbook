import { expect, test, type Page } from '@playwright/test'
import { E2E_SWITCHES, E2E_USER } from './seed'

const [aurora, , comet] = E2E_SWITCHES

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

const comboFor = (page: Page, selectSelector: string) =>
  page.locator(selectSelector).locator('xpath=following-sibling::input[@role="combobox"]')

const focusedRole = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('role'))

test('browse manufacturer dropdown: arrows keep focus in the input, Backspace edits the query', async ({ page }) => {
  await page.goto('/switches/browse')
  await expect(page.getByText(aurora.name, { exact: true })).toBeVisible()
  const select = page.locator('select').filter({ has: page.locator('option', { hasText: 'All Manufacturers' }) })
  const input = comboFor(page, 'select:has(option:text-is("All Manufacturers"))')
  await expect(input).toHaveValue('All Manufacturers')

  await input.click()
  await expect(input).toHaveAttribute('aria-expanded', 'true')
  // Mistype, then arrow down the list.
  await page.keyboard.type('nx')
  await expect(input).toHaveValue('nx')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  expect(await focusedRole(page)).toBe('combobox')
  await expect(input).toHaveValue('nx')

  // Backspace edits the query instead of doing nothing.
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await expect(input).toHaveValue('')
  expect(await focusedRole(page)).toBe('combobox')

  // Retype and pick with Enter.
  await page.keyboard.type('nova')
  await expect(page.getByRole('option', { name: comet.manufacturer, exact: true })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(input).toHaveAttribute('aria-expanded', 'false')
  await expect(input).toHaveValue(comet.manufacturer)
  await expect(select).toHaveValue(comet.manufacturer)
  await expect(page.getByText(comet.name, { exact: true })).toBeVisible()
  await expect(page.getByText(aurora.name, { exact: true })).toHaveCount(0)
})

test('browse type dropdown: fix a mistyped query from the keyboard, Escape and Tab behave', async ({ page }) => {
  await page.goto('/switches/browse')
  await expect(page.getByText(aurora.name, { exact: true })).toBeVisible()
  const select = page.locator('select').filter({ has: page.locator('option', { hasText: 'All Types' }) })
  const input = comboFor(page, 'select:has(option:text-is("All Types"))')
  await expect(input).toHaveValue('All Types')
  const options = page.getByRole('option')
  const target = (await select.locator('option').allInnerTexts()).find(t => t !== 'All Types')!
  const typed = target.slice(0, 3)

  await input.click()
  // Mistype: no option matches, then arrow down anyway.
  await page.keyboard.type('qz')
  await expect(input).toHaveValue('qz')
  await expect(options).toHaveCount(0)
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  expect(await focusedRole(page)).toBe('combobox')

  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await expect(input).toHaveValue('')
  await page.keyboard.type(typed)
  await expect(input).toHaveValue(typed)
  await expect(options.filter({ hasText: target }).first()).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(input).toHaveAttribute('aria-activedescendant', /-opt-\d+$/)
  expect(await focusedRole(page)).toBe('combobox')
  await page.keyboard.press('Enter')
  await expect(input).toHaveValue(target)
  await expect(select).not.toHaveValue('')
  const chosen = await select.inputValue()

  // Escape closes the list; a second Escape clears the choice.
  await input.click()
  await page.keyboard.press('Escape')
  await expect(input).toHaveAttribute('aria-expanded', 'false')
  await expect(select).toHaveValue(chosen)
  await page.keyboard.press('Escape')
  await expect(select).toHaveValue('')

  // Tab moves on to the next field instead of into the list.
  await input.click()
  await page.keyboard.type(typed)
  await page.keyboard.press('Tab')
  await expect(select).toHaveValue(chosen)
  await expect(input).toHaveAttribute('aria-expanded', 'false')
  expect(await focusedRole(page)).not.toBe('listbox')
})

test('manufacturer autocomplete: Tab does not move focus into the suggestion list', async ({ page }) => {
  // Serve a fixed manufacturer list so the suggestion list is long enough to scroll.
  const names = ['Akko', 'Cherry', 'Durock', 'E2E Labs', 'Gateron', 'Greetech', 'Huano', 'JWK', 'Kailh', 'Keygeek', 'Nova Switch Co', 'Outemu']
  // The add-switch form waits for materials and stem shapes, which CI doesn't seed.
  await page.route('**/api/materials', route =>
    route.fulfill({ json: [{ id: 'mat-1', name: 'Nylon' }, { id: 'mat-2', name: 'POM' }] }))
  await page.route('**/api/stem-shapes', route =>
    route.fulfill({ json: [{ id: 'stem-1', name: 'MX' }, { id: 'stem-2', name: 'Box' }] }))
  await page.route('**/api/manufacturers?q=*', route =>
    route.fulfill({ json: names.map((name, i) => ({ id: 'mfr-' + i, name })) }))
  await signIn(page)
  await page.getByRole('button', { name: /^Add (your first switch|Switch)$/ }).first().click()
  const input = page.getByPlaceholder('Type to search manufacturers...')
  await input.click()
  await page.keyboard.type('e')
  const list = input.locator('xpath=ancestor::div[contains(@class,"relative")][1]/div[contains(@class,"overflow-auto")]')
  await expect(list).toBeVisible()
  await page.keyboard.press('Tab')
  const inList = await page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null
    return !!a && a.classList.contains('overflow-auto')
  })
  expect(inList).toBe(false)

  // Arrowing down and Backspace still edit the query.
  await input.click()
  await input.fill('')
  await page.keyboard.type('e')
  await expect(list).toBeVisible()
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  expect(await page.evaluate(() => document.activeElement?.getAttribute('placeholder'))).toBe('Type to search manufacturers...')
  await page.keyboard.press('Backspace')
  await expect(input).toHaveValue('')
})
