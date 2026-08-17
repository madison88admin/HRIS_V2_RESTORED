import dotenv from 'dotenv'
import fs from 'fs/promises'
import mongoose from 'mongoose'
import path from 'path'
import { fileURLToPath } from 'url'
import User from '../modules/auth/user.model.js'
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js'
import { calculateSLADueDate } from '../utils/sla.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.join(__dirname, '../../.env') })

const TARGET_PE_ID = '6a695ceb99032df9f8b04594'
const TARGET_EMPLOYEE_ID = '6a59cfc61afb478bd0c51fc1'
const TARGET_NAME = 'Deaunne Racel Elejorde Bobila'
const APPLY = process.argv.includes('--apply')
const CONFIRMATION = process.argv.find((arg) => arg.startsWith('--confirm-pe='))?.split('=')[1]

const evaluatorScoreKeys = [
  'kpi1', 'kpi2', 'kpi3', 'teamKpi', 'leadership', 'qualityOfWork',
  'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations',
  'attendance', 'adherenceCRR',
]

const supervisorScoreKeys = [
  'kpi1', 'teamKpi', 'leadership', 'qualityOfWork', 'accuracy',
  'customerSatisfaction', 'mvvEmbrace', 'humanRelations',
]

const requiredSectionKeys = ['strengths', 'progress', 'mistakes', 'corrections', 'overallComment']

const hasValue = (value) => value !== null && value !== undefined && value !== ''
const hasText = (value) => String(value ?? '').trim().length > 0

const populatedKeys = (object, keys, predicate = hasValue) =>
  keys.filter((key) => predicate(object?.[key]))

const stop = (message) => {
  throw new Error(`SAFETY CHECK FAILED: ${message}`)
}

const buildName = (user) => [
  user?.personalInfo?.firstName,
  user?.personalInfo?.middleName,
  user?.personalInfo?.lastName,
].filter(Boolean).join(' ')

const buildSummary = (pe) => ({
  peId: String(pe._id),
  employeeId: String(pe.employeeId),
  employeeName: TARGET_NAME,
  evaluationType: pe.evaluationType,
  status: pe.status,
  isLeadershipRole: pe.isLeadershipRole,
  selfRatedAt: pe.selfRatedAt,
  supervisorRatedAt: pe.supervisorRatedAt,
  missingSupervisorScore: 'leadership',
  supervisorLeadershipCommentPresent: hasText(pe.supervisorFactorComments?.leadership),
  evaluator2RatedAt: pe.evaluator2RatedAt,
  evaluator2DraftSavedAt: pe.draftEvaluator2SavedAt,
  scoresLockedAt: pe.scoresLockedAt,
})

