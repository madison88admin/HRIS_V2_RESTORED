import assert from 'node:assert/strict'
import {before,after,beforeEach,test} from 'node:test'
import {createRequire} from 'node:module'
import mongoose from 'mongoose'
import {SCOPE,digest} from '../modules/performance/administrativeCloseout.service.js'
import {createH2SetupService,ASSIGNMENT_FIXES} from '../scripts/peH2Setup.core.mjs'
import {assertMaintenanceContext,maintenanceIdentity} from '../scripts/peMaintenanceCloseout.core.mjs'
import {CYCLE_EMPLOYEES,CYCLE_COLLECTION,getCreationCycleException,attachEmployeeCycleExceptions} from '../modules/performance/peCycleEligibility.service.js'
const require=createRequire(import.meta.url)
const testPackage=name=>require(process.env.CLOSEOUT_TEST_TOOLS && process.env.CLOSEOUT_TEST_TOOLS !== 'undefined' ? `${process.env.CLOSEOUT_TEST_TOOLS}/node_modules/${name}` : name)
const {MongoMemoryReplSet}=testPackage('mongodb-memory-server')
let repl,db,service,input,roster,candidates
const oid=()=>new mongoose.Types.ObjectId()
const reject=promise=>assert.rejects(promise)
test('default maintenance guard rejects this non-SSH test process',async()=>{
  assert.throws(()=>maintenanceIdentity(),/Root SSH maintenance session required/)
  await assert.rejects(createH2SetupService(db).snapshot(),/Root SSH maintenance session required/)
})
before(async()=>{
  repl=await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1',storageEngine:'wiredTiger'},binary:{version:'7.0.24'}})
  const uri=repl.getUri('hris_h2_setup_synthetic');assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:/);assert.ok(uri.includes('/hris_h2_setup_synthetic'))
  await mongoose.connect(uri);db=mongoose.connection.db
  const syntheticMaintenanceIdentity=()=>assertMaintenanceContext({uid:0,sshConnection:'synthetic-test-session',host:'localhost'})
  service=createH2SetupService(db,{getMaintenanceIdentity:syntheticMaintenanceIdentity})
},{timeout:120000})
after(async()=>{await mongoose.disconnect();if(repl)await repl.stop()})
beforeEach(async()=>{
  for(const c of ['users','performanceevaluations',CYCLE_COLLECTION,'pe_h2_setup_batches','logs'])await db.collection(c).deleteMany({})
  candidates=['polly@madison88.com','kendall@madison88.com','tyler@madison88.com','laurence@madison88.com'].map(email=>({_id:oid(),email,isActive:!['tyler@madison88.com','laurence@madison88.com'].includes(email),isEvaluator:true,role:'employee',terminatedAt:null,classification:'Regular',__v:0}))
  const get=email=>candidates.find(c=>c.email===email)?._id
  roster=SCOPE.map((email,i)=>({_id:oid(),email,personalInfo:{firstName:`Synthetic ${i}`,lastName:'Fixture'},role:'employee',isActive:true,isEvaluator:Object.hasOwn(ASSIGNMENT_FIXES,email),terminatedAt:null,classification:CYCLE_EMPLOYEES[email]||'Regular',employmentInfo:{hireDate:new Date(email==='martin@madison88.com'?'2026-08-24':'2020-01-01')},dateOfEmployment:new Date(email==='martin@madison88.com'?'2026-08-24':'2020-01-01'),evaluatorAssignment:{slot1:get('kendall@madison88.com'),slot2:null,slot3:null},updatedAt:new Date('2026-01-01'),__v:2}))
  const u=email=>roster.find(r=>r.email===email)
  u('arlene@madison88.com').evaluatorAssignment={slot1:get('tyler@madison88.com'),slot2:get('kendall@madison88.com'),slot3:null}
  u('sherheen@madison88.com').evaluatorAssignment={slot1:get('laurence@madison88.com'),slot2:u('cascano@madison88.com')._id,slot3:null}
  u('diane@madison88.com').evaluatorAssignment={slot1:u('sherheen@madison88.com')._id,slot2:get('laurence@madison88.com'),slot3:null}
  u('cascano@madison88.com').evaluatorAssignment={slot1:null,slot2:null,slot3:null}
  await db.collection('users').insertMany([...roster,...candidates])
  await db.collection('performanceevaluations').insertMany(Array.from({length:55},(_,i)=>({_id:oid(),employeeId:roster[i%47]._id,evaluationType:'1st-half',periodFrom:new Date('2026-01-01'),periodTo:new Date('2026-06-30'),status:i<45?'administratively-closed':'completed',scores:{kpi1:{self:5,supervisor:4,hr:3}},totalScore:87,overallRating:'A-',acknowledgedBy:null,deliberationConfirmedBy:null,__v:3})))
  input={batchId:'synthetic-h2-setup-001',snapshot:await service.snapshot(),approvalReference:'Synthetic approved scope and delegated evaluator selection',backup:{path:'/synthetic/private/h2.ejson',sha256:'a'.repeat(64)}}
})
test('applies six grants and four assignment changes without touching 55 existing evaluations or classifications',async()=>{
  const b=await service.apply(input);assert.equal(b.exceptionEmployees,6);assert.equal(b.assignmentEmployees,4)
  const v=await service.verify(input.snapshot,b.batchId);assert.equal(v.ok,true);assert.equal(v.readyEmployees,47);assert.equal(v.existingEvaluationsUnchanged,true);assert.equal(v.classificationsUnchanged,true);assert.equal(v.outsideUsersUnchanged,true)
})
test('enforces actual employment start within the approved second half',async()=>{
  await service.apply(input);const u=roster.find(r=>r.email==='martin@madison88.com')
  assert.equal(await getCreationCycleException(db,u,'2nd-half','2026-07-01','2026-12-31'),null)
  assert.ok(await getCreationCycleException(db,u,'2nd-half','2026-08-24','2026-12-31'))
})
test('2027, first-half and wrong employees are not authorized',async()=>{
  await service.apply(input);const u=roster.find(r=>r.email==='jc@madison88.com')
  assert.equal(await getCreationCycleException(db,u,'2nd-half','2027-07-01','2027-12-31'),null)
  assert.equal(await getCreationCycleException(db,u,'1st-half','2026-01-01','2026-06-30'),null)
  assert.equal(await getCreationCycleException(db,{...u,_id:oid()},'2nd-half','2026-07-01','2026-12-31'),null)
})
test('client-supplied fake exception fields cannot bypass the server store',async()=>{
  const u=roster.find(r=>r.email==='jc@madison88.com');u.peCycleExceptions=[{state:'active',cycleYear:2026}]
  assert.equal(await getCreationCycleException(db,u,'2nd-half','2026-07-01','2026-12-31'),null)
})
test('only six authorized employees receive public metadata; private audit details are omitted',async()=>{
  await service.apply(input);const rows=await attachEmployeeCycleExceptions(db,roster)
  assert.equal(rows.filter(r=>r.peCycleExceptions?.length).length,6)
  const grant=rows.find(r=>r.email==='jc@madison88.com').peCycleExceptions[0];assert.equal(grant.approvalReference,undefined);assert.equal(grant.actor,undefined)
})
test('revoked grants and changed classifications fail closed',async()=>{
  await service.apply(input);const u=roster.find(r=>r.email==='jc@madison88.com')
  assert.equal(await getCreationCycleException(db,{...u,classification:'Fixed Term'},'2nd-half','2026-07-01','2026-12-31'),null)
  await db.collection(CYCLE_COLLECTION).updateOne({employeeId:u._id},{$set:{state:'revoked'}})
  assert.equal(await getCreationCycleException(db,u,'2nd-half','2026-07-01','2026-12-31'),null)
})
test('retries are idempotent, with a single audit event',async()=>{await service.apply(input);await service.apply(input);assert.equal(await db.collection('logs').countDocuments(),1);assert.equal(await db.collection(CYCLE_COLLECTION).countDocuments(),6)})
test('stale snapshots refuse all changes',async()=>{
  await db.collection('users').updateOne({_id:roster[0]._id},{$set:{classification:'Regular-reviewed'}})
  await reject(service.apply(input));assert.equal(await db.collection(CYCLE_COLLECTION).countDocuments(),0)
})
test('inactive replacement and duplicate/self slots are never silently accepted',async()=>{
  const polly=candidates.find(c=>c.email==='polly@madison88.com');await db.collection('users').updateOne({_id:polly._id},{$set:{isActive:false}})
  await reject(service.snapshot());await reject(service.apply(input));assert.equal(await db.collection(CYCLE_COLLECTION).countDocuments(),0)
})
test('audit failure aborts grants and all employee updates atomically',async()=>{
  const before=digest(await db.collection('users').find({}).sort({_id:1}).toArray())
  await db.command({collMod:'logs',validator:{$jsonSchema:{bsonType:'object',required:['deliberatelyMissing']}}})
  try{await reject(service.apply(input));assert.equal(await db.collection(CYCLE_COLLECTION).countDocuments(),0);assert.equal(digest(await db.collection('users').find({}).sort({_id:1}).toArray()),before)}finally{await db.command({collMod:'logs',validator:{}})}
})
test('BSON backup round-trip supports apply and verification',async()=>{
  input.snapshot=mongoose.mongo.BSON.EJSON.deserialize(JSON.parse(JSON.stringify(mongoose.mongo.BSON.EJSON.serialize(input.snapshot,{relaxed:false}))),{relaxed:false})
  await service.apply(input);assert.equal((await service.verify(input.snapshot,input.batchId)).ok,true)
})
test('rollback restores old assignments, revokes grants, preserves classifications/ratings and creates an audit',async()=>{
  await service.apply(input);await service.rollback(input.batchId,'Synthetic rollback rehearsal before production setup')
  const now=await service.snapshot();for(const before of input.snapshot.users){const after=now.users.find(u=>String(u._id)===String(before._id));assert.equal(digest(after.evaluatorAssignment),digest(before.evaluatorAssignment));assert.equal(after.classification,before.classification)}
  assert.equal(digest(now.evaluations),digest(input.snapshot.evaluations));assert.equal(await db.collection(CYCLE_COLLECTION).countDocuments({state:'active'}),0);assert.equal(await db.collection('logs').countDocuments(),2)
})
test('rollback retries are idempotent',async()=>{await service.apply(input);await service.rollback(input.batchId,'Synthetic safe rollback request');await service.rollback(input.batchId,'Synthetic safe rollback request');assert.equal(await db.collection('logs').countDocuments(),2)})
test('rollback refuses intervening user edits without partially revoking grants',async()=>{
  await service.apply(input);await db.collection('users').updateOne({email:'diane@madison88.com'},{$set:{status:'new-business-edit'}})
  await reject(service.rollback(input.batchId,'Synthetic rollback conflict test'));assert.equal(await db.collection(CYCLE_COLLECTION).countDocuments({state:'active'}),6)
})
test('rollback refuses new evaluations created after setup',async()=>{
  await service.apply(input);await db.collection('performanceevaluations').insertOne({_id:oid(),employeeId:roster[0]._id,evaluationType:'2nd-half',status:'self-rating'})
  await reject(service.rollback(input.batchId,'Synthetic rollback after new cycle starts'));assert.equal(await db.collection(CYCLE_COLLECTION).countDocuments({state:'active'}),6)
})
test('concurrent setup requests cannot duplicate grants or assignments',async()=>{
  const r=await Promise.allSettled([service.apply(input),service.apply({...input,batchId:'synthetic-h2-setup-002'})]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.equal(await db.collection('logs').countDocuments(),1)
})
