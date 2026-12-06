#!/usr/bin/env node
'use strict'
// Single approved repair, not a generic merger. Default is a database dry run.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const assert = require('node:assert/strict')
const SOURCE = 'cmsupyn8v058cnu27hp7w4sma'
const TARGET = 'cmf42ahxw01ibnp2o2vtzqhz8'
const EDIT = 'cmvnsqx89000bp91h7b2k8g1g'
const REPAIR = 'kailh-infinite-merge-20261205'
const REASON = 'Verified duplicate: Kailh Infinite is Kailh x Chosfox Box Speed Ultimate (无极轴). Preserve collections, media and history; resolve the submitted merge request without applying its stale snapshot.'
const TRACKED = ['name','chineseName','type','technology','manufacturer','actuationForce','bottomOutForce','preTravel','bottomOut','springWeight','springLength','notes','topHousing','bottomHousing','stem','topHousingColor','bottomHousingColor','stemColor','stemShape','markings','magnetOrientation','magnetPosition','magnetPolarity','initialForce','initialMagneticFlux','bottomOutMagneticFlux','pcbThickness','compatibility','tactileForce','progressiveSpring','doubleStage','clickType','tactilePosition','frankenTop','frankenBottom','frankenStem']
const RELATED = ['masterSwitchEdit','masterSwitchView','forceCurveReviewCase','forceCurveMapping','forceCurveFeedback','wishlist','partnerCorrection','partnerSubmission']
const normalize = value => value === undefined || value === '' ? null : value
const json = value => JSON.parse(JSON.stringify(value))
const hash = state => crypto.createHash('sha256').update(JSON.stringify(state)).digest('hex')

/** Copy only fields still inherited from the old master. Personal/media fields never enter the patch. */
function collectionPatch(row, oldMaster, canonical) {
  const declared = new Set(Array.isArray(row.modifiedFields) ? row.modifiedFields : [])
  const patch = { masterSwitchId: TARGET, masterSwitchVersion: canonical.version }
  for (const field of TRACKED) {
    if (!declared.has(field) && normalize(row[field]) === normalize(oldMaster[field])) patch[field] = canonical[field]
  }
  // Preserve explicit override intent, including an override coincidentally equal to the new value.
  const result = { ...row, ...patch }
  patch.modifiedFields = [...new Set([...declared, ...TRACKED.filter(field => normalize(result[field]) !== normalize(canonical[field]))])]
  patch.isModified = patch.modifiedFields.length > 0
  return patch
}

