import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { activeCatalogWhere, followCanonicalMaster, catalogWriteConflict } from '../src/lib/catalog-lifecycle'
const repair = require('../scripts/repair-kailh-infinite-merge.cjs')
const { SOURCE, TARGET, EDIT, TRACKED } = repair

const record = (id: string, lifecycle: any = null, status = 'APPROVED') => ({ id, lifecycle, status, shareableId: `share-${id}` })
test('canonical resolution follows chains, keeps legacy active records, hides removed, broken and cyclic chains', async () => {
  const records: any = { a: record('a', { status: 'MERGED', mergedIntoId: 'b' }), b: record('b', { status: 'MERGED', mergedIntoId: 'c' }), c: record('c') }
  const lookup = async (id: string) => records[id] || null
  assert.equal((await followCanonicalMaster('a', lookup))?.id, 'c')
  assert.equal((await followCanonicalMaster('c', lookup))?.id, 'c')
  records.c.status = 'PENDING'; assert.equal(await followCanonicalMaster('a', lookup), null)
  assert.equal((await followCanonicalMaster('c', lookup))?.id, 'c')
  records.c = record('c', { status: 'REMOVED' }); assert.equal(await followCanonicalMaster('a', lookup), null)
  delete records.c; assert.equal(await followCanonicalMaster('a', lookup), null)
  records.b.lifecycle.mergedIntoId = 'a'; assert.equal(await followCanonicalMaster('a', lookup), null)
})
test('active filter is conjunctive so it cannot replace caller name/search OR, and writes report canonical subject', async () => {
  const query = { ...activeCatalogWhere, OR: [{ name: 'Kailh' }, { chineseName: '无极轴' }] }
  assert(query.AND)
  const db = { masterSwitchLifecycle: { findUnique: async () => ({ status: 'MERGED', mergedIntoId: TARGET }) } }
  assert.equal((await catalogWriteConflict(db, SOURCE))?.mergedIntoId, TARGET)
  assert.equal(await catalogWriteConflict({ masterSwitchLifecycle: { findUnique: async () => null } }, TARGET), null)
})
function fixture() {
  const scalar = Object.fromEntries(TRACKED.map((key: string) => [key, null]))
  const master = (id: string, name: string) => ({ ...scalar, id, name, manufacturer: 'Kailh', type: 'LINEAR', technology: 'MECHANICAL', actuationForce: 42, bottomOutForce: 55, preTravel: 1.2, bottomOut: 3.8, topHousing: 'PC', bottomHousing: 'POM', stem: 'POM', status: 'APPROVED', approvedAt: '2026-01-01T00:00:00.000Z', version: 1, viewCount: 3 })
  const source = master(SOURCE, 'Kailh Infinite'), target = master(TARGET, 'Kailh x Chosfox Box Speed Ultimate')
  const collection = (id: string, base: any, userId: string) => ({ ...Object.fromEntries(TRACKED.map((key: string) => [key, base[key]])), id, userId, masterSwitchId: base.id, masterSwitchVersion: 1, isModified: false, modifiedFields: [], personalNotes: `private-${id}`, personalTags: ['owned'], quantity: 3, dateObtained: '2026-01-01T00:00:00.000Z', primaryImageId: `image-${id}`, shareableId: `share-${id}` })
  const rows: any[] = [collection('cmsupygx40588nu27tnjqtbw9', source, 'same-owner'), collection('target-1', target, 'same-owner'), collection('target-2', target, 'another-owner'), collection('target-3', target, 'third-owner')]
  rows[2].compatibility = 'my-override'; rows[2].modifiedFields = ['compatibility'] as never[]; rows[2].isModified = true
  return { masterSwitch: [source,target], switch: rows, masterSwitchLifecycle: [], switchImage: [{id:'cmsupygzi058anu27oow4djxi',masterSwitchId:SOURCE,switchId:rows[0].id,url:'photo',order:0}], masterSwitchEdit:[{id:EDIT,masterSwitchId:SOURCE,status:'PENDING',previousData:{name:'Kailh Infinite'},newData:{notes:'this is a kailh box speed ultimate'}}], masterSwitchView:[{id:'view-a',masterSwitchId:SOURCE},{id:'view-b',masterSwitchId:TARGET}], forceCurveReviewCase:[{id:'review-a',masterSwitchId:SOURCE,status:'RESOLVED',resolution:'NO_MATCH'},{id:'review-b',masterSwitchId:TARGET,status:'RESOLVED',resolution:'NO_MATCH'}], forceCurveMapping:[], forceCurveFeedback:[],wishlist:[],partnerCorrection:[],partnerSubmission:[],partnerAuditEvent:[],partnerApplication:[{id:'partner',active:true,webhookUrl:'https://example.invalid/hook'}],partnerWebhookEvent:[],user:[{id:'admin',role:'ADMIN'}] }
}
function fakeDb(seed = fixture()) {
  let tables: any = structuredClone(seed), serial = 0, writes = 0
  const matches = (row: any, where: any): boolean => !where || Object.entries(where).every(([key,val]: any) => key === 'OR' ? val.some((clause: any) => matches(row,clause)) : val && typeof val === 'object' ? 'in' in val ? val.in.includes(row[key]) : 'not' in val ? row[key] !== val.not : matches(row[key], val) : row[key] === val)
  const apply = (row: any, data: any) => { writes++; for (const [key,val] of Object.entries(data) as any) row[key] = val && typeof val === 'object' && 'increment' in val ? row[key] + val.increment : val; return row }
  const db: any = { $executeRawUnsafe: async () => 0, $transaction: async (fn: any, options: any) => {assert.equal(options.isolationLevel,'Serializable'); const before=structuredClone(tables); try {return await fn(db)} catch(e) {tables=before;throw e} } }
  for (const model of Object.keys(seed)) db[model] = {
    findMany: async ({where,orderBy}: any = {}) => structuredClone(tables[model].filter((row:any)=>matches(row,where)).sort((a:any,b:any)=> orderBy ? String(a[Object.keys(orderBy)[0]]).localeCompare(String(b[Object.keys(orderBy)[0]])) : 0)),
    findUnique: async ({where}: any) => structuredClone(tables[model].find((row:any)=>matches(row,where)) || null),
    update: async ({where,data}:any) => structuredClone(apply(tables[model].find((row:any)=>matches(row,where)),data)),
    updateMany: async ({where,data}:any) => {const rows=tables[model].filter((row:any)=>matches(row,where)); rows.forEach((row:any)=>apply(row,data));return {count:rows.length}},
    create: async ({data}:any) => {writes++;const row={id:`created-${++serial}`,updatedAt:new Date(),...data}; tables[model].push(row);return structuredClone(row)},
    createMany: async ({data}:any) => {writes+=data.length;tables[model].push(...data.map((row:any)=>({id:`created-${++serial}`,...row})));return {count:data.length}},
  }
  return {db,tables:()=>tables,writes:()=>writes}
}
test('full runner dry-run, reviewed backup, apply, preservation and replay are deterministic', async () => {
  const dir=mkdtempSync(join(tmpdir(),'kailh-merge-test-')), backup=join(dir,'snapshot.json')
  try {
    const f=fakeDb(), before=structuredClone(f.tables())
    assert.equal((await repair.run(f.db,{backup})).status,'dry-run'); assert.equal(f.writes(),0)
    assert.equal(statSync(backup).mode & 0o077,0)
    assert.equal((await repair.run(f.db,{apply:true,backup,actor:'admin'})).status,'applied')
    const after=f.tables()
    assert.equal(after.switch.length,4); assert(after.switch.every((row:any)=>row.masterSwitchId===TARGET))
    assert.equal(after.switch.filter((row:any)=>row.userId==='same-owner').length,2)
    assert.equal(after.switch[2].compatibility,'my-override')
    assert.deepEqual(after.switchImage[0],{...before.switchImage[0],masterSwitchId:TARGET})
    assert.equal(after.masterSwitchEdit[0].status,'APPROVED'); assert.deepEqual(after.masterSwitchEdit[0].newData,before.masterSwitchEdit[0].newData)
    assert.equal(after.partnerWebhookEvent.length,1); assert.equal(after.partnerWebhookEvent[0].type,'catalog.merged')
    assert.equal(after.partnerAuditEvent.length,1)
    const writes=f.writes();assert.equal((await repair.run(f.db,{apply:true,backup,actor:'admin'})).status,'already-applied');assert.equal(f.writes(),writes)
  } finally {rmSync(dir,{recursive:true,force:true})}
})
test('changed state and wrong actor fail closed before writes', async () => {
  const dir=mkdtempSync(join(tmpdir(),'kailh-merge-test-')), backup=join(dir,'snapshot.json')
  try {
    const f=fakeDb(); await repair.run(f.db,{backup})
    f.tables().switch[0].personalNotes='changed since snapshot'
    await assert.rejects(repair.run(f.db,{apply:true,backup,actor:'admin'}),/Live state changed/);assert.equal(f.writes(),0)
    f.tables().switch[0].personalNotes='private-cmsupygx40588nu27tnjqtbw9'
    await assert.rejects(repair.run(f.db,{apply:true,backup,actor:'not-admin'}),/ADMIN/);assert.equal(f.writes(),0)
  } finally {rmSync(dir,{recursive:true,force:true})}
})
test('unexpected references stop bounded repair, and undeclared value differences are preserved as overrides', async () => {
  const f=fakeDb();f.tables().wishlist.push({id:'new',masterSwitchId:SOURCE})
  await assert.rejects(repair.run(f.db),/Unexpected wishlist/)
  const base=fixture();const source=base.masterSwitch[0],target={...base.masterSwitch[1],version:2,chineseName:'无极轴'}
  const item={...base.switch[0],name:'My special label',modifiedFields:[]}
  const patch=repair.collectionPatch(item,source,target)
  assert.equal(patch.name,undefined);assert(patch.modifiedFields.includes('name'));assert.equal(patch.chineseName,'无极轴')
  assert.equal(patch.personalNotes,undefined);assert.equal(patch.primaryImageId,undefined);assert.equal(patch.quantity,undefined)
})
test('a failure after scalar changes rolls back the entire repair without lifecycle/audit residue', async () => {
  const dir=mkdtempSync(join(tmpdir(),'kailh-merge-test-')), backup=join(dir,'snapshot.json')
  try {
    const f=fakeDb(); await repair.run(f.db,{backup}); const before=structuredClone(f.tables())
    f.db.switchImage.updateMany=async()=>{throw new Error('injected image move failure')}
    await assert.rejects(repair.run(f.db,{apply:true,backup,actor:'admin'}),/injected image move failure/)
    assert.deepEqual(f.tables(),before)
  } finally {rmSync(dir,{recursive:true,force:true})}
})
