import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { z, ZOD3_CUID, ZOD3_DATETIME } from '../src/lib/zod'
import { quantitySchema, changePasswordSchema } from '../src/lib/validation'
import { proposedSwitchSchema, correctionSchema } from '../src/lib/partner-api/schemas'

const messages = (schema: z.ZodType, input: unknown) => {
  const result = schema.safeParse(input)
  assert.equal(result.success, false)
  return result.error!.issues.map(issue => [issue.path.join('.'), issue.message])
}

test('zod 4 issues keep the zod 3 default messages', () => {
  assert.deepEqual(messages(z.object({ a: z.string(), b: z.number() }), { b: 'x' }), [['a', 'Required'], ['b', 'Expected number, received string']])
  assert.deepEqual(messages(z.object({ a: z.string().min(2).max(3) }), { a: 'a' }), [['a', 'String must contain at least 2 character(s)']])
  assert.deepEqual(messages(z.string().max(3), 'abcd'), [['', 'String must contain at most 3 character(s)']])
  assert.deepEqual(messages(z.array(z.string()).min(1).max(2), []), [['', 'Array must contain at least 1 element(s)']])
  assert.deepEqual(messages(z.number().min(1).max(5), 9), [['', 'Number must be less than or equal to 5']])
  assert.deepEqual(messages(z.number().int(), 1.5), [['', 'Expected integer, received float']])
  assert.deepEqual(messages(z.number(), NaN), [['', 'Expected number, received nan']])
  assert.deepEqual(messages(z.object({ role: z.enum(['USER', 'ADMIN']) }), {}), [['role', 'Required']])
  assert.deepEqual(messages(z.enum(['USER', 'ADMIN']), 'ROOT'), [['', "Invalid enum value. Expected 'USER' | 'ADMIN', received 'ROOT'"]])
  assert.deepEqual(messages(z.literal(true), false), [['', 'Invalid literal value, expected true']])
  assert.deepEqual(messages(z.object({ a: z.string() }).strict(), { a: 'x', b: 1, c: 2 }), [['', "Unrecognized key(s) in object: 'b', 'c'"]])
  assert.deepEqual(messages(z.discriminatedUnion('status', [z.object({ status: z.literal('A') }), z.object({ status: z.literal('B') })]), { status: 'C' }), [['status', "Invalid discriminator value. Expected 'A' | 'B'"]])
  assert.deepEqual(messages(z.string().email(), 'nope'), [['', 'Invalid email']])
  assert.deepEqual(messages(z.string().regex(/^a$/), 'b'), [['', 'Invalid']])
  assert.deepEqual(messages(z.string().refine(() => false), 'b'), [['', 'Invalid input']])
  assert.deepEqual(messages(correctionSchema, { changes: [], reason: 'long enough reason' }), [['changes', 'Expected object, received array']])
})

test('custom messages and refine paths are unchanged', () => {
  // Placeholder fixtures that satisfy the password rules.
  const newPassword = 'test-' + 'Pass1'
  const confirmPassword = 'test-' + 'Pass2'
  assert.deepEqual(messages(changePasswordSchema, { currentPassword: 'current', newPassword, confirmPassword }), [['confirmPassword', "Passwords don't match"]])
  const quantity = z.object({ quantity: quantitySchema })
  assert.deepEqual(messages(quantity, { quantity: 'abc' }), [['quantity', 'Quantity must be a whole number']])
  assert.deepEqual(messages(quantity, { quantity: -1.5 }), [['quantity', 'Quantity must be a whole number'], ['quantity', 'Quantity cannot be negative']])
  assert.deepEqual(messages(quantity, { quantity: 1e20 }), [['quantity', 'Quantity is too large']])
  assert.deepEqual(quantity.parse({}), {})
  assert.deepEqual(quantity.parse({ quantity: ' 7 ' }), { quantity: 7 })
})

