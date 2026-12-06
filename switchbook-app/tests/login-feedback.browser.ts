import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium, type Route } from 'playwright-core'

test('credentials sign-in reports pending authentication and navigation, prevents duplicates and recovers from failures', { timeout: 60_000 }, async t => {
  const appRoot = path.resolve(__dirname, '..')
  const result = await build({
    stdin: {
      contents: "import React from 'react'; import {createRoot} from 'react-dom/client'; import Page from './src/app/auth/login/page'; createRoot(document.getElementById('root')).render(<Page />);",
      resolveDir: appRoot, loader: 'tsx',
    },
    bundle: true, write: false, platform: 'browser', jsx: 'automatic',
    tsconfig: path.join(appRoot, 'tsconfig.json'), define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
    plugins: [{ name: 'test-navigation', setup(build) {
      build.onResolve({ filter: /^next\/(link|navigation)$/ }, args => ({ path: args.path, namespace: 'test-navigation' }))
      build.onLoad({ filter: /.*/, namespace: 'test-navigation' }, args => ({
        contents: args.path === 'next/link'
          ? 'import React from "react"; export default function Link(props) { return <a {...props} /> }'
          : `const params=new URLSearchParams(); const router={replace(path){window.__navigation=path},refresh(){window.__refreshed=true}}; export const useRouter=()=>router; export const useSearchParams=()=>params;`,
        loader: 'tsx', resolveDir: appRoot,
      }))
    } }],
  })
  const server = createServer((req, res) => {
    if (req.url === '/page.js') {
      res.setHeader('Content-Type', 'application/javascript'); res.end(result.outputFiles[0].contents)
    } else {
      res.setHeader('Content-Type', 'text/html')
      res.end('<!doctype html><html><body><div id="root"></div><script src="/page.js"></script></body></html>')
    }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise<void>((resolve, reject) => { server.closeAllConnections(); server.close(error => error ? reject(error) : resolve()) }))
  const address = server.address(); assert.ok(address && typeof address !== 'string')
  const baseUrl = `http://127.0.0.1:${address.port}`
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_CHROMIUM_PATH, headless: true })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  let pending: Route | undefined
  let attempts = 0
  await page.route('**/api/auth/**', async route => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname === '/api/auth/providers') {
      await route.fulfill({ json: { credentials: { id: 'credentials', type: 'credentials' } } })
    } else if (pathname === '/api/auth/csrf') {
      await route.fulfill({ json: { csrfToken: 'test-only-token' } })
    } else if (pathname === '/api/auth/callback/credentials') {
      attempts++; pending = route
    } else { await route.fulfill({ json: null }) }
  })
  const begin = async () => {
    pending = undefined
    await page.getByLabel('Username', { exact: true }).fill('test_user')
    await page.getByLabel('Password', { exact: true }).fill('test-password')
    const request = page.waitForRequest(request => new URL(request.url()).pathname === '/api/auth/callback/credentials')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await request
    await page.getByRole('status').filter({ hasText: 'Checking your sign-in details' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Signing in...' }).isDisabled(), true)
    assert.equal(await page.getByRole('button', { name: 'Sign in with Discord' }).isDisabled(), true)
    assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('readonly'), '')
    assert.equal(await page.locator('form').getAttribute('aria-busy'), 'true')
    assert.equal(await page.locator('button[type=submit] svg[aria-hidden=true]').count(), 1)
  }

  await page.goto(baseUrl)
  assert.deepEqual(errors, [], 'login must render before interaction')
  // Invalid input should never enter a pending state or call the auth API.
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: 'Username is required' }).waitFor()
  assert.equal(attempts, 0)
  await begin()
  await page.locator('form').evaluate(form => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  await page.waitForTimeout(100)
  assert.equal(attempts, 1, 'duplicate submission guard')
  assert.ok(pending)
  await pending.fulfill({ status: 401, json: { url: `${baseUrl}/auth/login?error=CredentialsSignin` } })
  await page.getByRole('alert').filter({ hasText: 'Invalid username or password' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Sign in', exact: true }).isEnabled(), true)
  assert.equal(await page.locator('form').getAttribute('aria-busy'), 'false')

  await begin()
  assert.ok(pending)
  await pending.abort('failed')
  await page.getByRole('alert').filter({ hasText: 'Something went wrong' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Sign in', exact: true }).isEnabled(), true)
  assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('readonly'), null)

  await begin()
  assert.ok(pending)
  await pending.fulfill({ json: { url: `${baseUrl}/dashboard` } })
  await page.getByRole('status').filter({ hasText: 'Signed in. Loading your collection' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Opening your collection...' }).isDisabled(), true)
  // The mocked router intentionally holds navigation open: pending must not reset
  // merely because authentication returned, nor trigger a competing refresh.
  const navigation = await page.evaluate(() => ({
    path: (window as any).__navigation, refreshed: Boolean((window as any).__refreshed),
  }))
  assert.deepEqual(navigation, { path: '/dashboard', refreshed: false })
  assert.equal(await page.locator('form').getAttribute('aria-busy'), 'true')
  assert.equal(attempts, 3)
  assert.deepEqual(errors, [])
})
