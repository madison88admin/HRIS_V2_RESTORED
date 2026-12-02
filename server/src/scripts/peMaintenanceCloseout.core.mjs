import os from 'node:os'
import { createHash } from 'node:crypto'
import { CLOSED, OPEN, SCOPE, digest } from '../modules/performance/administrativeCloseout.service.js'

const fail = (message, status = 409) => Object.assign(new Error(message), { status })
export function assertMaintenanceContext(context) {
  if (context.uid !== 0 || !context.sshConnection) throw fail('Root SSH maintenance session required', 403)
  return { id: `ssh:root@${context.host}`, email: 'root/maintenance', role: 'maintenance', method: 'SSH', host: context.host, sessionFingerprint: createHash('sha256').update(context.sshConnection).digest('hex') }
}
export function maintenanceIdentity() {
  return assertMaintenanceContext({ uid: process.getuid?.(), sshConnection: process.env.SSH_CONNECTION, host: os.hostname() })
}
const protectedFields = doc => Object.fromEntries(Object.entries(doc).filter(([key]) => !['status', 'administrativeCloseout', 'updatedAt', '__v'].includes(key)))
const statusCounts = docs => docs.reduce((counts, doc) => { counts[doc.status] = (counts[doc.status] || 0) + 1; return counts }, {})
const summarize = batch => ({ batchId: batch._id, source: batch.source, state: batch.state, actor: batch.actor, affectedEvaluations: batch.records.length, backup: batch.backup, createdAt: batch.createdAt, rolledBackAt: batch.rolledBackAt })