test('partner errors keep the flatten shape and URLs are stored as sent', () => {
  const result = proposedSwitchSchema.safeParse({ name: 'A', manufacturer: 'B', submissionNotes: 'short', photos: [{ url: 'nope', alt: 'a' }] })
  assert.equal(result.success, false)
  assert.deepEqual(z.flattenError(result.error!), {
    formErrors: [],
    fieldErrors: { photos: ['Invalid url'], submissionNotes: ['String must contain at least 10 character(s)'] },
  })
  const ok = proposedSwitchSchema.parse({ name: ' A ', manufacturer: 'B', submissionNotes: 'long enough notes', photos: [{ url: ' https://x.example/a.png ', alt: 'a' }] })
  assert.equal(ok.name, 'A')
  assert.equal(ok.photos[0].url, ' https://x.example/a.png ')
  assert.equal(ok.confirmNotDuplicate, false)
})

test('cuid and datetime checks accept what zod 3 accepted', () => {
  for (const id of ['clxyz12345678901234567890', 'cKABCDEFGH', 'cabc_defgh']) assert.ok(ZOD3_CUID.test(id), id)
  for (const id of ['xabcdefghi', 'clabc', 'c1234 5678']) assert.ok(!ZOD3_CUID.test(id), id)
  for (const value of ['2026-01-01T10:00:00Z', '2026-01-01T10:00Z', '2026-01-01T10:00:00.123456Z', '2024-02-29T00:00:00Z']) assert.ok(ZOD3_DATETIME.test(value), value)
  for (const value of ['2026-01-01', '2026-01-01T10:00:00+02:00', '2026-02-30T10:00:00Z', '2025-02-29T00:00:00Z']) assert.ok(!ZOD3_DATETIME.test(value), value)
})

const nativeRequire = createRequire(import.meta.url)
const suggestEdit = build({
  entryPoints: ['src/app/api/master-switches/[id]/suggest-edit/route.ts'],
  bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external',
  plugins: [{ name: 'route-boundaries', setup(builder) {
    builder.onResolve({ filter: /^@\/lib\/(auth|prisma|email|catalog-mutation)$/ }, args => ({ path: args.path, external: true }))
  } }],
})

async function loadSuggestEdit(prisma: unknown) {
  const dependencies: Record<string, unknown> = {
    '@/lib/auth': { auth: async () => ({ user: { id: 'user-1' } }) },
    '@/lib/prisma': { prisma },
    '@/lib/email': { sendAdminEditSuggestionEmail: async () => {} },
    '@/lib/catalog-mutation': { withActiveCatalogMutation: (client: unknown, _id: string, run: (client: unknown) => unknown) => run(client) },
  }
  const mod = { exports: {} as any }
  new Function('require', 'module', 'exports', (await suggestEdit).outputFiles[0].text)((name: string) => dependencies[name] || nativeRequire(name), mod, mod.exports)
  return mod.exports
}

test('suggest-edit stores omitted optional text as null and returns zod issues on bad input', async () => {
  const created: any[] = []
  const prisma = {
    masterSwitch: { findUnique: async () => ({ id: 'm-1', status: 'APPROVED', name: 'Master', version: 1 }) },
    masterSwitchEdit: { create: async (args: any) => { created.push(args.data); return { id: 'e-1', masterSwitch: { name: 'Master' }, editedBy: { username: 'u' } } } },
    user: { findMany: async () => [] },
  }
  const { POST } = await loadSuggestEdit(prisma)
  const call = (body: unknown) => POST(new Request('http://localhost/api/master-switches/m-1/suggest-edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: 'm-1' }) })

  const ok = await call({ name: 'New', manufacturer: 'Acme', editReason: 'Fixing the name', changedFields: ['name'] })
  assert.equal(ok.status, 200)
  assert.equal(created[0].newData.notes, null)
  assert.equal(created[0].newData.imageUrl, null)
  assert.equal(created[0].newData.frankenStem, null)

  const bad = await call({ name: '', manufacturer: 'Acme', editReason: 'short', changedFields: [] })
  assert.equal(bad.status, 400)
  const body = await bad.json()
  assert.equal(body.error, 'Validation failed')
  assert.deepEqual(body.details.map((issue: any) => [issue.path.join('.'), issue.message, issue.code]), [
    ['name', 'Name is required', 'too_small'],
    ['editReason', 'String must contain at least 10 character(s)', 'too_small'],
    ['changedFields', 'Array must contain at least 1 element(s)', 'too_small'],
  ])
})
