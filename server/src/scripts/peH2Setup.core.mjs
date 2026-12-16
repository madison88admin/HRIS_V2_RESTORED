import { SCOPE, digest } from '../modules/performance/administrativeCloseout.service.js'
import { CYCLE_EMPLOYEES, CYCLE_COLLECTION, getCreationCycleException } from '../modules/performance/peCycleEligibility.service.js'
import { maintenanceIdentity } from './peMaintenanceCloseout.core.mjs'
import { cycleDateKey } from '../../../shared/peCycleException.mjs'

export const ASSIGNMENT_FIXES = Object.freeze({
  'arlene@madison88.com': ['kendall@madison88.com','polly@madison88.com'],
  'sherheen@madison88.com': ['cascano@madison88.com','polly@madison88.com'],
  'diane@madison88.com': ['sherheen@madison88.com','cascano@madison88.com'],
  'cascano@madison88.com': ['polly@madison88.com'],
})
const fail = message => Object.assign(new Error(message), { status:409 })
const userProjection = u => Object.fromEntries(['_id','email','classification','employmentInfo','dateOfEmployment','evaluatorAssignment','isActive','isEvaluator','role','terminatedAt','updatedAt','__v'].filter(k=>Object.hasOwn(u,k)).map(k=>[k,u[k]]))
const protectedUser = u => Object.fromEntries(Object.entries(u).filter(([k])=>!['evaluatorAssignment','updatedAt','__v'].includes(k)))
const brief = b => ({batchId:b._id,state:b.state,actor:b.actor,exceptionEmployees:b.grants.length,assignmentEmployees:b.userChanges.length,backup:b.backup,appliedAt:b.appliedAt})
export function createH2SetupService(db, { getMaintenanceIdentity = maintenanceIdentity } = {}) {
  const users=db.collection('users'), pes=db.collection('performanceevaluations'), grants=db.collection(CYCLE_COLLECTION), batches=db.collection('pe_h2_setup_batches'), logs=db.collection('logs')
  async function snapshot(session) {
    getMaintenanceIdentity()
    const all=await users.find({}, {session}).sort({_id:1}).toArray()
    const roster=all.filter(u=>SCOPE.includes(u.email))
    if(roster.length!==47||new Set(roster.map(u=>u.email)).size!==47)throw fail('Approved roster must resolve to exactly 47 users')
    const allPE=await pes.find({}, {session}).sort({_id:1}).toArray()
    const scopedIds=new Set(roster.map(u=>String(u._id)))
    const records=allPE.filter(p=>scopedIds.has(String(p.employeeId)))
    const existing=await grants.find({employeeId:{$in:roster.map(u=>u._id)}},{session}).sort({_id:1}).toArray()
    const candidateEmails=[...new Set(Object.values(ASSIGNMENT_FIXES).flat())]
    const candidates=all.filter(u=>candidateEmails.includes(u.email)).map(userProjection)
    if(candidates.length!==candidateEmails.length||candidates.some(u=>u.isActive!==true||u.isEvaluator!==true||u.terminatedAt||!u.email.endsWith('@madison88.com')))throw fail('Every proposed evaluator must be a real active evaluator-pool member')
    const output={users:roster.map(userProjection),evaluations:records,candidates,existingGrants:existing,
      protectedUserHashes:roster.map(u=>({id:String(u._id),hash:digest(protectedUser(u))})),
      outsideUserHashes:all.filter(u=>!scopedIds.has(String(u._id))).map(u=>({id:String(u._id),hash:digest(u)})),
      outsideEvaluationHashes:allPE.filter(p=>!scopedIds.has(String(p.employeeId))).map(p=>({id:String(p._id),hash:digest(p)}))}
    return {...output,fingerprint:digest(output)}
  }
  async function transaction(fn) {
    getMaintenanceIdentity();const session=db.client.startSession()
    try {let result;await session.withTransaction(async()=>{result=await fn(session)},{readConcern:{level:'snapshot'},writeConcern:{w:'majority'},readPreference:'primary'});return result}finally{await session.endSession()}
  }
  async function apply(input) {
    const actor=getMaintenanceIdentity()
    if(!/^[a-zA-Z0-9_-]{12,100}$/.test(input?.batchId||'')||!input.backup?.path||!/^[a-f0-9]{64}$/.test(input.backup.sha256||'')||!input.snapshot?.fingerprint||!input.approvalReference)throw fail('Verified snapshot, backup checksum and approval reference required')
    return transaction(async session=>{
      const prior=await batches.findOne({_id:input.batchId},{session})
      if(prior){if(prior.state!=='applied'||prior.backup.sha256!==input.backup.sha256||prior.previewHash!==input.snapshot.fingerprint)throw fail('Batch ID conflict');return brief(prior)}
      const current=await snapshot(session)
      if(current.fingerprint!==input.snapshot.fingerprint)throw fail('Scope changed since backup; review a new plan')
      if(current.existingGrants.length)throw fail('Existing cycle grants require explicit reconciliation')
      const at=new Date(),created=[],userChanges=[]
      for(const [email,expectedClass]of Object.entries(CYCLE_EMPLOYEES)){
        const user=current.users.find(u=>u.email===email)
        if(!user||user.isActive!==true||user.terminatedAt||(user.classification??user.employmentInfo?.classification)!==expectedClass)throw fail(`Unexpected employee state: ${email}`)
        const hired=cycleDateKey(user.dateOfEmployment??user.employmentInfo?.hireDate)
        if(!hired)throw fail(`Verified hire date required: ${email}`)
        const validFrom=hired>'2026-07-01'?hired:'2026-07-01'
        if(validFrom>='2026-12-31')throw fail('No valid 2026 second-half employment window')
        const doc={_id:`MNL-H2-2026:${user._id}`,employeeId:user._id,email,cycleYear:2026,evaluationType:'2nd-half',validFrom,validTo:'2026-12-31',state:'active',source:'ssh-maintenance',originalClassification:expectedClass,approvalReference:input.approvalReference,maintenanceBatchId:input.batchId,createdAt:at,actor}
        await grants.insertOne(doc,{session});created.push({_id:doc._id,afterHash:digest(doc)})
      }
      const candidateMap=new Map(current.candidates.map(c=>[c.email,c]))
      for(const [email,emails]of Object.entries(ASSIGNMENT_FIXES)){
        const user=current.users.find(u=>u.email===email)
        if(!user||user.isActive!==true||user.terminatedAt)throw fail('Assignment target must be active')
        const ids=emails.map(e=>candidateMap.get(e)?._id)
        if(ids.some(id=>!id)||ids.some(id=>String(id)===String(user._id))||new Set(ids.map(String)).size!==ids.length)throw fail('Invalid self/duplicate/missing evaluator assignment')
        const oldSlots=[user.evaluatorAssignment?.slot1,user.evaluatorAssignment?.slot2,user.evaluatorAssignment?.slot3].filter(Boolean)
        if(oldSlots.length&&oldSlots.length!==ids.length)throw fail('Do not reduce existing review levels')
        const afterAssignment={...(user.evaluatorAssignment||{}),slot1:ids[0],slot2:ids[1]||null,slot3:ids[2]||null}
        const result=await users.updateOne({_id:user._id,evaluatorAssignment:user.evaluatorAssignment,__v:user.__v??{$exists:false}},{$set:{evaluatorAssignment:afterAssignment,updatedAt:at,__v:Number(user.__v??0)+1}},{session})
        if(result.matchedCount!==1)throw fail('Concurrent assignment change; whole setup aborted')
        const after=await users.findOne({_id:user._id},{session})
        const expectedHash=current.protectedUserHashes.find(h=>h.id===String(user._id)).hash
        if(digest(protectedUser(after))!==expectedHash)throw fail('Employment/profile protected fields changed')
        userChanges.push({before:user,afterHash:digest(after),afterAssignment,selectedEvaluatorEmails:emails})
      }
      const batch={_id:input.batchId,source:'ssh-maintenance-h2-setup',state:'applied',actor,approvalReference:input.approvalReference,previewHash:current.fingerprint,backup:input.backup,appliedAt:at,grants:created,userChanges,scope:SCOPE,evaluationHash:digest(current.evaluations),selectionBasis:'Delegated administrative selection: use existing active review-chain members; preserve review-level count; use active President for VP escalation where the stored direct-report field is absent. This is a documented seniority-based selection, not a claim of a recorded direct reporting line.'}
      await batches.insertOne(batch,{session})
      await logs.insertOne({userId:null,userEmail:'root/maintenance',userRole:'maintenance',action:'UPDATE',resource:'PE_2026_H2_READINESS',resourceId:input.batchId,details:JSON.stringify({operation:'apply',actor,exceptionEmployees:Object.keys(CYCLE_EMPLOYEES),assignmentChanges:userChanges.map(c=>({employeeEmail:c.before.email,before:c.before.evaluatorAssignment,after:c.afterAssignment,evaluatorEmails:c.selectedEvaluatorEmails})),originalClassificationsUnchanged:true,existingEvaluationsUnchanged:true,approvalReference:input.approvalReference,selectionBasis:batch.selectionBasis}),createdAt:at,updatedAt:at},{session})
      return brief(batch)
    })
  }
  async function verify(before,batchId) {
    const current=await snapshot(),batch=await batches.findOne({_id:batchId})
    if(!batch)throw fail('Setup audit batch missing')
    const classUnchanged=before.users.every(u=>{const now=current.users.find(n=>String(n._id)===String(u._id));return now&&digest({classification:u.classification,employmentInfo:u.employmentInfo})===digest({classification:now.classification,employmentInfo:now.employmentInfo})})
    const ready=[],blocked=[]
    const all=await users.find({},{projection:{_id:1,email:1,isActive:1,isEvaluator:1,terminatedAt:1}}).toArray(),map=new Map(all.map(u=>[String(u._id),u]))
    for(const u of current.users){
      const issues=[],cls=u.classification??u.employmentInfo?.classification??'Regular'
      const policy=current.existingGrants.find(g=>String(g.employeeId)===String(u._id)&&g.state==='active')
      const from=policy?.validFrom||'2026-07-01',to=policy?.validTo||'2026-12-31'
      if(cls!=='Regular'&&!await getCreationCycleException(db,u,'2nd-half',from,to))issues.push('CLASSIFICATION_OR_CYCLE_GRANT')
      const ids=[u.evaluatorAssignment?.slot1,u.evaluatorAssignment?.slot2,u.evaluatorAssignment?.slot3].filter(Boolean).map(String)
      if(!u.evaluatorAssignment?.slot1)issues.push('MISSING_PRIMARY_EVALUATOR')
      if(new Set(ids).size!==ids.length||ids.includes(String(u._id)))issues.push('DUPLICATE_OR_SELF_EVALUATOR')
      if(ids.some(id=>{const e=map.get(id);return !e||!e.isActive||!e.isEvaluator||e.terminatedAt}))issues.push('INACTIVE_OR_INVALID_EVALUATOR')
      if(current.evaluations.some(e=>String(e.employeeId)===String(u._id)&&['draft','self-rating','supervisor-rating','evaluator2-review','evaluator3-review','under-review','deliberation'].includes(e.status)))issues.push('ACTIVE_EVALUATION')
      if(issues.length)blocked.push({email:u.email,issues});else ready.push({email:u.email,periodFrom:from,periodTo:to})
    }
    const result={batchId,state:batch.state,scopeEmployees:47,readyEmployees:ready.length,blockedEmployees:blocked.length,blocked,cycleExceptions:current.existingGrants.filter(g=>g.state==='active').length,correctedAssignmentEmployees:batch.userChanges.length,classificationsUnchanged:classUnchanged,protectedProfileFieldsUnchanged:digest(before.protectedUserHashes)===digest(current.protectedUserHashes),existingEvaluationsUnchanged:digest(before.evaluations)===digest(current.evaluations),outsideUsersUnchanged:digest(before.outsideUserHashes)===digest(current.outsideUserHashes),outsideEvaluationsUnchanged:digest(before.outsideEvaluationHashes)===digest(current.outsideEvaluationHashes),auditEvents:await logs.countDocuments({resource:'PE_2026_H2_READINESS',resourceId:batchId}),evaluationWindows:ready.filter(r=>Object.hasOwn(CYCLE_EMPLOYEES,r.email))}
    result.ok=result.state==='applied'&&result.readyEmployees===47&&result.cycleExceptions===6&&result.correctedAssignmentEmployees===4&&result.classificationsUnchanged&&result.protectedProfileFieldsUnchanged&&result.existingEvaluationsUnchanged&&result.outsideUsersUnchanged&&result.outsideEvaluationsUnchanged&&result.auditEvents===1
    return result
  }
  async function rollback(batchId,reason){
    if(!reason||reason.length<15)throw fail('Explicit rollback reason required')
    const actor=getMaintenanceIdentity()
    return transaction(async session=>{
      const b=await batches.findOne({_id:batchId},{session})
      if(!b||b.source!=='ssh-maintenance-h2-setup')throw fail('Matching setup batch not found')
      if(b.state==='rolled-back')return brief(b)
      const now=await snapshot(session)
      if(digest(now.evaluations)!==b.evaluationHash)throw fail('Evaluations changed or were created after setup; manual review required')
      const at=new Date()
      for(const c of b.userChanges){const current=await users.findOne({_id:c.before._id},{session});if(!current||digest(current)!==c.afterHash)throw fail('Employee changed after setup; entire rollback refused');const r=await users.updateOne({_id:current._id,__v:current.__v},{$set:{evaluatorAssignment:c.before.evaluatorAssignment,updatedAt:at,__v:Number(current.__v??0)+1}},{session});if(r.matchedCount!==1)throw fail('Concurrent employee change')}
      for(const g of b.grants){const current=await grants.findOne({_id:g._id},{session});if(!current||digest(current)!==g.afterHash)throw fail('Cycle grant changed after setup');await grants.updateOne({_id:g._id,state:'active'},{$set:{state:'revoked',revokedAt:at,revokedBy:actor}},{session})}
      await batches.updateOne({_id:batchId,state:'applied'},{$set:{state:'rolled-back',rolledBackAt:at,rolledBackBy:actor,rollbackReason:reason}},{session})
      await logs.insertOne({userId:null,userEmail:'root/maintenance',userRole:'maintenance',action:'UPDATE',resource:'PE_2026_H2_READINESS',resourceId:batchId,details:JSON.stringify({operation:'rollback',actor,reason}),createdAt:at,updatedAt:at},{session})
      return {...brief(b),state:'rolled-back'}
    })
  }
  return {snapshot,apply,verify,rollback}
}
