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

const TARGETS = [
  {
    name: 'Rowena Espino Espino Cataluña',
    employeeId: '6a6c5d32195513a7b45bd887',
    peId: '6a71989c229fec9e322a53f0',
    expectedLeadershipScore: null,
  },
  {
    name: 'Byron Edwards',
    employeeId: '6a6ff9a3bcbb511c1a3a1ab0',
    peId: '6a7350a9229fec9e322aacfc',
    expectedLeadershipScore: 0,
  },
]

const APPLY = process.argv.includes('--apply')
const CONFIRMATION = process.argv.find((arg) => arg.startsWith('--confirm='))?.split('=')[1]
const REQUIRED_CONFIRMATION = 'ROWENA_AND_BYRON_SELF_RATING'

const selfScoreKeys = [
  'kpi1', 'teamKpi', 'leadership', 'qualityOfWork',
  'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations',
]
const nonLeadershipSelfScoreKeys = selfScoreKeys.filter((key) => key !== 'leadership')
const allScoreKeys = [
  'kpi1', 'kpi2', 'kpi3', 'teamKpi', 'leadership', 'qualityOfWork',
  'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations',
  'attendance', 'adherenceCRR',
]
const validLeadershipScores = [20, 18, 16, 14, 12, 10]

const hasValue = (value) => value !== null && value !== undefined && value !== ''
const hasText = (value) => String(value ?? '').trim().length > 0
const jsonEqual = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null)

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

const buildSelfDraft = (pe) => ({
  scores: Object.fromEntries(selfScoreKeys.map((key) => [
    key,
    key === 'leadership' ? null : pe.scores?.[key]?.self ?? null,
  ])),
  comments: Object.fromEntries(selfScoreKeys.map((key) => [
    key,
    key === 'leadership' ? '' : pe.factorComments?.[key] ?? '',
  ])),
  overallComment: pe.employeeComment ?? '',
})