async function capture(db) {
  const where = { masterSwitchId: { in: [SOURCE, TARGET] } }
  const state = {
    masters: await db.masterSwitch.findMany({ where: { id: { in: [SOURCE, TARGET] } }, orderBy: { id: 'asc' } }),
    switches: await db.switch.findMany({ where, orderBy: { id: 'asc' } }),
    lifecycle: await db.masterSwitchLifecycle.findMany({ where: { OR: [where, { mergedIntoId: { in: [SOURCE,TARGET] } }] }, orderBy: { masterSwitchId: 'asc' } }),
  }
  state.images = await db.switchImage.findMany({ where: { OR: [where, { switchId: { in: state.switches.map(row => row.id) } }] }, orderBy: { id: 'asc' } })
  for (const model of RELATED) state[model] = await db[model].findMany({ where, orderBy: { id: 'asc' } })
  state.audit = await db.partnerAuditEvent.findMany({ where: { requestId: REPAIR }, orderBy: { id: 'asc' } })
  return json(state)
}
function counts(state) {
  return Object.fromEntries(Object.entries(state).map(([key, rows]) => [key, rows.length]))
}
function validateInitial(state) {
  const source = state.masters.find(row => row.id === SOURCE)
  const target = state.masters.find(row => row.id === TARGET)
  assert(source && target, 'Both exact master IDs must exist')
  assert.equal(source.name, 'Kailh Infinite')
  assert.equal(target.name, 'Kailh x Chosfox Box Speed Ultimate')
  for (const row of [source,target]) { assert.equal(row.status,'APPROVED'); assert(row.approvedAt); assert.equal(row.version,1); assert.equal(row.chineseName,null) }
  for (const key of ['manufacturer','type','technology','actuationForce','bottomOutForce','preTravel','bottomOut','topHousing','bottomHousing','stem']) assert.deepEqual(source[key],target[key],`Core spec changed: ${key}`)
  assert.equal(state.lifecycle.length,0,'Unexpected lifecycle or incoming merge reference')
  assert.equal(state.audit.length,0,'Repair audit already exists without completed tombstone')
  assert.equal(state.switches.filter(row => row.masterSwitchId === SOURCE).length,1)
  assert.equal(state.switches.filter(row => row.masterSwitchId === TARGET).length,3)
  assert.equal(state.images.filter(row => row.masterSwitchId === SOURCE).length,1)
  const image = state.images.find(row => row.masterSwitchId === SOURCE)
  assert.equal(image.id,'cmsupygzi058anu27oow4djxi')
  assert.equal(image.switchId,'cmsupygx40588nu27tnjqtbw9','Dual collection image ownership must be preserved')
  assert.equal(state.masterSwitchEdit.length,1)
  assert.equal(state.masterSwitchEdit[0].id,EDIT)
  assert.equal(state.masterSwitchEdit[0].masterSwitchId,SOURCE)
  assert.equal(state.masterSwitchEdit[0].status,'PENDING')
  assert.equal(state.forceCurveReviewCase.length,2)
  assert(state.forceCurveReviewCase.every(row => row.status === 'RESOLVED' && row.resolution === 'NO_MATCH'))
  for (const model of ['forceCurveMapping','forceCurveFeedback','wishlist','partnerCorrection','partnerSubmission']) assert.equal(state[model].length,0,`Unexpected ${model}; repair needs review`)
  return { source,target }
}
function verifyApplied(state, before) {
  const source = state.masters.find(row => row.id === SOURCE)
  const target = state.masters.find(row => row.id === TARGET)
  assert(source && target, 'Never delete the source tombstone')
  assert.equal(source.status,'APPROVED')
  assert.equal(target.chineseName,'无极轴')
  assert.equal(target.version,2)
  const lifecycle = state.lifecycle.find(row => row.masterSwitchId === SOURCE)
  assert.equal(lifecycle?.status,'MERGED'); assert.equal(lifecycle?.mergedIntoId,TARGET)
  assert.equal(state.switches.length,4)
  assert(state.switches.every(row => row.masterSwitchId === TARGET))
  assert.equal(state.masterSwitchEdit.find(row => row.id === EDIT)?.status,'APPROVED')
  assert.equal(state.masterSwitchEdit.find(row => row.id === EDIT)?.masterSwitchId,TARGET)
  assert.equal(state.audit.length,1)
  for (const model of RELATED) assert(state[model].every(row => row.masterSwitchId !== SOURCE), `${model} still references source`)
  assert(state.images.every(row => row.masterSwitchId !== SOURCE))
  if (before) {
    for (const previous of before.switches) {
      const row = state.switches.find(item => item.id === previous.id)
      assert(row, 'Collection item lost')
      for (const key of Object.keys(previous).filter(key => !TRACKED.includes(key) && !['masterSwitchId','masterSwitchVersion','modifiedFields','isModified','updatedAt'].includes(key))) assert.deepEqual(row[key],previous[key],`Personal field changed: ${key}`)
      for (const key of previous.modifiedFields || []) assert.deepEqual(row[key],previous[key],`Override changed: ${key}`)
    }
    for (const previous of before.images) {
      const row = state.images.find(item => item.id === previous.id)
      assert(row,'Image lost')
      for (const key of Object.keys(previous).filter(key => key !== 'masterSwitchId')) assert.deepEqual(row[key],previous[key],`Image field changed: ${key}`)
    }
    for (const previous of before.masterSwitchEdit) {
      const row = state.masterSwitchEdit.find(item => item.id === previous.id)
      assert.deepEqual(row.previousData,previous.previousData); assert.deepEqual(row.newData,previous.newData)
    }
    assert.equal(state.masterSwitchView.length,before.masterSwitchView.length)
    assert.equal(state.forceCurveReviewCase.length,before.forceCurveReviewCase.length)
  }
}
function readBackup(filename) {
  const info = fs.lstatSync(filename)
  assert(info.isFile() && !info.isSymbolicLink(),'Backup must be a regular file')
  assert.equal(info.mode & 0o077,0,'Backup must not be group/world readable')
  const backup = JSON.parse(fs.readFileSync(filename,'utf8'))
  assert.equal(backup.repair,REPAIR); assert.equal(backup.sha256,hash(backup.state),'Backup checksum mismatch')
  return backup
}
function writeBackup(filename,state) {
  assert(path.isAbsolute(filename),'Backup path must be absolute')
  const fd = fs.openSync(filename,'wx',0o600)
  try { fs.writeFileSync(fd,JSON.stringify({repair:REPAIR,capturedAt:new Date().toISOString(),sha256:hash(state),state},null,2)); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
}
async function run(db,options={}) {
  const backup = options.apply ? readBackup(options.backup) : null
  return db.$transaction(async tx => {
    // Share the lifecycle endpoint's lock and prevent concurrent reference writes during capture/apply.
    await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(hashtext('switchbook_partner_lifecycle'))")
    await tx.$executeRawUnsafe('LOCK TABLE "MasterSwitch", "Switch", "SwitchImage", "MasterSwitchEdit", "MasterSwitchView", "MasterSwitchLifecycle", "ForceCurveReviewCase", "ForceCurveMapping", "ForceCurveFeedback", "Wishlist", "PartnerCorrection", "PartnerSubmission" IN SHARE ROW EXCLUSIVE MODE')
    const state = await capture(tx)
    if (state.lifecycle.some(row => row.masterSwitchId === SOURCE && row.status === 'MERGED')) {
      verifyApplied(state,backup?.state)
      return {status:'already-applied',counts:counts(state)}
    }
    const {source,target} = validateInitial(state)
    if (!options.apply) {
      if (options.backup) writeBackup(options.backup,state)
      return {status:'dry-run',counts:counts(state),sha256:hash(state),backupWritten:!!options.backup}
    }
    assert.equal(backup.sha256,hash(state),'Live state changed since backup; create a new dry-run backup and review')
    const actor = await tx.user.findUnique({where:{id:options.actor},select:{id:true,role:true}})
    assert.equal(actor?.role,'ADMIN','Explicit existing ADMIN actor required')
    const canonical = await tx.masterSwitch.update({where:{id:TARGET},data:{chineseName:'无极轴',version:{increment:1},lastModifiedAt:new Date(),viewCount:{increment:source.viewCount}}})
    for (const row of state.switches) {
      const old = row.masterSwitchId === SOURCE ? source : target
      await tx.switch.update({where:{id:row.id},data:collectionPatch(row,old,canonical)})
    }
    await tx.switchImage.updateMany({where:{masterSwitchId:SOURCE},data:{masterSwitchId:TARGET}})
    for (const model of RELATED) await tx[model].updateMany({where:{masterSwitchId:SOURCE},data:{masterSwitchId:TARGET}})
    await tx.masterSwitchEdit.update({where:{id:EDIT},data:{status:'APPROVED',approvedById:actor.id}})
    const lifecycle = await tx.masterSwitchLifecycle.create({data:{masterSwitchId:SOURCE,status:'MERGED',mergedIntoId:TARGET,catalogApprovedAt:new Date(source.approvedAt),removalReason:REASON}})
    // Same durable outbox contract as the existing admin lifecycle endpoint; no email/network send here.
    const apps = await tx.partnerApplication.findMany({where:{active:true,webhookUrl:{not:null}},select:{id:true}})
    await tx.partnerWebhookEvent.createMany({data:apps.map(app=>({applicationId:app.id,type:'catalog.merged',payload:{id:SOURCE,status:'MERGED',mergedIntoId:TARGET,updatedAt:lifecycle.updatedAt.toISOString()}}))})
    await tx.partnerAuditEvent.create({data:{actorUserId:actor.id,requestId:REPAIR,action:'catalog.lifecycle.transition',resourceType:'master_switch',resourceId:SOURCE,statusCode:200,metadata:{status:'MERGED',mergedIntoId:TARGET,reason:REASON,editId:EDIT,targetChineseName:'无极轴',snapshotSha256:backup.sha256,preservedCollectionIds:state.switches.map(row=>row.id),sources:['https://ysyswitch.saberkeebs.com/switch/2247','https://www.reddit.com/r/mechmarket/comments/s2o0y6/gb_box_speed_ultimate_switch/']}}})
    const after = await capture(tx)
    verifyApplied(after,state)
    return {status:'applied',counts:counts(after),outboxEvents:apps.length,target:TARGET}
  },{isolationLevel:'Serializable',maxWait:10000,timeout:30000})
}
module.exports = {SOURCE,TARGET,EDIT,REPAIR,TRACKED,collectionPatch,capture,validateInitial,verifyApplied,run,writeBackup,readBackup,hash}
if (require.main === module) {
  const args=process.argv.slice(2)
  const allowed=new Set(['--apply','--backup','--actor'])
  const options={apply:false}
  for(let i=0;i<args.length;i++) {
    assert(allowed.has(args[i]),`Unknown option: ${args[i]}`)
    if(args[i]==='--apply') options.apply=true
    else { const key=args[i].slice(2); assert(args[i+1]&&!args[i+1].startsWith('--'),`Missing ${key}`); options[key]=args[++i] }
  }
  if(options.apply) {assert(options.backup,'--apply requires a reviewed --backup'); assert(options.actor,'--apply requires --actor')}
  const {PrismaClient}=require('@prisma/client')
  const db=new PrismaClient()
  run(db,options).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.message);process.exitCode=1}).finally(()=>db.$disconnect())
}
