import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createRequire } from 'node:module'
const nativeRequire = createRequire(import.meta.url)
async function load(path: string, db: any, overrides: Record<string, any> = {}) {
  const deps: any = {
    '@/lib/prisma': { prisma: db },
    '@/lib/auth': { auth: async () => ({ user: { id: 'admin', role: 'ADMIN' } }) },
    '@/lib/email': { sendEditSuggestionApprovalEmail: async () => {}, sendEditSuggestionRejectionEmail: async () => {} },
    '@/lib/with-rate-limit': { withSmartRateLimit: (handler: any) => handler },
    ...overrides,
  }
  const bundle = await build({ entryPoints: [path], bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', plugins: [{ name: 'test-dependencies', setup(builder) {
    builder.onResolve({ filter: /^@\// }, args => args.path in deps ? { path: args.path, external: true } : undefined)
  } }] })
  const mod = { exports: {} as any }
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)((name: string) => deps[name] || nativeRequire(name), mod, mod.exports)
  return mod.exports
}
function fixture() {
  let locked = false, committed = false
  const events: string[] = []
  const tx: any = { $executeRawUnsafe: async (sql: string) => {
    if (sql.includes('lock_shared')) { locked = true; events.push('lifecycle-lock') }
    else { assert(locked); events.push('suggestion-lock') }
  } }
  // No global models: any operation outside the guarded transaction fails.
  const db: any = { $transaction: async (callback: any) => { const value = await callback(tx); committed = true; events.push('commit'); return value } }
  return { tx, db, events, assertLocked: () => assert(locked), committed: () => committed }
}
const context = { params: Promise.resolve({ id: 'old' }) }
for (const action of ['approve', 'reject']) {
  for (const state of ['merged-pending', 'already-approved', 'already-rejected']) test(`${action}: fresh lifecycle/status prevents stale suggestion mutation and email (${state})`, async () => {
    const f = fixture(); let mail = 0, writes = 0
    f.tx.masterSwitchEdit = { findUnique: async () => { f.assertLocked(); assert(f.events.includes('suggestion-lock')); return { status: state === 'merged-pending' ? 'PENDING' : state === 'already-approved' ? 'APPROVED' : 'REJECTED', masterSwitchId: 'old' } }, update: async () => { writes++; return {} } }
    f.tx.masterSwitchLifecycle = { findUnique: async () => ({ status: 'MERGED', mergedIntoId: 'canonical' }) }
    f.tx.masterSwitch = { update: async () => { writes++; return {} } }
    const route = await load(`src/app/api/admin/master-switch-edits/[id]/${action}/route.ts`, f.db, { '@/lib/email': { sendEditSuggestionApprovalEmail: async () => { mail++ }, sendEditSuggestionRejectionEmail: async () => { mail++ } } })
    const response = await route.POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ reason: 'reviewed' }) }), context)
    assert.equal(response.status, state === 'merged-pending' ? 409 : 400); assert.equal(writes, 0); assert.equal(mail, 0)
  })
  test(`${action}: moderation, partner resolution and notification commit before email`, async () => {
    const f = fixture(); let mail = 0
    f.tx.masterSwitchEdit = { findUnique: async () => { f.assertLocked(); return { id: 'edit', status: 'PENDING', masterSwitchId: 'canonical', editedById: 'editor', newData: { name: 'Updated' }, editedBy: { email: 'test.invalid' }, masterSwitch: { id: 'canonical', name: 'Canonical' } } }, update: async () => { f.events.push('edit'); return {} } }
    f.tx.masterSwitchLifecycle = { findUnique: async () => null }
    f.tx.masterSwitch = { update: async () => { f.events.push('master'); return { version: 3 } } }
    f.tx.dismissedNotification = { deleteMany: async () => ({ count: 0 }) }
    f.tx.partnerCorrection = { findUnique: async () => { f.events.push('partner'); return null } }
    f.tx.notification = { create: async () => { f.events.push('notification'); return {} } }
    const notify = async () => { assert(f.committed()); assert(f.events.includes('partner')); assert(f.events.includes('notification')); mail++ }
    const route = await load(`src/app/api/admin/master-switch-edits/[id]/${action}/route.ts`, f.db, { '@/lib/email': { sendEditSuggestionApprovalEmail: notify, sendEditSuggestionRejectionEmail: notify } })
    const response = await route.POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ reason: 'reviewed' }) }), context)
    assert.equal(response.status, 200); assert.equal(mail, 1)
  })
}
for (const method of ['POST', 'DELETE']) test(`admin image ${method}: merge committed before guarded read cannot change relocated media`, async () => {
  const f = fixture(); const removed: string[] = []; let writes = 0
  f.tx.masterSwitchLifecycle = { findUnique: async () => { f.assertLocked(); return { status: 'MERGED', mergedIntoId: 'canonical' } } }
  f.tx.switchImage = { create: async () => { writes++; return {} }, delete: async () => { writes++; return {} } }
  const route = await load('src/app/api/admin/master-switches/[id]/images/route.ts', f.db, {
    '@/lib/local-storage': { uploadFile: async () => { assert(!f.committed()); return { url: '/uploads/new-upload.jpg', pathname: 'new-upload.jpg' } }, deleteFile: async (path: string) => { removed.push(path) } },
    '@/lib/image-utils': { validateAndProcessImage: async () => ({ valid: true, metadata: { width: 1, height: 1 } }), convertHeicToJpeg: async (value: any) => value },
  })
  const form = new FormData(); form.append('file', new File(['sample'], 'test.jpg', { type: 'image/jpeg' }))
  const response = await route[method](new Request('http://localhost?imageId=relocated', { method, ...(method === 'POST' ? { body: form } : {}) }), context)
  assert.equal(response.status, 409); assert.equal(writes, 0); assert.deepEqual(removed, method === 'POST' ? ['new-upload.jpg'] : [])
})
test('admin image deletion verifies membership under lock and removes storage only after commit', async () => {
  const f = fixture(); let storage = 0
  f.tx.masterSwitchLifecycle = { findUnique: async () => null }
  f.tx.switchImage = { findFirst: async ({ where }: any) => { f.assertLocked(); assert.equal(where.masterSwitchId, 'old'); return { url: '/uploads/owned.jpg', masterSwitch: { imageUrl: '/uploads/owned.jpg' } } }, delete: async () => { f.events.push('delete'); return {} }, findMany: async () => [] }
  f.tx.masterSwitch = { update: async () => { f.events.push('primary'); return {} } }
  const route = await load('src/app/api/admin/master-switches/[id]/images/route.ts', f.db, { '@/lib/local-storage': { uploadFile: async () => {}, deleteFile: async () => { assert(f.committed()); assert(f.events.includes('primary')); storage++ } }, '@/lib/image-utils': {} })
  const response = await route.DELETE(new Request('http://localhost?imageId=image', { method: 'DELETE' }), context)
  assert.equal(response.status, 200); assert.equal(storage, 1)
})
for (const bulk of [false, true]) test(`${bulk ? 'bulk' : 'single'} sync reads canonical collection data after lifecycle lock, never stale source fields`, async () => {
  const f = fixture(); const updates: any[] = []
  const row = { id: 'owned', masterSwitchId: 'canonical', masterSwitchVersion: 1, masterSwitch: { name: 'Canonical', version: 3, imageUrl: null } }
  f.tx.switch = { findFirst: async () => { f.assertLocked(); return row }, findMany: async () => { f.assertLocked(); return [row] }, update: async ({ data }: any) => { updates.push(data); return {} } }
  const route = await load(bulk ? 'src/app/api/switches/sync-all-master/route.ts' : 'src/app/api/switches/[id]/sync-master/route.ts', f.db)
  const response = await route.POST(new Request('http://localhost', { method: 'POST' }), context)
  assert.equal(response.status, 200); assert.equal(updates.length, 1); assert.equal(updates[0].name, 'Canonical'); assert.equal(updates[0].masterSwitchVersion, 3)
})
test('collection PUT derives modified fields from fresh canonical master inside the same transaction', async () => {
  const f = fixture(); let update: any
  f.tx.switch = { findFirst: async () => { f.assertLocked(); return { id: 'owned', masterSwitchId: 'canonical', name: 'Canonical' } }, update: async ({ data }: any) => { update = data; return { id: 'owned' } } }
  f.tx.masterSwitch = { findUnique: async ({ where }: any) => { f.assertLocked(); assert.equal(where.id, 'canonical'); return { name: 'Canonical' } } }
  const route = await load('src/app/api/switches/[id]/route.ts', f.db)
  const response = await route.PUT(new Request('http://localhost', { method: 'PUT', body: JSON.stringify({ name: 'Canonical' }) }), context)
  assert.equal(response.status, 200); assert.deepEqual(update.modifiedFields, []); assert.equal(update.isModified, false)
})
for (const action of ['approve', 'reject']) test(`${action}: failed transaction commit sends no email`, async () => {
  const f = fixture(); let mail = 0
  f.tx.masterSwitchEdit = { findUnique: async () => ({ status: 'PENDING', masterSwitchId: 'canonical', editedById: 'editor', newData: {}, editedBy: { email: 'test.invalid' }, masterSwitch: { id: 'canonical', name: 'Canonical' } }), update: async () => ({}) }
  f.tx.masterSwitchLifecycle = { findUnique: async () => null }
  f.tx.masterSwitch = { update: async () => ({ version: 3 }) }
  f.tx.dismissedNotification = { deleteMany: async () => ({ count: 0 }) }
  f.tx.partnerCorrection = { findUnique: async () => null }
  f.tx.notification = { create: async () => ({}) }
  f.db.$transaction = async (callback: any) => { await callback(f.tx); throw new Error('simulated commit failure') }
  const notify = async () => { mail++ }
  const route = await load(`src/app/api/admin/master-switch-edits/[id]/${action}/route.ts`, f.db, { '@/lib/email': { sendEditSuggestionApprovalEmail: notify, sendEditSuggestionRejectionEmail: notify } })
  const response = await route.POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ reason: 'reviewed' }) }), context)
  assert.equal(response.status, 500); assert.equal(mail, 0)
})
for (const operation of ['single', 'bulk', 'put']) test(`${operation}: request queued behind merge reads only post-merge collection snapshot`, async () => {
  const f = fixture(); let release!: () => void, started!: () => void, reads = 0, observed: any
  const gate = new Promise<void>(resolve => { release = resolve })
  const waiting = new Promise<void>(resolve => { started = resolve })
  const oldLock = f.tx.$executeRawUnsafe
  f.tx.$executeRawUnsafe = async (sql: string) => { started(); await gate; await oldLock(sql) }
  const row: any = { id: 'owned', masterSwitchId: 'source', name: 'Personal', masterSwitchVersion: 1, masterSwitch: { name: 'Source', version: 2, imageUrl: null } }
  const read = async () => { reads++; f.assertLocked(); return { ...row } }
  f.tx.switch = { findFirst: read, findMany: async () => [await read()], update: async ({ data }: any) => { observed = data; return { id: 'owned' } } }
  f.tx.masterSwitch = { findUnique: async ({ where }: any) => { assert.equal(where.id, 'canonical'); return row.masterSwitch } }
  const path = operation === 'single' ? 'src/app/api/switches/[id]/sync-master/route.ts' : operation === 'bulk' ? 'src/app/api/switches/sync-all-master/route.ts' : 'src/app/api/switches/[id]/route.ts'
  const route = await load(path, f.db)
  const run = operation === 'put'
    ? route.PUT(new Request('http://localhost', { method: 'PUT', body: JSON.stringify({ name: 'Canonical' }) }), context)
    : route.POST(new Request('http://localhost', { method: 'POST' }), context)
  await waiting; assert.equal(reads, 0)
  row.masterSwitchId = 'canonical'; row.masterSwitch = { name: 'Canonical', version: 3, imageUrl: null }
  release()
  assert.equal((await run).status, 200); assert.equal(reads, 1)
  if (operation === 'put') { assert.deepEqual(observed.modifiedFields, []); assert.equal(observed.isModified, false) }
  else { assert.equal(observed.name, 'Canonical'); assert.equal(observed.masterSwitchVersion, 3) }
})
