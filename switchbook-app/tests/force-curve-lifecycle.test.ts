import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pruneRetiredForceCurveStage } from '../src/lib/force-curves'
test('force-curve staged output publication locks lifecycle before scoped active-master revalidation',async()=>{
  const events:string[]=[];let query='',parameters:unknown[]=[]
  const tx:any={
    $executeRawUnsafe:async(sql:string)=>{assert.match(sql,/pg_advisory_xact_lock_shared.*switchbook_partner_lifecycle/);events.push('lock')},
    $executeRaw:async(parts:TemplateStringsArray,...values:unknown[])=>{assert.deepEqual(events,['lock']);query=parts.join('?');parameters=values;events.push('prune');return 1},
  }
  await pruneRetiredForceCurveStage(tx,'specific-run')
  assert.deepEqual(events,['lock','prune']);assert.deepEqual(parameters,['specific-run'])
  assert.match(query,/DELETE FROM "ForceCurveSyncStage"/)
  assert.match(query,/s\."runId" = \?/)
  assert.match(query,/s\."masterSwitchId" IS NOT NULL/)
  assert.match(query,/m\."id" = s\."masterSwitchId"/)
  assert.match(query,/m\."status" = 'APPROVED'/)
  assert.match(query,/l\."status" IS NULL OR l\."status" = 'ACTIVE'/)
  const source=readFileSync('src/lib/force-curves.ts','utf8')
  assert.match(source,/masterSwitch\.findMany\(\{ where: \{ \.\.\.activeCatalogWhere, status: 'APPROVED'/)
  const publish=source.slice(source.indexOf('run = await prisma.$transaction(async tx => {'))
  assert(publish.indexOf('await pruneRetiredForceCurveStage(tx, run.id)')<publish.indexOf('INSERT INTO "ForceCurveMapping"'))
  assert.match(publish,/pruneRetiredForceCurveStage[\s\S]*INSERT INTO "ForceCurveReviewCase"/)
})

test('manual source attachment cannot republish mappings for a retired master',async()=>{
  const { linkSourceReviewGroup } = await import('../src/lib/admin-force-curves')
  const events:string[]=[]
  const tx:any={
    $executeRawUnsafe:async()=>{events.push('lock')},
    masterSwitchLifecycle:{findUnique:async()=>{events.push('guard');return {status:'MERGED',mergedIntoId:'canonical'}}},
    $queryRaw:async()=>{throw new Error('row reads/writes must not run after retired guard')},
  }
  await assert.rejects(linkSourceReviewGroup({reviewIds:['r'],masterSwitchId:'retired',catalogEntryId:'c',actorId:'admin'},{$transaction:async(fn:any)=>fn(tx)} as any),/APPROVED_MASTER_REQUIRED/)
  assert.deepEqual(events,['lock','guard'])
})
