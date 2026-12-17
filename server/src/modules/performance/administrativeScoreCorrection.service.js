import crypto from 'node:crypto'
import mongoose from 'mongoose'
import { clearCache } from '../../utils/cache.js'
import { digest } from './administrativeCloseout.service.js'

export const SCORE_CORRECTION_RESOURCE = 'PE_ADMINISTRATIVE_SCORE_CORRECTION'
const CLOSED = 'administratively-closed'
const FACTORS = ['kpi1', 'teamKpi', 'leadership', 'qualityOfWork', 'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'adherenceCRR', 'humanRelations']
const SCORE_PATH = /^(scores\.(kpi1|teamKpi|leadership|qualityOfWork|accuracy|customerSatisfaction|mvvEmbrace|adherenceCRR|humanRelations)\.(self|supervisor|hr)|evaluator2Scores\.(kpi1|teamKpi|leadership|qualityOfWork|accuracy|customerSatisfaction|mvvEmbrace|adherenceCRR|humanRelations)|evaluator3Scores\.(kpi1|teamKpi|leadership|qualityOfWork|accuracy|customerSatisfaction|mvvEmbrace|adherenceCRR|humanRelations)|deliberationScore)$/
const fail = (status, message) => Object.assign(new Error(message), { status })
const clone = value => value == null ? value : structuredClone(value)
const isNumber = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
const grade = total => total >= 100 ? 'S' : total >= 95 ? 'A+' : total >= 90 ? 'A-' : total >= 85 ? 'B+' : total >= 80 ? 'B-' : total >= 75 ? 'C' : total >= 70 ? 'D' : 'E'
const meetsStandard = (rating, classification) => {
  const cl = String(classification ?? '').toLowerCase()
  return (cl.includes('supervisor') || cl.includes('manager'))
    ? ['S', 'A+', 'A-'].includes(rating)
    : ['S', 'A+', 'A-', 'B+', 'B-'].includes(rating)
}
const setPath = (target, path, value) => {
  const parts = path.split('.')
  let cursor = target
  for (const part of parts.slice(0, -1)) {
    if (!cursor[part] || typeof cursor[part] !== 'object') cursor[part] = {}
    cursor = cursor[part]
  }
  cursor[parts.at(-1)] = value
}
const getPath = (target, path) => path.split('.').reduce((value, part) => value?.[part], target)
const computeFallbackTotal = pe => {
  const keys = pe.isLeadershipRole ? FACTORS : FACTORS.filter(key => key !== 'leadership')
  return keys.reduce((sum, key) => {
    const value = pe.evaluatorCount >= 3 && pe.evaluator3Scores?.[key] != null
      ? pe.evaluator3Scores[key]
      : pe.evaluatorCount >= 2 && pe.evaluator2Scores?.[key] != null
        ? pe.evaluator2Scores[key]
        : pe.scores?.[key]?.hr ?? pe.scores?.[key]?.supervisor ?? 0
    return sum + Number(value || 0)
  }, 0)
}
const actorProjection = { _id: 1, email: 1, role: 1, isActive: 1 }

export function createScoreCorrectionService(db, invalidate = clearCache) {
  const evaluations = db.collection('performanceevaluations')
  const users = db.collection('users')
  const corrections = db.collection('pe_score_corrections')
  const logs = db.collection('logs')

  async function authorize(actorId, session) {
    if (!mongoose.isValidObjectId(actorId)) throw fail(403, 'Authenticated HR identity required')
    const actor = await users.findOne({ _id: new mongoose.Types.ObjectId(String(actorId)), isActive: true, role: { $in: ['hr', 'super-admin'] } }, { session, projection: actorProjection })
    if (!actor) throw fail(403, 'An active HR or super-admin account is required')
    return actor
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

  function validateInput(input) {
    if (!input || !input.changes || typeof input.changes !== 'object' || Array.isArray(input.changes)) throw fail(400, 'changes object is required')
    const entries = Object.entries(input.changes)
    if (!entries.length || entries.length > 20) throw fail(400, 'Provide 1–20 explicit score changes')
    for (const [path, raw] of entries) {
      if (!SCORE_PATH.test(path)) throw fail(400, `Unsupported score path: ${path}`)
      const value = Number(raw)
      if (!isNumber(value)) throw fail(400, `Score must be a finite number from 0 to 100: ${path}`)
    }
    if (typeof input.reason !== 'string' || input.reason.trim().length < 15 || input.reason.length > 2000) throw fail(400, 'A correction reason of 15–2000 characters is required')
    if (typeof input.approvalReference !== 'string' || !input.approvalReference.trim() || input.approvalReference.length > 500) throw fail(400, 'An HR approval reference is required')
    if (!Number.isInteger(Number(input.expectedVersion)) || Number(input.expectedVersion) < 0) throw fail(400, 'The current evaluation version is required')
  }

  async function apply(actorId, evaluationId, input) {
    validateInput(input)
    if (!mongoose.isValidObjectId(evaluationId)) throw fail(400, 'Valid evaluation ID is required')
    return transaction(async session => {
      const actor = await authorize(actorId, session)
      const before = await evaluations.findOne({ _id: new mongoose.Types.ObjectId(evaluationId) }, { session })
      if (!before) throw fail(404, 'Performance evaluation not found')
      if (before.status !== CLOSED) throw fail(409, 'Score correction is only available for administratively-closed evaluations')
      if (Number(before.__v ?? 0) !== Number(input.expectedVersion)) throw fail(409, 'Evaluation changed; refresh and submit a new correction')
      if (before.scoresLockedAt) throw fail(409, 'Scores are locked for this evaluation')

      const after = clone(before)
      const previousValues = {}
      const afterValues = {}
      for (const [path, raw] of Object.entries(input.changes)) {
        previousValues[path] = getPath(after, path)
        const value = Number(raw)
        setPath(after, path, value)
        afterValues[path] = value
      }
      const totalScore = after.deliberationScore != null ? Number(after.deliberationScore) : computeFallbackTotal(after)
      const overallRating = grade(totalScore)
      const correctionId = `PE-SCORE-${crypto.randomUUID()}`
      const at = new Date()
      const previousCorrection = before.administrativeScoreCorrection ?? null
      const marker = { correctionId, correctedAt: at, correctedBy: actor._id, reason: input.reason.trim(), approvalReference: input.approvalReference.trim(), changedPaths: Object.keys(input.changes) }
      const beforeHash = digest(before)
      const afterForHash = { ...after, totalScore, overallRating, meetsStandard: meetsStandard(overallRating, after.classification), administrativeScoreCorrection: marker, updatedAt: at, __v: Number(before.__v ?? 0) + 1 }
      const updates = { totalScore, overallRating, meetsStandard: afterForHash.meetsStandard, administrativeScoreCorrection: marker, updatedAt: at }
      for (const [path, value] of Object.entries(input.changes)) updates[path] = Number(value)
      const result = await evaluations.updateOne({ _id: before._id, status: CLOSED, __v: before.__v ?? 0 }, { $set: updates, $inc: { __v: 1 } }, { session })
      if (result.matchedCount !== 1) throw fail(409, 'Concurrent evaluation change; correction aborted')
      const persistedAfter = await evaluations.findOne({ _id: before._id }, { session })
      const afterHash = digest(persistedAfter)
      const correction = { _id: correctionId, state: 'applied', evaluationId: before._id, employeeId: before.employeeId, actor: { id: actor._id, email: actor.email, role: actor.role }, reason: input.reason.trim(), approvalReference: input.approvalReference.trim(), changedPaths: Object.keys(input.changes), previousValues, afterValues, previousDerived: { totalScore: before.totalScore, overallRating: before.overallRating, meetsStandard: before.meetsStandard, administrativeScoreCorrection: previousCorrection }, afterDerived: { totalScore, overallRating, meetsStandard: afterForHash.meetsStandard, administrativeScoreCorrection: marker }, beforeHash, afterHash, beforeVersion: Number(before.__v ?? 0), afterVersion: Number(before.__v ?? 0) + 1, createdAt: at }
      await corrections.insertOne(correction, { session })
      await logs.insertOne({ userId: actor._id, userEmail: actor.email, userRole: actor.role, action: 'UPDATE', resource: SCORE_CORRECTION_RESOURCE, resourceId: correctionId, details: JSON.stringify({ evaluationId: String(before._id), employeeId: String(before.employeeId), changedPaths: correction.changedPaths, reason: correction.reason, approvalReference: correction.approvalReference, statusPreserved: CLOSED, classificationsApprovalsUnchanged: true }), createdAt: at, updatedAt: at }, { session })
      return { correctionId, evaluationId: String(before._id), state: correction.state, status: CLOSED, changedPaths: correction.changedPaths, totalScore, overallRating, afterVersion: correction.afterVersion }
    })
  }

  async function list(actorId, evaluationId) {
    await authorize(actorId)
    if (!mongoose.isValidObjectId(evaluationId)) throw fail(400, 'Valid evaluation ID is required')
    return corrections.find({ evaluationId: new mongoose.Types.ObjectId(evaluationId) }, { projection: { _id: 1, state: 1, actor: 1, reason: 1, approvalReference: 1, changedPaths: 1, previousValues: 1, afterValues: 1, createdAt: 1, rolledBackAt: 1 } }).sort({ createdAt: -1 }).toArray()
  }

  async function rollback(actorId, correctionId, reason) {
    if (typeof reason !== 'string' || reason.trim().length < 15) throw fail(400, 'A rollback reason of at least 15 characters is required')
    return transaction(async session => {
      const actor = await authorize(actorId, session)
      const correction = await corrections.findOne({ _id: correctionId }, { session })
      if (!correction) throw fail(404, 'Score correction not found')
      if (correction.state === 'rolled-back') return { correctionId, state: correction.state }
      if (correction.state !== 'applied') throw fail(409, 'Score correction is not active')
      const current = await evaluations.findOne({ _id: correction.evaluationId }, { session })
      if (!current || current.status !== CLOSED || digest(current) !== correction.afterHash) throw fail(409, 'Evaluation changed after correction; rollback refused')
      const at = new Date()
      const set = { ...correction.previousDerived, updatedAt: at }
      delete set.administrativeScoreCorrection
      for (const path of correction.changedPaths) set[path] = correction.previousValues[path]
      const unset = {}
      if (correction.previousDerived.administrativeScoreCorrection == null) unset.administrativeScoreCorrection = ''
      else set.administrativeScoreCorrection = correction.previousDerived.administrativeScoreCorrection
      const result = await evaluations.updateOne({ _id: current._id, status: CLOSED, __v: current.__v }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), $inc: { __v: 1 } }, { session })
      if (result.matchedCount !== 1) throw fail(409, 'Concurrent evaluation change; rollback aborted')
      await corrections.updateOne({ _id: correction._id, state: 'applied' }, { $set: { state: 'rolled-back', rolledBackAt: at, rolledBackBy: actor._id, rollbackReason: reason.trim() } }, { session })
      await logs.insertOne({ userId: actor._id, userEmail: actor.email, userRole: actor.role, action: 'UPDATE', resource: SCORE_CORRECTION_RESOURCE, resourceId: correction._id, details: JSON.stringify({ operation: 'rollback', evaluationId: String(current._id), reason: reason.trim() }), createdAt: at, updatedAt: at }, { session })
      return { correctionId: correction._id, state: 'rolled-back', status: CLOSED }
    })
  }

  return { apply, list, rollback }
}
