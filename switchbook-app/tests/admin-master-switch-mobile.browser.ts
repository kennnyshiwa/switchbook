import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'
import postcss from 'postcss'
import tailwindcss from 'tailwindcss'
import { chromium, type Page } from 'playwright-core'
import tailwindConfig from '../tailwind.config'

// Render the real client page and Tailwind stylesheet in isolation. Only Next's
// navigation adapter and list API responses are mocked; no account or DB needed.
const longValue = `https://example.test/switch/${'unbroken-reference-'.repeat(20)}`
const user = { id: 'reviewer', username: 'reviewer', email: `${'longaddress'.repeat(12)}@example.test` }
const submissions = [{
  id: 'submission', name: 'MMD Holy Panda V1.5', manufacturer: 'MMD', type: 'TACTILE',
  status: 'PENDING', submittedBy: user, createdAt: '2026-11-05T12:00:00Z',
  originalSubmissionData: { name: longValue, manufacturer: longValue, notes: longValue, imageUrl: longValue },
}]
const edits = ['Kailh Infinite', 'MMD Holy Panda V1.5'].map((name, i) => ({
  id: `edit-${i}`, masterSwitchId: `switch-${i}`,
  masterSwitch: { id: `switch-${i}`, name, manufacturer: 'Kailh' },
  editedBy: user, changedFields: ['notes'], status: 'PENDING', editedAt: '2026-11-05T12:00:00Z',
  previousData: { notes: longValue },
  newData: { notes: longValue, editReason: `Merge switches and set 无极轴 as the Chinese name. Source: ${longValue}` },
}))

async function assertFits(page: Page, label: string) {
  const geometry = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    outside: Array.from(document.querySelectorAll('button, a, h1, h3, nav')).filter(element => {
      const rect = element.getBoundingClientRect()
      return rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1)
    }).map(element => element.textContent),
  }))
  assert.ok(geometry.document <= geometry.viewport + 1, `${label}: document overflow ${JSON.stringify(geometry)}`)
  assert.ok(geometry.body <= geometry.viewport + 1, `${label}: body overflow`)
  assert.deepEqual(geometry.outside, [], `${label}: clipped controls or titles`)
  for (const button of await page.getByRole('button', { name: /^(Approve|Reject)$/ }).all()) {
    const rect = await button.boundingBox()
    assert.ok(rect && rect.height >= 44 && rect.width >= 44, `${label}: moderation touch target`)
    await button.click({ trial: true })
  }
}

test('moderation cards fit mobile and desktop, including expanded long values and both queues', async t => {
  const appRoot = path.resolve(__dirname, '..')
  const result = await build({
    stdin: {
      contents: "import React from 'react'; import {createRoot} from 'react-dom/client'; import Page from './src/app/admin/master-switches/page'; createRoot(document.getElementById('root')).render(<Page />);",
      resolveDir: appRoot, loader: 'tsx',
    },
    bundle: true, write: false, platform: 'browser', jsx: 'automatic',
    tsconfig: path.join(appRoot, 'tsconfig.json'),
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'test-navigation', setup(build) {
      build.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'test-navigation' }))
      build.onLoad({ filter: /.*/, namespace: 'test-navigation' }, () => ({
        contents: 'import React from "react"; export default function Link(props) { return <a {...props} /> }',
        loader: 'tsx', resolveDir: appRoot,
      }))
    } }],
  })
  const css = await postcss([tailwindcss({
    ...tailwindConfig,
    content: [path.join(appRoot, 'src/app/admin/master-switches/page.tsx'), path.join(appRoot, 'src/utils/linkify.tsx')],
  })]).process(await readFile(path.join(appRoot, 'src/app/globals.css'), 'utf8'), { from: undefined })
  const mutations: string[] = []
  const server = createServer((req, res) => {
    const pathname = new URL(req.url!, 'http://localhost').pathname
    if (req.method !== 'GET') mutations.push(`${req.method} ${pathname}`)
    if (pathname === '/page.js') {
      res.setHeader('Content-Type', 'application/javascript')
      res.end(result.outputFiles[0].contents)
    } else if (pathname === '/page.css') {
      res.setHeader('Content-Type', 'text/css')
      res.end(css.css)
    } else if (pathname.startsWith('/api/')) {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(pathname === '/api/admin/master-switches' ? submissions : edits))
    } else {
      res.setHeader('Content-Type', 'text/html')
      res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/page.css"></head><body><div id="root"></div><script src="/page.js"></script></body></html>')
    }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_CHROMIUM_PATH, headless: true })
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.route('https://example.test/**', route => route.abort())
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))

  for (const width of [320, 390, 430, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    for (const theme of ['light', 'dark']) {
      const label = `${width}px ${theme}`
      await page.goto(`http://127.0.0.1:${address.port}`)
      await page.evaluate(theme => document.documentElement.classList.toggle('dark', theme === 'dark'), theme)
      await page.getByRole('heading', { name: 'MMD Holy Panda V1.5', exact: true }).waitFor()
      await assertFits(page, `${label} submissions`)
      await page.getByRole('button', { name: 'View Details' }).click()
      await page.getByRole('heading', { name: 'Full Switch Details' }).waitFor()
      await assertFits(page, `${label} expanded submission`)
      await page.getByRole('button', { name: 'Edit Suggestions' }).click()
      await page.getByRole('heading', { name: 'Edit Suggestion for Kailh Infinite' }).waitFor()
      await assertFits(page, `${label} edits`)
      await page.getByRole('button', { name: 'View Changes' }).first().click()
      await page.getByRole('heading', { name: 'Proposed Changes' }).waitFor()
      await assertFits(page, `${label} expanded edit`)
      // Exercise the actual handler, but dismiss its confirmation: no moderation write.
      const dialogPromise = page.waitForEvent('dialog')
      const clickPromise = page.getByRole('button', { name: 'Approve', exact: true }).first().click()
      const dialog = await dialogPromise
      assert.match(dialog.message(), /approve this edit suggestion/)
      await dialog.dismiss()
      await clickPromise
      if (process.env.BROWSER_ARTIFACT_DIR && theme === 'dark') {
        await mkdir(process.env.BROWSER_ARTIFACT_DIR, { recursive: true })
        await page.screenshot({ path: path.join(process.env.BROWSER_ARTIFACT_DIR, `master-switches-${width}.png`), fullPage: true })
      }
      t.diagnostic(`${label}: both queues and expanded content fit; actions reachable`)
    }
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(mutations, [], 'layout checks must not approve or reject anything')
})
