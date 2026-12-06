import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createRequire } from 'node:module'
const nativeRequire = createRequire(import.meta.url)
async function load(path: string, db: any, session: any = null) {
  const bundle = await build({ entryPoints: [path], bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', plugins: [{ name: 'dependencies', setup(builder) {
    builder.onResolve({filter:/^@\/lib\/(auth|prisma)$/},args=>({path:args.path,external:true}))
  }}] })
  const deps: any = { '@/lib/prisma':{prisma:db}, '@/lib/auth':{auth:async()=>session} }
  const mod = { exports: {} as any }
  new Function('require','module','exports',bundle.outputFiles[0].text)((name:string)=>deps[name]||nativeRequire(name),mod,mod.exports)
  return mod.exports
}
for(const share of [false,true]) test(`${share?'share':'detail'} GET resolves old identifier to active canonical record, never increments tombstone`,async()=>{
  const queried:string[]=[],viewed:string[]=[]
  const db:any={masterSwitch:{
    findUnique:async({where}:any)=>where.shareableId?{id:'old'}:where.id==='old'?{id:'old',status:'APPROVED',shareableId:'old-share',lifecycle:{status:'MERGED',mergedIntoId:'new'}}:{id:'new',status:'APPROVED',shareableId:'new-share',lifecycle:null},
    findFirst:async({where}:any)=>{queried.push(where.id);return{id:where.id,name:'Canonical',_count:{userSwitches:4}}},
    update:async({where}:any)=>{viewed.push(where.id);return{}},
  }}
  db.$executeRawUnsafe=async()=>0
  db.$transaction=async(fn:any)=>fn(db)
  const route=await load(share?'src/app/api/share/switch/[shareableId]/route.ts':'src/app/api/master-switches/[id]/route.ts',db)
  const response=await route.GET(new Request('http://localhost'),{params:Promise.resolve(share?{shareableId:'old-share'}:{id:'old'})})
  assert.equal(response.status,200);assert.equal((await response.json()).id,'new');assert.deepEqual(queried,['new']);assert(!viewed.includes('old'))
})

for (const status of ['MERGED','REMOVED']) test(`admin cannot cascade-delete ${status} tombstone even with zero collection/history references`,async()=>{
  let writes=0,reads=0,lock=false
  const tx:any={
    $executeRawUnsafe:async(sql:string)=>{assert.match(sql,/pg_advisory_xact_lock_shared/);lock=true},
    masterSwitchLifecycle:{findUnique:async()=>{assert(lock);return {status,mergedIntoId:'canonical'}}},
    masterSwitch:{findUnique:async()=>{reads++;return {id:'old',_count:{userSwitches:0,edits:0}}},delete:async()=>{writes++;return {}}},
    masterSwitchEdit:{count:async()=>0,deleteMany:async()=>{writes++;return {count:0}}},
    switchImage:{deleteMany:async()=>{writes++;return {count:0}}},
  }
  const db:any={$transaction:async(fn:any)=>fn(tx)}
  const route=await load('src/app/api/admin/master-switches/[id]/route.ts',db,{user:{id:'admin',role:'ADMIN'}})
  const result=await route.DELETE(new Request('http://localhost',{method:'DELETE'}),{params:Promise.resolve({id:'old'})})
  assert.equal(result.status,409);assert.equal(writes,0);assert.equal(reads,0)
})
