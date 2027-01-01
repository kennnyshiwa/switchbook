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
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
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

test('stem shape dropdown in the add-switch form: fix a mistyped "mx" from the keyboard', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: /^Add (your first switch|Switch)$/ }).first().click()
  const select = page.locator('select[name="stemShape"]')
  const input = comboFor(page, 'select[name="stemShape"]')
  await expect(input).toBeVisible()
  await input.scrollIntoViewIfNeeded()

  await input.click()
  await page.keyboard.type('nx')
  await expect(input).toHaveValue('nx')
  await expect(page.getByRole('option')).toHaveCount(0)
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  expect(await focusedRole(page)).toBe('combobox')

  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await expect(input).toHaveValue('')
  await page.keyboard.type('mx')
  await expect(input).toHaveValue('mx')
  const options = page.getByRole('option')
  await expect(options.first()).toHaveText('MX')
  await page.keyboard.press('ArrowDown')
  await expect(input).toHaveAttribute('aria-activedescendant', /-opt-\d+$/)
  expect(await focusedRole(page)).toBe('combobox')
  await page.keyboard.press('ArrowUp')
  await expect(input).not.toHaveAttribute('aria-activedescendant', /.*/)
  await page.keyboard.press('Enter')
  await expect(input).toHaveValue('MX')
  await expect(select).toHaveValue('MX')

  // Escape closes the list; a second Escape clears the choice.
  await input.click()
  await page.keyboard.press('Escape')
  await expect(input).toHaveAttribute('aria-expanded', 'false')
  await expect(select).toHaveValue('MX')
  await page.keyboard.press('Escape')
  await expect(select).toHaveValue('')

  // Tab moves on to the next field instead of into the list.
  await input.click()
  await page.keyboard.type('al')
  await page.keyboard.press('Tab')
  await expect(select).toHaveValue('Alps')
  expect(await focusedRole(page)).not.toBe('listbox')
})

test('manufacturer autocomplete: Tab does not move focus into the suggestion list', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: /^Add (your first switch|Switch)$/ }).first().click()
  const input = page.getByPlaceholder('Type to search manufacturers...')
  await input.click()
  await page.keyboard.type('a')
  const list = input.locator('xpath=ancestor::div[contains(@class,"relative")][1]/div[contains(@class,"overflow-auto")]')
  await expect(list).toBeVisible()
  await page.keyboard.press('Tab')
  const inList = await page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null
    return !!a && a.classList.contains('overflow-auto')
  })
  expect(inList).toBe(false)
  // Arrowing and Backspace still edit the query.
  await input.click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Backspace')
  await expect(input).toHaveValue('')
})