const validateTarget = (target, employee, pe) => {
  if (!employee) stop(`${target.name}: employee was not found`)
  if (buildName(employee) !== target.name) stop(`${target.name}: employee name does not match`)
  if (!pe) stop(`${target.name}: PE was not found`)
  if (String(pe.employeeId) !== target.employeeId) stop(`${target.name}: PE belongs to a different employee`)
  if (pe.status !== 'supervisor-rating') stop(`${target.name}: expected supervisor-rating, found ${pe.status}`)
  if (pe.isLeadershipRole !== true) stop(`${target.name}: PE is not marked as a leadership role`)
  if (!pe.selfRatedAt) stop(`${target.name}: self-rating is not submitted`)
  if (pe.supervisorRatedAt) stop(`${target.name}: supervisor has already submitted a final rating`)
  if (pe.scoresLockedAt) stop(`${target.name}: scores are locked`)

  const storedLeadershipScore = pe.scores?.leadership?.self ?? null
  if (storedLeadershipScore !== target.expectedLeadershipScore) {
    stop(`${target.name}: expected stored Leadership score ${target.expectedLeadershipScore}, found ${storedLeadershipScore}`)
  }
  if (validLeadershipScores.includes(storedLeadershipScore)) {
    stop(`${target.name}: Leadership score is already valid`)
  }
  if (hasText(pe.factorComments?.leadership)) {
    stop(`${target.name}: Leadership comment is already populated`)
  }

  const missingScores = nonLeadershipSelfScoreKeys.filter(
    (key) => !hasValue(pe.scores?.[key]?.self)
  )
  if (missingScores.length) stop(`${target.name}: other self scores are missing: ${missingScores.join(', ')}`)

  const missingComments = nonLeadershipSelfScoreKeys.filter(
    (key) => !hasText(pe.factorComments?.[key])
  )
  if (missingComments.length) stop(`${target.name}: other self comments are missing: ${missingComments.join(', ')}`)
  if (!hasText(pe.employeeComment)) stop(`${target.name}: overall employee comment is missing`)

  if (populatedKeys(pe.scores, allScoreKeys, (score) => hasValue(score?.supervisor)).length) {
    stop(`${target.name}: final supervisor scores exist`)
  }
  if (populatedKeys(pe.supervisorFactorComments, allScoreKeys, hasText).length) {
    stop(`${target.name}: final supervisor comments exist`)
  }
  if (['strengths', 'progress', 'mistakes', 'corrections', 'overallComment'].some((key) => hasText(pe[key]))) {
    stop(`${target.name}: final supervisor narrative sections exist`)
  }

  const supervisorDraftScoreKeys = populatedKeys(pe.draftSupervisorScores, allScoreKeys)
  const supervisorDraftCommentKeys = populatedKeys(pe.draftSupervisorFactorComments, allScoreKeys, hasText)
  if (supervisorDraftScoreKeys.some((key) => key !== 'adherenceCRR')) {
    stop(`${target.name}: evaluator-entered supervisor draft scores exist`)
  }
  if (supervisorDraftCommentKeys.some((key) => key !== 'adherenceCRR')) {
    stop(`${target.name}: evaluator-entered supervisor draft comments exist`)
  }
  if (Object.values(pe.draftSupervisorSections || {}).some(hasText)) {
    stop(`${target.name}: supervisor draft narrative sections exist`)
  }

  if (!hasValue(pe.scores?.adherenceCRR?.hr) || !hasText(pe.hrFactorComments?.adherenceCRR) || !pe.hrReviewedAt) {
    stop(`${target.name}: submitted HR Adherence rating is incomplete`)
  }
  if (!hasValue(pe.draftSupervisorScores?.adherenceCRR)
    || !hasText(pe.draftSupervisorFactorComments?.adherenceCRR)
    || !pe.draftSupervisorSavedAt) {
    stop(`${target.name}: shared HR Adherence draft is incomplete`)
  }

  if (pe.evaluator2RatedAt || pe.evaluator2RatedBy || pe.evaluator3RatedAt || pe.evaluator3RatedBy) {
    stop(`${target.name}: a secondary evaluator has already taken a final action`)
  }
  if (pe.draftEvaluator2SavedAt || pe.draftEvaluator3SavedAt) {
    stop(`${target.name}: a secondary evaluator draft exists`)
  }
}

const buildSummary = (target, pe) => ({
  employeeName: target.name,
  peId: String(pe._id),
  evaluationType: pe.evaluationType,
  status: pe.status,
  selfRatedAt: pe.selfRatedAt,
  invalidLeadershipScore: pe.scores?.leadership?.self ?? null,
  leadershipCommentPresent: hasText(pe.factorComments?.leadership),
  supervisorRatedAt: pe.supervisorRatedAt,
  supervisorDraftContainsOnlyHrAdherence: true,
  hrAdherenceScore: pe.scores?.adherenceCRR?.hr,
  hrAdherenceCommentPresent: hasText(pe.hrFactorComments?.adherenceCRR),
  scoresLockedAt: pe.scoresLockedAt,
})