export function createMaintenanceService(db, scope = SCOPE) {
  const users = db.collection('users'), evaluations = db.collection('performanceevaluations')
  const batches = db.collection('pe_administrative_closeouts'), logs = db.collection('logs')
  const requireOperator = () => maintenanceIdentity()
  async function snapshot(session) {
    requireOperator()
    const roster = await users.find({ email: { $in: scope } }, { session, projection: { _id: 1, email: 1, isActive: 1 } }).sort({ email: 1 }).toArray()
    if (scope.length !== 47 || new Set(scope).size !== 47 || roster.length !== 47 || new Set(roster.map(u => u.email)).size !== 47) throw fail('Exact 47-employee roster did not resolve uniquely')
    const records = await evaluations.find({ employeeId: { $in: roster.map(u => u._id) } }, { session }).sort({ _id: 1 }).toArray()
    if (records.some(r => ![...OPEN, CLOSED, 'completed', 'acknowledged'].includes(r.status))) throw fail('Unknown evaluation status: review required')
    const pending = records.filter(r => OPEN.includes(r.status))
    const scopedIds = records.map(r => r._id)
    const outside = await evaluations.find({ _id: { $nin: scopedIds } }, { session }).sort({ _id: 1 }).toArray()
    const userDocs = await users.find({ _id: { $in: roster.map(u => u._id) } }, { session }).sort({ _id: 1 }).toArray()
    return { roster, records, pendingIds: pending.map(r => r._id), fingerprint: digest({ roster, records }), counts: statusCounts(records), outsideHashes: outside.map(d => ({ id: String(d._id), hash: digest(d) })), scopedUserHashes: userDocs.map(d => ({ id: String(d._id), hash: digest(d) })) }
  }
  async function transaction(fn) {
    requireOperator()
    const session = db.client.startSession()
    try {
      let result
      await session.withTransaction(async () => { result = await fn(session) }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' })
      return result
    } finally { await session.endSession() }
  }
  function validate(input) {
    if (!/^[a-zA-Z0-9_-]{12,100}$/.test(input?.batchId || '') || typeof input.reason !== 'string' || input.reason.length < 15 || !input.approvalReference || !input.backup?.path || !/^[a-f0-9]{64}$/.test(input.backup.sha256 || '') || input.snapshot?.roster?.length !== 47) throw fail('Verified backup, reason, approval reference and explicit batch are required', 400)
  }
  async function close(input) {
    validate(input)
    const actor = requireOperator()
    return transaction(async session => {
      const prior = await batches.findOne({ _id: input.batchId }, { session })
      if (prior) {
        if (prior.source !== 'ssh-maintenance' || prior.previewHash !== input.snapshot.fingerprint || prior.backup.sha256 !== input.backup.sha256 || prior.reason !== input.reason || prior.approvalReference !== input.approvalReference || prior.state !== 'closed') throw fail('Batch ID conflict; refusing to overwrite or reclose')
        return summarize(prior)
      }
      const current = await snapshot(session)
      if (current.fingerprint !== input.snapshot.fingerprint) throw fail('Data changed after backup: create and review a fresh backup')
      if (!current.pendingIds.length) throw fail('No pending evaluations to close')
      const at = new Date(), records = []
      for (const before of current.records.filter(d => OPEN.includes(d.status))) {
        const after = { ...before, status: CLOSED, administrativeCloseout: { batchId: input.batchId, previousStatus: before.status, closedAt: at, closedByOperator: 'root/maintenance', reason: input.reason }, updatedAt: at, __v: Number(before.__v ?? 0) + 1 }
        if (digest(protectedFields(before)) !== digest(protectedFields(after))) throw fail('Protected field invariant failed')
        const result = await evaluations.replaceOne({ _id: before._id, status: before.status, __v: before.__v ?? { $exists: false } }, after, { session })
        if (result.matchedCount !== 1) throw fail('Concurrent modification: entire closeout aborted')
        records.push({ before, afterHash: digest(after) })
      }
      const batch = { _id: input.batchId, source: 'ssh-maintenance', state: 'closed', actor, reason: input.reason, approvalReference: input.approvalReference, scope: [...scope], createdAt: at, previewHash: current.fingerprint, backup: input.backup, records }
      await batches.insertOne(batch, { session })
      await logs.insertOne({ userId: null, userEmail: 'root/maintenance', userRole: 'maintenance', action: 'STATUS_CHANGE', resource: 'PE_ADMINISTRATIVE_CLOSEOUT', resourceId: input.batchId, details: JSON.stringify({ operation: 'close', source: 'ssh-maintenance', actor, count: records.length, reason: input.reason, approvalReference: input.approvalReference, from: records.map(r => ({ evaluationId: String(r.before._id), status: r.before.status })), to: CLOSED, protectedFieldsUnchanged: true, backup: input.backup }), createdAt: at, updatedAt: at }, { session })
      return summarize(batch)
    })
  }
  async function rollback(batchId, reason) {
    if (typeof reason !== 'string' || reason.length < 15) throw fail('Explicit rollback reason required', 400)
    const actor = requireOperator()
    return transaction(async session => {
      const batch = await batches.findOne({ _id: batchId }, { session })
      if (!batch || batch.source !== 'ssh-maintenance' || digest([...batch.scope].sort()) !== digest([...scope].sort())) throw fail('Matching SSH maintenance batch not found')
      if (batch.state === 'rolled-back') return summarize(batch)
      if (batch.state !== 'closed') throw fail('Unexpected batch state')
      const at = new Date()
      for (const r of batch.records) {
        const current = await evaluations.findOne({ _id: r.before._id }, { session })
        if (!current || digest(current) !== r.afterHash || current.administrativeCloseout?.batchId !== batchId) throw fail('Intervening change: rollback aborted without overwriting data')
        const restored = { ...r.before, updatedAt: at, __v: Number(current.__v ?? 0) + 1 }
        if (digest(protectedFields(restored)) !== digest(protectedFields(current))) throw fail('Protected field rollback invariant failed')
        const result = await evaluations.replaceOne({ _id: current._id, __v: current.__v, 'administrativeCloseout.batchId': batchId }, restored, { session })
        if (result.matchedCount !== 1) throw fail('Concurrent modification: entire rollback aborted')
      }
      await batches.updateOne({ _id: batchId, state: 'closed' }, { $set: { state: 'rolled-back', rolledBackAt: at, rolledBackBy: actor, rollbackReason: reason } }, { session })
      await logs.insertOne({ userId: null, userEmail: 'root/maintenance', userRole: 'maintenance', action: 'STATUS_CHANGE', resource: 'PE_ADMINISTRATIVE_CLOSEOUT', resourceId: batchId, details: JSON.stringify({ operation: 'rollback', source: 'ssh-maintenance', actor, count: batch.records.length, reason }), createdAt: at, updatedAt: at }, { session })
      return summarize({ ...batch, state: 'rolled-back', rolledBackAt: at })
    })
  }
  async function verify(before, batchId) {
    requireOperator()
    const current = await snapshot()
    const batch = await batches.findOne({ _id: batchId })
    if (!batch) throw fail('Audit batch missing')
    const byId = new Map(current.records.map(d => [String(d._id), d]))
    const changed = new Set(batch.records.map(r => String(r.before._id)))
    const protectedUnchanged = before.records.filter(old => byId.has(String(old._id)) && digest(protectedFields(old)) === digest(protectedFields(byId.get(String(old._id))))).length
    const preserved = before.records.filter(old => !changed.has(String(old._id)))
    const preservedUnchanged = preserved.filter(old => byId.has(String(old._id)) && digest(old) === digest(byId.get(String(old._id)))).length
    const closedVerified = batch.records.filter(r => byId.has(String(r.before._id)) && digest(byId.get(String(r.before._id))) === r.afterHash).length
    const outsideUnchanged = digest(before.outsideHashes) === digest(current.outsideHashes)
    const usersUnchanged = digest(before.scopedUserHashes) === digest(current.scopedUserHashes)
    const auditEvents = await logs.countDocuments({ resource: 'PE_ADMINISTRATIVE_CLOSEOUT', resourceId: batchId })
    const result = { batchId, state: batch.state, employees: current.roster.length, evaluationRecords: current.records.length, closedVerified, expectedClosed: batch.records.length, protectedFieldsUnchanged: protectedUnchanged, expectedProtected: before.records.length, preservedUnchanged, expectedPreserved: preserved.length, outsideEvaluationsUnchanged: outsideUnchanged, scopedUsersUnchanged: usersUnchanged, auditEvents, statusCounts: current.counts, pendingRemaining: current.pendingIds.length }
    result.ok = batch.state === 'closed' && closedVerified === batch.records.length && protectedUnchanged === before.records.length && preservedUnchanged === preserved.length && outsideUnchanged && usersUnchanged && auditEvents === 1 && current.pendingIds.length === 0 && current.records.length === before.records.length
    return result
  }
  return { snapshot, close, rollback, verify }
}
