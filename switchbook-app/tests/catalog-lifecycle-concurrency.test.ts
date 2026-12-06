import test from 'node:test'
import assert from 'node:assert/strict'
import { NextResponse } from 'next/server'
import { withActiveCatalogMutation } from '../src/lib/catalog-mutation'
const deferred = () => {let resolve!:()=>void;const promise=new Promise<void>(r=>resolve=r);return {promise,resolve}}
class Lock {
  readers=0;writer=false;queue:Array<{exclusive:boolean;resolve:()=>void}>=[]
  acquire(exclusive:boolean):Promise<void>{return new Promise(resolve=>{this.queue.push({exclusive,resolve});this.drain()})}
  drain(){while(this.queue.length&&!this.writer){const next=this.queue[0];if(next.exclusive&&this.readers)return;this.queue.shift();if(next.exclusive)this.writer=true;else this.readers++;next.resolve();if(next.exclusive)return}}
  release(exclusive:boolean){if(exclusive)this.writer=false;else this.readers--;this.drain()}
}
function fixture() {
  const lock=new Lock(),events:string[]=[];let retired=false,sourceRows=0,transactions=0
  const db:any={switch:{create:async()=>{throw new Error('GLOBAL CLIENT MUST NOT WRITE')}},$transaction:async(fn:any)=>{
    transactions++;let held=false,active=true
    const tx:any={
      $executeRawUnsafe:async(sql:string)=>{assert.match(sql,/pg_advisory_xact_lock_shared/);events.push('wait-shared');await lock.acquire(false);held=true;events.push('shared');},
      masterSwitchLifecycle:{findUnique:async()=>{assert(held);events.push('guard');return retired?{status:'MERGED',mergedIntoId:'target'}:null}},
      switch:{create:async()=>{assert(active,'transaction is closed');assert(held);assert(!retired);events.push('write');sourceRows++;return {id:'owned'}}},
    }
    try{return await fn(tx)}finally{active=false;if(held)lock.release(false);events.push('commit')}
  }}
  const merge=async()=>{events.push('wait-exclusive');await lock.acquire(true);events.push('merge');retired=true;sourceRows=0;lock.release(true)}
  return {db,lock,merge,events,rows:()=>sourceRows,transactions:()=>transactions,setRetired:()=>{retired=true}}
}
test('in-flight guarded write completes before exclusive merge; nested transactions never escape protected client',async()=>{
  const f=fixture(),entered=deferred(),release=deferred()
  const write=withActiveCatalogMutation(f.db,'source',async tx=>{entered.resolve();await release.promise;await tx.$transaction(async nested=>nested.switch.create({data:{} as any}));return NextResponse.json({ok:true})})
  await entered.promise
  const merge=f.merge();assert(!f.events.includes('merge'))
  release.resolve();assert.equal((await write).status,200);await merge
  assert(f.events.indexOf('shared')<f.events.indexOf('guard'));assert(f.events.indexOf('guard')<f.events.indexOf('write'));assert(f.events.indexOf('write')<f.events.indexOf('merge'))
  assert.equal(f.transactions(),1);assert.equal(f.rows(),0)
})
test('writer queued behind merge rechecks under shared lock and cannot attach retired source',async()=>{
  const f=fixture();await f.lock.acquire(true)
  let called=false
  const write=withActiveCatalogMutation(f.db,'source',async()=>{called=true;return NextResponse.json({ok:true})})
  assert.deepEqual(f.events,['wait-shared'])
  f.setRetired();f.lock.release(true)
  assert.equal((await write).status,409);assert.equal(called,false);assert.equal(f.rows(),0)
})
test('transaction abort prevents subsequent resumed callback from writing through escaped scoped client',async()=>{
  const started=deferred(),resume=deferred();let closed=false,writes=0,late:Promise<void>|undefined
  const db:any={$transaction:async(fn:any)=>{
    const tx:any={$executeRawUnsafe:async()=>{},masterSwitchLifecycle:{findUnique:async()=>null},switch:{create:async()=>{if(closed)throw new Error('transaction is closed');writes++;return{}}}}
    late=fn(tx).then(()=>{},(e:Error)=>{assert.match(e.message,/transaction is closed/)})
    await started.promise;closed=true;throw new Error('transaction timeout')
  }}
  await assert.rejects(withActiveCatalogMutation(db,'source',async tx=>{started.resolve();await resume.promise;await tx.switch.create({data:{} as any});return NextResponse.json({ok:true})}),/transaction timeout/)
  resume.resolve();await late;assert.equal(writes,0)
})