async function main() {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI
  if (!mongoUri) stop('MONGODB_URI or MONGO_URI is not configured')

  await mongoose.connect(mongoUri)

  const records = []
  for (const target of TARGETS) {
    const [employee, pe] = await Promise.all([
      User.findById(target.employeeId).select('personalInfo').lean(),
      PerformanceEvaluation.findById(target.peId).lean(),
    ])
    validateTarget(target, employee, pe)
    records.push({ target, pe })
  }

  console.log('Safety checks passed:')
  console.log(JSON.stringify(records.map(({ target, pe }) => buildSummary(target, pe)), null, 2))

  if (!APPLY) {
    console.log('\nDRY RUN ONLY: no database changes were made.')
    console.log(`To apply, rerun with: --apply --confirm=${REQUIRED_CONFIRMATION}`)
    return
  }

  if (CONFIRMATION !== REQUIRED_CONFIRMATION) {
    stop(`apply mode requires --confirm=${REQUIRED_CONFIRMATION}`)
  }

  const backupDir = path.join(__dirname, '../../backups/pe-recovery')
  await fs.mkdir(backupDir, { recursive: true })
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')

  for (const { target, pe } of records) {
    const backupPath = path.join(backupDir, `${target.peId}-${timestamp}.json`)
    await fs.writeFile(backupPath, `${JSON.stringify(pe, null, 2)}\n`, { flag: 'wx' })
  }

  const now = new Date()
  const updatedRecords = []
  for (const { target, pe } of records) {
    const draft = buildSelfDraft(pe)
    const updated = await PerformanceEvaluation.findOneAndUpdate(
      {
        _id: pe._id,
        __v: pe.__v,
        employeeId: pe.employeeId,
        status: 'supervisor-rating',
        selfRatedAt: pe.selfRatedAt,
        supervisorRatedAt: null,
        'scores.leadership.self': target.expectedLeadershipScore,
        'factorComments.leadership': '',
      },
      {
        $set: {
          status: 'self-rating',
          selfRatedAt: null,
          draftSelfScores: draft.scores,
          draftSelfComments: draft.comments,
          draftSelfOverallComment: draft.overallComment,
          draftSelfSavedAt: now,
          slaStartSelfRating: now,
          slaDueSelfRating: calculateSLADueDate(now, 24),
          slaStatusSelfRating: 'on-track',
          slaReminderSentSelfRating: false,
          slaBreachNotifiedSelfRating: false,
          lastReminderSentAtEmployee: null,
          slaStartSupervisorRating: null,
          slaDueSupervisorRating: null,
          slaStatusSupervisorRating: 'pending',
          slaReminderSentSupervisorRating: false,
          slaBreachNotifiedSupervisorRating: false,
          lastReminderSentAtSupervisor: null,
        },
        $inc: { __v: 1 },
      },
      { new: true, runValidators: true }
    ).lean()

    if (!updated) {
      stop(`${target.name}: atomic update matched nothing; restore already-updated records from their backups`)
    }
    updatedRecords.push({ target, before: pe, after: updated })
  }

  for (const { target, before, after } of updatedRecords) {
    if (after.status !== 'self-rating' || after.selfRatedAt !== null) {
      stop(`${target.name}: post-update workflow verification failed`)
    }
    if (!after.draftSelfSavedAt || !hasText(after.draftSelfOverallComment)) {
      stop(`${target.name}: self-rating draft verification failed`)
    }
    if (!nonLeadershipSelfScoreKeys.every(
      (key) => after.draftSelfScores?.[key] === before.scores?.[key]?.self
    )) {
      stop(`${target.name}: existing self scores were not copied into the recovery draft`)
    }
    if (after.draftSelfScores?.leadership !== null || hasText(after.draftSelfComments?.leadership)) {
      stop(`${target.name}: invalid Leadership values leaked into the recovery draft`)
    }
    if (!jsonEqual(after.draftSupervisorScores, before.draftSupervisorScores)
      || !jsonEqual(after.draftSupervisorFactorComments, before.draftSupervisorFactorComments)
      || !jsonEqual(after.draftSupervisorSections, before.draftSupervisorSections)
      || after.scores?.adherenceCRR?.hr !== before.scores?.adherenceCRR?.hr
      || !jsonEqual(after.hrFactorComments, before.hrFactorComments)
      || String(after.hrReviewedAt) !== String(before.hrReviewedAt)) {
      stop(`${target.name}: HR Adherence data-preservation verification failed; restore from backup immediately`)
    }
  }

  console.log(`\nBackups created in: ${backupDir}`)
  console.log('Recovery applied and verified: Rowena and Byron are reopened at Self Rating.')
  console.log('Existing self answers were restored as drafts; Leadership is blank for correction.')
  console.log('HR Adherence final data and shared supervisor drafts were preserved unchanged.')
}

main()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect()
  })
