import dotenv from 'dotenv'
import fs from 'fs/promises'
import mongoose from 'mongoose'
import path from 'path'
import { fileURLToPath } from 'url'
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js'
import { calculateSLADueDate } from '../utils/sla.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

dotenv.config({ path: path.join(__dirname, '../../.env') })

const TARGET_PE_ID = '6a695cd399032df9f8b04548'
const TARGET_EMPLOYEE_ID = '6a59cfb61afb478bd0c51f77'
const APPLY = process.argv.includes('--apply')
const CONFIRMATION = process.argv.find((arg) => arg.startsWith('--confirm-pe='))?.split('=')[1]

const evaluatorScoreKeys = [
  'kpi1', 'kpi2', 'kpi3', 'teamKpi', 'leadership', 'qualityOfWork',
  'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations',
  'attendance', 'adherenceCRR',
]

const supervisorScoreKeys = [
  'kpi1', 'teamKpi', 'qualityOfWork', 'accuracy',
  'customerSatisfaction', 'mvvEmbrace', 'humanRelations',
]

const requiredSupervisorCommentKeys = [...supervisorScoreKeys, 'leadership']
const requiredSectionKeys = ['strengths', 'progress', 'mistakes', 'corrections']

const hasValue = (value) => value !== null && value !== undefined && value !== ''
const hasText = (value) => String(value ?? '').trim().length > 0

const populatedKeys = (object, keys, predicate = hasValue) =>
  keys.filter((key) => predicate(object?.[key]))

const stop = (message) => {
  throw new Error(`SAFETY CHECK FAILED: ${message}`)
}

const buildSummary = (pe) => ({
  peId: String(pe._id),
  employeeId: String(pe.employeeId),
  status: pe.status,
  isLeadershipRole: pe.isLeadershipRole,
  supervisorRatedAt: pe.supervisorRatedAt,
  supervisorLeadershipScore: pe.scores?.leadership?.supervisor,
  supervisorLeadershipCommentPresent: hasText(pe.supervisorFactorComments?.leadership),
  evaluator2RatedAt: pe.evaluator2RatedAt,
  evaluator2DraftSavedAt: pe.draftEvaluator2SavedAt,
  evaluator2ScoreKeysWithValues: populatedKeys(pe.evaluator2Scores, evaluatorScoreKeys),
  evaluator2DraftScoreKeysWithValues: populatedKeys(pe.draftEvaluator2Scores, evaluatorScoreKeys),
})

async function main() {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI
  if (!mongoUri) stop('MONGODB_URI or MONGO_URI is not configured')

  await mongoose.connect(mongoUri)

  const pe = await PerformanceEvaluation.findById(TARGET_PE_ID).lean()
  if (!pe) stop(`PE ${TARGET_PE_ID} was not found`)
  if (String(pe.employeeId) !== TARGET_EMPLOYEE_ID) stop('PE belongs to a different employee')
  if (pe.status !== 'evaluator2-review') stop(`expected evaluator2-review, found ${pe.status}`)
  if (pe.isLeadershipRole !== true) stop('PE is not marked as a leadership role')
  if (hasValue(pe.scores?.leadership?.supervisor)) stop('leadership supervisor score is already populated')
  if (!pe.supervisorRatedAt) stop('supervisorRatedAt is already empty')
  if (pe.scoresLockedAt) stop('scores are locked')

  const missingSupervisorScores = supervisorScoreKeys.filter(
    (key) => !hasValue(pe.scores?.[key]?.supervisor)
  )
  if (missingSupervisorScores.length) {
    stop(`other supervisor scores are missing: ${missingSupervisorScores.join(', ')}`)
  }

  const missingSupervisorComments = requiredSupervisorCommentKeys.filter(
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
    stop('atomic update matched nothing; the PE changed after the safety check. Backup was created, but the database was not modified')
  }

  if (updated.status !== 'supervisor-rating' || updated.supervisorRatedAt !== null) {
    stop('post-update verification failed')
  }

  console.log(`\nBackup created: ${backupPath}`)
  console.log('Recovery applied and verified: PE is reopened for the supervisor.')
  console.log('All final scores, comments, and sections were preserved; Leadership remains blank for the supervisor to select.')
}

main()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect()
  })
