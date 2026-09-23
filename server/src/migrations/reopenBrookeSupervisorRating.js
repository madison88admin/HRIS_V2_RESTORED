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

const TARGET_PE_ID = '6a7274e4229fec9e322a8627'
const TARGET_EMPLOYEE_ID = '6a6ff94ebcbb511c1a3a1995'
const TARGET_EMPLOYEE_NAME = 'Brooke Jackson'
const EXPECTED_EVALUATORS = [
  'Tyler Johnston',
  'Byron Edwards',
  'Kendall Lauren Brandau',
]
const EXPECTED_TOTAL_SCORE = 82
const APPLY = process.argv.includes('--apply')
const CONFIRMATION = process.argv.find((arg) => arg.startsWith('--confirm-pe='))?.split('=')[1]

const scoringKeys = [
  'kpi1',
  'teamKpi',
  'qualityOfWork',
  'accuracy',
  'customerSatisfaction',
  'mvvEmbrace',
  'humanRelations',
]
const evaluatorScoreKeys = [...scoringKeys, 'kpi2', 'kpi3', 'leadership', 'attendance', 'adherenceCRR']
const sectionKeys = ['strengths', 'progress', 'mistakes', 'corrections', 'overallComment']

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
].filter(Boolean).join(' ') || user?.personalInfo?.fullName || ''

const assertNoEvaluatorWork = (pe, evaluatorNumber) => {
  const prefix = `evaluator${evaluatorNumber}`
  const title = `Evaluator ${evaluatorNumber}`
  const scoreField = `${prefix}Scores`
  const commentField = `${prefix}FactorComments`
  const overallCommentField = `${prefix}OverallComment`
  const ratedAtField = `${prefix}RatedAt`
  const ratedByField = `${prefix}RatedBy`
  const draftScoresField = `draftEvaluator${evaluatorNumber}Scores`
  const draftCommentsField = `draftEvaluator${evaluatorNumber}Comments`
  const draftOverallCommentField = `draftEvaluator${evaluatorNumber}OverallComment`
  const draftSavedAtField = `draftEvaluator${evaluatorNumber}SavedAt`

  if (pe[ratedAtField] || pe[ratedByField]) stop(`${title} has already submitted`)
  if (populatedKeys(pe[scoreField], evaluatorScoreKeys).length) stop(`${title} scores exist`)
  if (populatedKeys(pe[commentField], evaluatorScoreKeys, hasText).length) stop(`${title} comments exist`)
  if (hasText(pe[overallCommentField])) stop(`${title} overall comment exists`)
  if (pe[draftSavedAtField]) stop(`${title} has a saved draft timestamp`)
  if (populatedKeys(pe[draftScoresField], evaluatorScoreKeys).length) stop(`${title} draft scores exist`)
  if (populatedKeys(pe[draftCommentsField], evaluatorScoreKeys, hasText).length) {
    stop(`${title} draft comments exist`)
  }
  if (hasText(pe[draftOverallCommentField])) stop(`${title} draft overall comment exists`)
}

const withoutWorkflowFields = (document) => {
  const copy = JSON.parse(JSON.stringify(document))
  const allowedChanges = [
    '__v',
    'updatedAt',
    'status',
    'supervisorRatedAt',
    'slaStartSupervisorRating',
    'slaDueSupervisorRating',
    'slaStatusSupervisorRating',
    'slaReminderSentSupervisorRating',
    'slaBreachNotifiedSupervisorRating',
    'lastReminderSentAtSupervisor',
    'slaStartEvaluator2',
    'slaDueEvaluator2',
    'slaStatusEvaluator2',
    'slaReminderSentEvaluator2',
    'slaBreachNotifiedEvaluator2',
    'lastReminderSentAtEvaluator2',
  ]
  allowedChanges.forEach((key) => delete copy[key])
  return copy
}

