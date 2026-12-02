import { createHash } from 'node:crypto'
import mongoose from 'mongoose'
import { clearCache } from '../../utils/cache.js'

export const CLOSED = 'administratively-closed'
export const OPEN = ['draft', 'self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'deliberation']
// Approved Manila roster. No email inference and no whole-company fallback.
export const SCOPE = Object.freeze([
  'acineth','sherheen','diane','arianne','elaine','edbert','jezreel','arlene',
  'carmela','deaunne','maricar','michael','lester','miguel','maricon','shania',
  'pamela','angelah','jenica','aldrin','sarah','liane','april','jay','vianna',
  'edwin','wyssa','arnel','mjsantiago','vanessa','maybelyn','dave','paul',
  'cristine','jasmine','althea','jc','cascano','rabanador','glecie','meann',
  'joy','patrick','jim','yna','martin','tina',
].map(local => `${local}@madison88.com`))

const error = (status, message) => Object.assign(new Error(message), { status })
const stable = value => {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])]))
  return value
}
export const digest = value => createHash('sha256').update(JSON.stringify(stable(mongoose.mongo.BSON.EJSON.serialize(value, { relaxed: false })))).digest('hex')
const identity = actor => ({ id: String(actor._id), email: actor.email, role: actor.role })
const summary = batch => ({ batchId: batch._id, state: batch.state, createdAt: batch.createdAt, actor: batch.actor, reason: batch.reason, approvalReference: batch.approvalReference, affectedEvaluations: batch.records.length, previewHash: batch.previewHash, rolledBackAt: batch.rolledBackAt })

