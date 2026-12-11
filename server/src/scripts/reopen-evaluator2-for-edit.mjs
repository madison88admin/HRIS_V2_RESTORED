import fs from 'node:fs/promises'
import path from 'node:path'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js'
import User from '../modules/auth/user.model.js'

dotenv.config({ path: process.env.HRIS_ENV_PATH || '/opt/hris/server/.env' })

const [email, evaluationId, ...flags] = process.argv.slice(2)
const apply = flags.includes('--apply')
const confirmed = flags.includes(`--confirm-email=${email}`) && flags.includes(`--confirm-pe=${evaluationId}`)

if (!email || !evaluationId || !/^[a-f0-9]{24}$/i.test(evaluationId)) {
  throw new Error('Usage: node reopen-evaluator2-for-edit.mjs <employee-email> <evaluation-id> [--apply --confirm-email=<email> --confirm-pe=<id>]')
}

const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI
if (!mongoUri) throw new Error('MONGO_URI or MONGODB_URI is required')

const backupRoot = process.env.HRIS_MAINTENANCE_BACKUP_DIR || '/var/backups/hris-maintenance-closeout'
await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 15000 })

try {
  const employee = await User.findOne({ email: email.toLowerCase().trim() }).select('_id email firstName lastName isActive status').lean()
  if (!employee) throw new Error(`Employee not found: ${email}`)
  const pe = await PerformanceEvaluation.findOne({
    _id: evaluationId,
    employeeId: employee._id,
    evaluationType: '2nd-half',
  }).lean()
  if (!pe) throw new Error('Matching 2nd-half evaluation not found for the employee')
  if (pe.status !== 'evaluator3-review') throw new Error(`Expected evaluator3-review, found ${pe.status}`)
  if (!pe.evaluator2Id) throw new Error('Evaluation has no Evaluator 2')
  const evaluator2 = await User.findById(pe.evaluator2Id).select('_id email isActive status').lean()
  if (!evaluator2?.isActive || evaluator2.status !== 'active') throw new Error('Assigned Evaluator 2 is not active')
  if (pe.evaluator3RatedAt) throw new Error('Evaluator 3 has already submitted; refusing to reopen')

  const preview = {
    employee: { id: String(employee._id), email: employee.email },
    evaluation: {
      id: String(pe._id),
      status: pe.status,
      evaluator2Id: String(pe.evaluator2Id),
      evaluator2Email: evaluator2.email,
      evaluator3Id: pe.evaluator3Id ? String(pe.evaluator3Id) : null,
      evaluator2ScoreKeys: Object.keys(pe.evaluator2Scores || {}).filter(k => pe.evaluator2Scores[k] != null),
      evaluator2AgreedWithEvaluator1: Boolean(pe.evaluator2AgreedWithEvaluator1),
      version: pe.__v,
    },
  }
  console.log(JSON.stringify(preview, null, 2))
  if (!apply) {
    console.log('DRY RUN: no database changes made')
    process.exit(0)
  }
  if (!confirmed) throw new Error('Apply mode requires both confirmation flags')

  await fs.mkdir(backupRoot, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupPath = path.join(backupRoot, `evaluator2-reopen-${evaluationId}-${stamp}.json`)
  await fs.writeFile(backupPath, `${JSON.stringify({ capturedAt: new Date(), employee, evaluation: pe }, null, 2)}\n`, { flag: 'wx' })

  const now = new Date()
  const updated = await PerformanceEvaluation.findOneAndUpdate(
    { _id: pe._id, __v: pe.__v, status: 'evaluator3-review', evaluator2Id: pe.evaluator2Id, evaluator3RatedAt: null },
    { $set: {
      status: 'evaluator2-review',
      evaluator2ReopenForEdit: true,
      evaluator2AgreedWithEvaluator1: false,
      evaluator2AgreedAt: null,
      slaStartEvaluator2: now,
      slaStatusEvaluator2: 'on-track',
      slaReminderSentEvaluator2: false,
      slaBreachNotifiedEvaluator2: false,
      slaStartEvaluator3: null,
      slaDueEvaluator3: null,
      slaStatusEvaluator3: 'pending',
      slaReminderSentEvaluator3: false,
      slaBreachNotifiedEvaluator3: false,
    }, $inc: { __v: 1 } },
    { new: true, runValidators: true },
  ).lean()
  if (!updated) throw new Error('Atomic update matched nothing; no database change made')

  await mongoose.connection.db.collection('logs').insertOne({
    action: 'UPDATE',
    resource: 'performance',
    resourceId: String(pe._id),
    userEmail: 'system-maintenance',
    userRole: 'maintenance',
    details: `Temporary Evaluator 2 reopen for edit: ${evaluator2.email}; status evaluator3-review -> evaluator2-review; prior scores preserved in ${backupPath}; flag auto-clears on successful resubmission.`,
    createdAt: now,
    updatedAt: now,
  })
  console.log(JSON.stringify({ applied: true, backupPath, status: updated.status, evaluator2ReopenForEdit: updated.evaluator2ReopenForEdit, version: updated.__v }))
} finally {
  await mongoose.disconnect()
}