async function main() {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI
  if (!mongoUri) stop('MONGODB_URI or MONGO_URI is not configured')

  await mongoose.connect(mongoUri)

  const [employee, pe] = await Promise.all([
    User.findById(TARGET_EMPLOYEE_ID).select('personalInfo').lean(),
    PerformanceEvaluation.findById(TARGET_PE_ID).lean(),
  ])

  if (!employee) stop(`employee ${TARGET_EMPLOYEE_ID} was not found`)
  if (buildName(employee) !== TARGET_EMPLOYEE_NAME) stop('employee name does not match Brooke Jackson')
  if (!pe) stop(`PE ${TARGET_PE_ID} was not found`)
  if (String(pe.employeeId) !== TARGET_EMPLOYEE_ID) stop('PE belongs to a different employee')
  if (pe.evaluationType !== '1st-half') stop(`expected 1st-half PE, found ${pe.evaluationType}`)
  if (pe.status !== 'evaluator2-review') stop(`expected evaluator2-review, found ${pe.status}`)
  if (Number(pe.evaluatorCount) !== 3) stop(`expected 3 evaluators, found ${pe.evaluatorCount}`)
  if (pe.isLeadershipRole !== false) stop('expected a non-leadership PE')
  if (pe.totalScore !== EXPECTED_TOTAL_SCORE) stop(`expected total score 82, found ${pe.totalScore}`)
  if (!pe.selfRatedAt) stop('self-rating is not submitted')
  if (!pe.supervisorRatedAt) stop('supervisor rating is not submitted')
  if (pe.scoresLockedAt) stop('scores are locked')
  if (pe.underReviewAt) stop('PE has already entered under-review')

  const evaluatorIds = [pe.evaluator1Id || pe.evaluatorId, pe.evaluator2Id, pe.evaluator3Id]
  if (evaluatorIds.some((id) => !id)) stop('one or more evaluator assignments are missing')
  const evaluators = await User.find({ _id: { $in: evaluatorIds } }).select('personalInfo').lean()
  const namesById = new Map(evaluators.map((user) => [String(user._id), buildName(user)]))
  const actualEvaluators = evaluatorIds.map((id) => namesById.get(String(id)))
  if (JSON.stringify(actualEvaluators) !== JSON.stringify(EXPECTED_EVALUATORS)) {
    stop(`evaluator assignments changed; found ${actualEvaluators.join(', ')}`)
  }

  const missingSelfScores = scoringKeys.filter((key) => !hasValue(pe.scores?.[key]?.self))
  if (missingSelfScores.length) stop(`self-rating scores are missing: ${missingSelfScores.join(', ')}`)
  const missingSelfComments = scoringKeys.filter((key) => !hasText(pe.factorComments?.[key]))
  if (missingSelfComments.length) stop(`self-rating comments are missing: ${missingSelfComments.join(', ')}`)

  const missingSupervisorScores = scoringKeys.filter((key) => !hasValue(pe.scores?.[key]?.supervisor))
  if (missingSupervisorScores.length) {
    stop(`supervisor scores are missing: ${missingSupervisorScores.join(', ')}`)
  }
  const missingSupervisorComments = scoringKeys.filter(
    (key) => !hasText(pe.supervisorFactorComments?.[key])
  )
  if (missingSupervisorComments.length) {
    stop(`supervisor comments are missing: ${missingSupervisorComments.join(', ')}`)
  }
  const missingSections = sectionKeys.filter((key) => !hasText(pe[key]))
  if (missingSections.length) stop(`supervisor sections are missing: ${missingSections.join(', ')}`)

  if (!pe.hrReviewedAt) stop('the existing HR review timestamp is missing')
  if (!hasValue(pe.scores?.adherenceCRR?.hr)) stop('the existing HR CR&R score is missing')
  if (!hasText(pe.hrFactorComments?.adherenceCRR)) stop('the existing HR CR&R comment is missing')

  assertNoEvaluatorWork(pe, 2)
  assertNoEvaluatorWork(pe, 3)
  if (pe.evaluator2AgreedWithEvaluator1 || pe.evaluator2AgreedAt) {
    stop('Evaluator 2 has already agreed with Evaluator 1')
  }

  console.log('Safety checks passed:')
  console.log(JSON.stringify({
    peId: String(pe._id),
    employeeId: String(pe.employeeId),
    employeeName: TARGET_EMPLOYEE_NAME,
    evaluationType: pe.evaluationType,
    status: pe.status,
    totalScore: pe.totalScore,
    evaluators: actualEvaluators,
    selfRatedAt: pe.selfRatedAt,
    supervisorRatedAt: pe.supervisorRatedAt,
    hrReviewedAt: pe.hrReviewedAt,
    downstreamEvaluatorWork: false,
    scoresLockedAt: pe.scoresLockedAt,
  }, null, 2))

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
      evaluationType: '1st-half',
      status: 'evaluator2-review',
      evaluatorCount: 3,
      isLeadershipRole: false,
      totalScore: EXPECTED_TOTAL_SCORE,
      supervisorRatedAt: pe.supervisorRatedAt,
      evaluator2RatedAt: null,
      evaluator3RatedAt: null,
      scoresLockedAt: null,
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
    stop('atomic update matched nothing; the PE changed after validation. Backup exists, but no update was applied')
  }
  if (updated.status !== 'supervisor-rating' || updated.supervisorRatedAt !== null) {
    stop('post-update workflow verification failed')
  }
  if (updated.slaStatusSupervisorRating !== 'on-track' || updated.slaStatusEvaluator2 !== 'pending') {
    stop('post-update SLA verification failed')
  }
  if (JSON.stringify(withoutWorkflowFields(updated)) !== JSON.stringify(withoutWorkflowFields(pe))) {
    stop(`data-preservation verification failed; restore immediately from ${backupPath}`)
  }

  console.log(`\nBackup created: ${backupPath}`)
  console.log('Recovery applied and verified: Brooke Jackson\'s PE is reopened for Tyler Johnston.')
  console.log('All self-rating, supervisor input, HR review data, assignments, and calculated results were preserved.')
}

main()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect()
  })