export function createCloseoutService(db, invalidate = clearCache, scope = SCOPE) {
  const users = db.collection('users')
  const evaluations = db.collection('performanceevaluations')
  const batches = db.collection('pe_administrative_closeouts')
  const logs = db.collection('logs')

  async function authorize(actorId, session) {
    if (!mongoose.isValidObjectId(actorId)) throw error(403, 'Authenticated HR identity required')
    const actor = await users.findOne({ _id: new mongoose.Types.ObjectId(String(actorId)), isActive: true, role: { $in: ['hr', 'super-admin'] } }, { session, projection: { _id: 1, email: 1, role: 1 } })
    if (!actor) throw error(403, 'An active HR or super-admin account is required')
    return actor
  }

  async function snapshot(session) {
    const roster = await users.find({ email: { $in: scope } }, { session, projection: { _id: 1, email: 1, isActive: 1 } }).sort({ email: 1 }).toArray()
    if (roster.length !== 47 || new Set(roster.map(u => u.email)).size !== 47) throw error(409, 'Roster mismatch: all 47 verified employees must resolve uniquely')
    const records = await evaluations.find({ employeeId: { $in: roster.map(u => u._id) } }, { session }).sort({ _id: 1 }).toArray()
    if (records.some(r => ![...OPEN, CLOSED, 'completed', 'acknowledged'].includes(r.status))) throw error(409, 'Unknown evaluation status; review required')
    return { roster, records, previewHash: digest({ roster, records }) }
  }

  async function preview(actorId) {
    await authorize(actorId)
    const data = await snapshot()
    const pending = data.records.filter(r => OPEN.includes(r.status))
    const emails = new Map(data.roster.map(u => [String(u._id), u.email]))
    return { scopeCount: 47, previewHash: data.previewHash, pendingCount: pending.length, preservedCount: data.records.length - pending.length,
      employeesWithoutPendingEvaluations: data.roster.filter(u => !pending.some(r => String(r.employeeId) === String(u._id))).map(u => u.email),
      evaluations: data.records.map(r => ({ evaluationId: String(r._id), email: emails.get(String(r.employeeId)), evaluationType: r.evaluationType, status: r.status, periodFrom: r.periodFrom, periodTo: r.periodTo, action: OPEN.includes(r.status) ? 'administrative-close' : 'preserve' })) }
  }

  async function transaction(fn) {
    const session = await db.client.startSession()
    try {
      let result
      await session.withTransaction(async () => { result = await fn(session) }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' })
      invalidate()
      return result
    } finally { await session.endSession() }
  }

  async function close(actorId, input) {
    const { batchId, previewHash, reason, approvalReference } = input || {}
    if (!/^[a-zA-Z0-9_-]{12,100}$/.test(batchId || '') || !/^[a-f0-9]{64}$/.test(previewHash || '') || typeof reason !== 'string' || reason.trim().length < 15 || reason.length > 2000 || typeof approvalReference !== 'string' || !approvalReference.trim() || approvalReference.length > 500) throw error(400, 'Batch ID, current preview hash, reason and HR approval reference are required')
    return transaction(async session => {
      const actor = await authorize(actorId, session)
      const prior = await batches.findOne({ _id: batchId }, { session })
      if (prior) {
        if (prior.previewHash !== previewHash || prior.reason !== reason.trim() || prior.approvalReference !== approvalReference.trim() || prior.actor.id !== String(actor._id)) throw error(409, 'Batch ID already used for a different request')
        if (prior.state !== 'closed') throw error(409, 'Batch was rolled back; create a fresh preview and batch ID')
        return summary(prior)
      }
      const data = await snapshot(session)
      if (data.previewHash !== previewHash) throw error(409, 'Data changed since preview; review a fresh preview')
      const selected = data.records.filter(r => OPEN.includes(r.status))
      if (!selected.length) throw error(409, 'No pending evaluations in the approved roster')
      const at = new Date()
      const records = []
      for (const before of selected) {
        const after = { ...before, status: CLOSED, administrativeCloseout: { batchId, previousStatus: before.status, closedAt: at, closedBy: actor._id, reason: reason.trim() }, updatedAt: at, __v: (before.__v || 0) + 1 }
        const result = await evaluations.replaceOne({ _id: before._id, status: before.status, __v: before.__v ?? { $exists: false } }, after, { session })
        if (result.matchedCount !== 1) throw error(409, 'Concurrent evaluation change; entire closeout aborted')
        records.push({ before, afterHash: digest(after) })
      }
      const batch = { _id: batchId, state: 'closed', createdAt: at, actor: identity(actor), reason: reason.trim(), approvalReference: approvalReference.trim(), previewHash, scope, records }
      await batches.insertOne(batch, { session })
      await logs.insertOne({ userId: actor._id, userEmail: actor.email, userRole: actor.role, action: 'STATUS_CHANGE', resource: 'PE_ADMINISTRATIVE_CLOSEOUT', resourceId: batchId, details: JSON.stringify({ operation: 'close', count: records.length, reason: batch.reason, approvalReference: batch.approvalReference, from: records.map(r => ({ evaluationId: String(r.before._id), status: r.before.status })), to: CLOSED, ratingsAndApprovalsUnchanged: true }), createdAt: at, updatedAt: at }, { session })
      return summary(batch)
    })
  }

  async function rollback(actorId, batchId, reason) {
    if (typeof reason !== 'string' || reason.trim().length < 15 || reason.length > 2000) throw error(400, 'Rollback reason is required (15–2000 characters)')
    return transaction(async session => {
      const actor = await authorize(actorId, session)
      const batch = await batches.findOne({ _id: batchId }, { session })
      if (!batch) throw error(404, 'Closeout batch not found')
      if (batch.state === 'rolled-back') return summary(batch)
      const at = new Date()
      for (const record of batch.records) {
        const current = await evaluations.findOne({ _id: record.before._id }, { session })
        if (!current || digest(current) !== record.afterHash) throw error(409, 'Evaluation changed after closeout; rollback aborted without overwriting any record')
        const restored = { ...record.before, updatedAt: at, __v: (current.__v || 0) + 1 }
        const result = await evaluations.replaceOne({ _id: current._id, __v: current.__v, 'administrativeCloseout.batchId': batchId }, restored, { session })
        if (result.matchedCount !== 1) throw error(409, 'Concurrent change; entire rollback aborted')
      }
      await batches.updateOne({ _id: batchId, state: 'closed' }, { $set: { state: 'rolled-back', rolledBackAt: at, rolledBackBy: identity(actor), rollbackReason: reason.trim() } }, { session })
      await logs.insertOne({ userId: actor._id, userEmail: actor.email, userRole: actor.role, action: 'STATUS_CHANGE', resource: 'PE_ADMINISTRATIVE_CLOSEOUT', resourceId: batchId, details: JSON.stringify({ operation: 'rollback', count: batch.records.length, reason: reason.trim() }), createdAt: at, updatedAt: at }, { session })
      return summary({ ...batch, state: 'rolled-back', rolledBackAt: at })
    })
  }

  async function audit(actorId, batchId) {
    await authorize(actorId)
    const batch = await batches.findOne({ _id: batchId })
    if (!batch) throw error(404, 'Closeout batch not found')
    return summary(batch) // Full preimages are not exposed through HTTP.
  }
  return { preview, close, rollback, audit }
}