async function main() {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI
  if (!mongoUri) stop('MONGODB_URI or MONGO_URI is not configured')

  await mongoose.connect(mongoUri)

  const [employee, pe] = await Promise.all([
    User.findById(TARGET_EMPLOYEE_ID).select('personalInfo').lean(),
    PerformanceEvaluation.findById(TARGET_PE_ID).lean(),
  ])

  if (!employee) stop(`employee ${TARGET_EMPLOYEE_ID} was not found`)
  if (buildName(employee) !== TARGET_NAME) stop('employee name does not match the intended target')
  if (!pe) stop(`PE ${TARGET_PE_ID} was not found`)
  if (String(pe.employeeId) !== TARGET_EMPLOYEE_ID) stop('PE belongs to a different employee')
  if (pe.status !== 'evaluator2-review') stop(`expected evaluator2-review, found ${pe.status}`)
  if (pe.isLeadershipRole !== true) stop('PE is not marked as a leadership role')
  if (!pe.selfRatedAt) stop('self-rating is not submitted')
  if (!pe.supervisorRatedAt) stop('supervisor rating is not submitted')
  if (pe.scoresLockedAt) stop('scores are locked')

  const missingSelfScores = supervisorScoreKeys.filter(
    (key) => !hasValue(pe.scores?.[key]?.self)
  )
  if (missingSelfScores.length) stop(`self-rating scores are missing: ${missingSelfScores.join(', ')}`)

  const missingSelfComments = supervisorScoreKeys.filter(
    (key) => !hasText(pe.factorComments?.[key])
  )
  if (missingSelfComments.length) stop(`self-rating comments are missing: ${missingSelfComments.join(', ')}`)

  const missingSupervisorScores = supervisorScoreKeys.filter(
    (key) => !hasValue(pe.scores?.[key]?.supervisor)
  )
  if (missingSupervisorScores.length !== 1 || missingSupervisorScores[0] !== 'leadership') {
    stop(`expected only leadership supervisor score to be missing; found: ${missingSupervisorScores.join(', ') || 'none'}`)
  }

  const missingSupervisorComments = supervisorScoreKeys.filter(
    (key) => !hasText(pe.supervisorFactorComments?.[key])
  )
  if (missingSupervisorComments.length) {
    stop(`supervisor comments are missing: ${missingSupervisorComments.join(', ')}`)
  }

  const missingSections = requiredSectionKeys.filter((key) => !hasText(pe[key]))
  if (missingSections.length) stop(`supervisor sections are missing: ${missingSections.join(', ')}`)

  if (pe.evaluator2RatedAt || pe.evaluator2RatedBy || pe.evaluator2AgreedWithEvaluator1) {
    stop('Evaluator 2 has already taken a final action')
  }
  if (populatedKeys(pe.evaluator2Scores, evaluatorScoreKeys).length) stop('Evaluator 2 scores exist')
  if (populatedKeys(pe.evaluator2FactorComments, evaluatorScoreKeys, hasText).length) {
    stop('Evaluator 2 comments exist')
  }
  if (hasText(pe.evaluator2OverallComment)) stop('Evaluator 2 overall comment exists')
  if (pe.draftEvaluator2SavedAt) stop('Evaluator 2 has a saved draft timestamp')
  if (populatedKeys(pe.draftEvaluator2Scores, evaluatorScoreKeys).length) stop('Evaluator 2 draft scores exist')
  if (populatedKeys(pe.draftEvaluator2Comments, evaluatorScoreKeys, hasText).length) {
    stop('Evaluator 2 draft comments exist')
  }
  if (hasText(pe.draftEvaluator2OverallComment)) stop('Evaluator 2 draft overall comment exists')

  if (pe.evaluator3RatedAt || pe.evaluator3RatedBy) stop('Evaluator 3 has already taken a final action')

  console.log('Safety checks passed:')
  console.log(JSON.stringify(buildSummary(pe), null, 2))

  if (!APPLY) {
    console.log('\nDRY RUN ONLY: no database changes were made.')
    console.log(`To apply, rerun with: --apply --confirm-pe=${TARGET_PE_ID}`)
    return
  }

  if (CONFIRMATION !== TARGET_PE_ID) {
    stop(`apply mode requires --confirm-pe=${TARGET_PE_ID}`)
  }

  const backupDir = path.join(__dirname, '../../backups/pe-recovery')
  await fs.mkdir(backupDir, { recursive: true })
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupPath = path.join(backupDir, `${TARGET_PE_ID}-${timestamp}.json`)
  await fs.writeFile(backupPath, `${JSON.stringify(pe, null, 2)}\n`, { flag: 'wx' })

  const now = new Date()
  const updated = await PerformanceEvaluation.findOneAndUpdate(
    {
      _id: pe._id,
      __v: pe.__v,
      employeeId: pe.employeeId,
      status: 'evaluator2-review',
      supervisorRatedAt: pe.supervisorRatedAt,
      evaluator2RatedAt: null,
      'scores.leadership.supervisor': null,
    },
    {
      $set: {
        status: 'supervisor-rating',
        supervisorRatedAt: null,
        slaStartSupervisorRating: now,
        slaDueSupervisorRating: calculateSLADueDate(now, 72),
        slaStatusSupervisorRating: 'on-track',
        slaReminderSentSupervisorRating: false,
        slaBreachNotifiedSupervisorRating: false,
        lastReminderSentAtSupervisor: null,
        slaStartEvaluator2: null,
        slaDueEvaluator2: null,
        slaStatusEvaluator2: 'pending',
        slaReminderSentEvaluator2: false,
        slaBreachNotifiedEvaluator2: false,
        lastReminderSentAtEvaluator2: null,
      },
      $inc: { __v: 1 },
    },
    { new: true, runValidators: true }
  ).lean()

  if (!updated) {
    stop('atomic update matched nothing; the PE changed after validation. Backup exists, but the database was not modified')
  }

  if (updated.status !== 'supervisor-rating' || updated.supervisorRatedAt !== null) {
    stop('post-update workflow verification failed')
  }

  const preservedSelfScores = supervisorScoreKeys.every(
    (key) => updated.scores?.[key]?.self === pe.scores?.[key]?.self
  )
  const preservedSupervisorScores = supervisorScoreKeys
    .filter((key) => key !== 'leadership')
    .every((key) => updated.scores?.[key]?.supervisor === pe.scores?.[key]?.supervisor)
  const preservedComments = JSON.stringify(updated.factorComments) === JSON.stringify(pe.factorComments)
    && JSON.stringify(updated.supervisorFactorComments) === JSON.stringify(pe.supervisorFactorComments)
  const preservedSections = requiredSectionKeys.every((key) => updated[key] === pe[key])

  if (!preservedSelfScores || !preservedSupervisorScores || !preservedComments || !preservedSections) {
    stop('post-update data-preservation verification failed; restore from the backup immediately')
  }

  console.log(`\nBackup created: ${backupPath}`)
  console.log('Recovery applied and verified: Deaunne\'s PE is reopened for the supervisor.')
  console.log('All self-rating and existing supervisor rating data was preserved.')
}

main()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect()
  })
