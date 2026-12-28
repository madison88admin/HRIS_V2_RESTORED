import PerformanceEvaluation from './performanceEvaluation.model.js'
import User, { EMPLOYMENT_COUNTRY_VALUES } from '../auth/user.model.js'
import { logger } from '../../utils/logger.js'
import { paginate } from '../../utils/paginate.js'
import { sendEmail } from '../../utils/email.js'
import { formatDate, formatDateTime } from '../../utils/formatDate.js'
import { createNotification, createNotificationSafe } from '../notifications/notification.service.js'
import { triggerPIP, triggerRegularization } from '../onboarding/onboarding.service.js'
import { withOptimisticRetry } from '../../utils/db.js'
import {
  completeSLA,
  startSelfRatingSLA,
  startSupervisorRatingSLA,
  startEvaluator2SLA,
  startEvaluator3SLA,
  startAcknowledgmentSLA,
  startDiscussionSLA,
  pauseAcknowledgmentSLA
} from '../../utils/sla.js'
import mongoose from 'mongoose'
import { getCreationCycleException } from './peCycleEligibility.service.js'

const buildNotificationEventKey = (type, recordId, suffix = '') => {
  const base = `${type}_${recordId}`
  return suffix ? `${base}_${suffix}` : base
}

const getRefId = (ref) => {
  if (ref == null) return ''
  if (typeof ref === 'object' && ref._id != null) return String(ref._id)
  return String(ref)
}

const computeGrade = (total) => {
  if (total >= 100) return 'S'
  if (total >= 95) return 'A+'
  if (total >= 90) return 'A-'
  if (total >= 85) return 'B+'
  if (total >= 80) return 'B-'
  if (total >= 75) return 'C'
  if (total >= 70) return 'D'
  return 'E'
}

// Check if a position title indicates a leadership role
const isLeadershipPosition = (positionTitle) => {
  if (!positionTitle || typeof positionTitle !== 'string') return false
  
  const normalized = positionTitle.toLowerCase()
  const leadershipKeywords = [
    'supervisor',
    'manager',
    'vice president',
    'systems administrator',
    'director'
  ]
  
  return leadershipKeywords.some(keyword => normalized.includes(keyword))
}

const SCORING_KEYS = [
  'kpi1', 'teamKpi', 'leadership',
  'qualityOfWork', 'accuracy', 'customerSatisfaction',
  'mvvEmbrace', 'adherenceCRR', 'humanRelations'
]
const HR_ONLY_FACTORS = ['adherenceCRR']

// Helper to get scoring keys based on leadership role
export const getScoringKeysForRole = (isLeadershipRole) => {
  return isLeadershipRole 
    ? SCORING_KEYS 
    : SCORING_KEYS.filter(key => key !== 'leadership')
}

export const getEvaluatorScoringKeysForRole = (isLeadershipRole) => {
  const keys = getScoringKeysForRole(isLeadershipRole)
  return keys.filter(key => !HR_ONLY_FACTORS.includes(key))
}

// Employees self-rate every evaluator-rated factor, including the Quality
// factors (qualityOfWork, accuracy, customerSatisfaction) that the supervisor
// also rates. Only HR-only factors (adherenceCRR) are excluded.
export const getSelfScoringKeysForRole = (isLeadershipRole) => {
  return getEvaluatorScoringKeysForRole(isLeadershipRole)
}

/**
 * Resolve whether a PE should carry the Leadership factor for an employee.
 *
 * An explicit isLeadershipRole override on the user wins; otherwise evaluator
 * pool membership (isEvaluator) is treated as leadership for KPI purposes.
 * This lets rank-and-file evaluators (e.g. a coordinator assigned to review a
 * peer) stay evaluators without gaining the Leadership KPI on their own PE.
 *
 * @param {{ isLeadershipRole?: boolean|null, isEvaluator?: boolean }} employee
 * @returns {boolean}
 */
export const resolveLeadershipRole = (employee) => {
  if (employee?.isLeadershipRole != null) {
    return employee.isLeadershipRole === true
  }
  return employee?.isEvaluator === true
}

const hasSubmittedScore = (value) => {
  if (value === undefined || value === null) return false
  if (typeof value === 'string') return value.trim() !== ''
  return true
}

export const assertCompleteFlatScores = (scores, requiredKeys, stageLabel) => {
  const missing = requiredKeys.filter(key => !hasSubmittedScore(scores?.[key]))
  if (missing.length > 0) {
    throw Object.assign(
      new Error(`${stageLabel} cannot proceed. Missing rating score${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`),
      { status: 400 }
    )
  }

  const invalid = requiredKeys.filter(key => !Number.isFinite(Number(scores?.[key])))
  if (invalid.length > 0) {
    throw Object.assign(
      new Error(`${stageLabel} cannot proceed. Invalid rating score${invalid.length > 1 ? 's' : ''}: ${invalid.join(', ')}`),
      { status: 400 }
    )
  }
}

export const assertSubmittedScoresAreSupported = (scores, allowedKeys, stageLabel) => {
  const submittedKeys = Object.keys(scores || {}).filter(key => hasSubmittedScore(scores[key]))
  const unsupported = submittedKeys.filter(key => !allowedKeys.includes(key))
  if (unsupported.length > 0) {
    throw Object.assign(
      new Error(`${stageLabel} contains rating factors that do not apply: ${unsupported.join(', ')}`),
      { status: 400 }
    )
  }

  const invalid = submittedKeys.filter(key => !Number.isFinite(Number(scores[key])))
  if (invalid.length > 0) {
    throw Object.assign(
      new Error(`${stageLabel} contains invalid rating scores: ${invalid.join(', ')}`),
      { status: 400 }
    )
  }
}

const getResolvedScoreMap = (pe) => {
  const resolved = {}
  for (const key of getScoringKeysForRole(pe.isLeadershipRole)) {
    if (Number(pe.evaluatorCount) >= 3 && hasSubmittedScore(pe.evaluator3Scores?.[key])) {
      resolved[key] = pe.evaluator3Scores[key]
    } else if (Number(pe.evaluatorCount) >= 2 && hasSubmittedScore(pe.evaluator2Scores?.[key])) {
      resolved[key] = pe.evaluator2Scores[key]
    } else {
      resolved[key] = pe.scores?.[key]?.hr ?? pe.scores?.[key]?.supervisor
    }
  }
  return resolved
}

const assertResolvedEvaluationComplete = (pe, stageLabel) => {
  const requiredKeys = getScoringKeysForRole(pe.isLeadershipRole)
  const resolved = getResolvedScoreMap(pe)
  assertCompleteFlatScores(resolved, requiredKeys, stageLabel)
  return resolved
}

// Recalculate totalScore and overallRating using multi-evaluator hierarchy:
// evaluator3 values → evaluator2 values → evaluator1 supervisor values (with fallback at each level)
export const recalculatePEScores = (pe) => {
  if (pe?.status === 'administratively-closed') return pe

  const e1 = pe.scores            // evaluator1 scores: { supervisor, hr, self } sub-fields
  const e2 = pe.evaluator2Scores  // evaluator2 flat scores: { kpi1: Number, ... }
  const e3 = pe.evaluator3Scores  // evaluator3 flat scores: { kpi1: Number, ... }

  // Filter SCORING_KEYS based on leadership role
  const scoringKeysToUse = pe.isLeadershipRole 
    ? SCORING_KEYS 
    : SCORING_KEYS.filter(key => key !== 'leadership')

  const total = scoringKeysToUse.reduce((sum, key) => {
    let val
    if (pe.evaluatorCount >= 3 && e3?.[key] != null) {
      val = e3[key]
    } else if (pe.evaluatorCount >= 2 && e2?.[key] != null) {
      val = e2[key]
    } else {
      val = e1?.[key]?.hr ?? e1?.[key]?.supervisor ?? 0
    }
    return sum + Number(val)
  }, 0)

  pe.totalScore    = total
  pe.overallRating = computeGrade(total)
  return pe
}

const getEvaluationTypeLabel = (evaluationType) => {
  if (evaluationType === '1st-month') return '1st Month'
  if (evaluationType === '2nd-month') return '2nd Month'
  if (evaluationType === '3rd-month') return '3rd Month'
  if (evaluationType === '4th-month') return '4th Month'
  if (evaluationType === '5th-month') return '5th Month'
  if (evaluationType === '1st-half') return '1st Half (Jan – Jun)'
  if (evaluationType === '2nd-half') return '2nd Half (Jul – Dec)'
  if (evaluationType === 'annual') return 'Annual'
  return evaluationType ?? 'Performance Evaluation'
}

const getDispositionLabel = (disposition) => {
  if (disposition === 'regularize') return 'For Regularization'
  if (disposition === 'next-pe') return 'Proceed to Next PE'
  if (disposition === 'fail') return 'Fail'
  return 'Pending'
}

// Validate that disposition only contains valid values
const validateDisposition = (disposition) => {
  const validDispositions = [null, undefined, '', 'pass', 'fail', 'next-pe', 'regularize']
  if (disposition == null || disposition === '') return true
  if (validDispositions.includes(disposition)) return true
  
  // If disposition contains descriptive text, treat as invalid
  logger.warn(`Invalid disposition value detected: "${disposition}". Valid values are: ${validDispositions.join(', ')}`)
  return false
}


// ---------------------------------------------------------------------------
// Status Flow Engine — pure functions, no DB calls
// ---------------------------------------------------------------------------

/**
 * Returns the next status in the dynamic workflow for the given evaluatorCount,
 * or null if currentStatus is the terminal status or is unrecognised.
 *
 * @param {string} currentStatus   - The PE's current status string
 * @param {number} evaluatorCount  - Number of assigned evaluators (1, 2, or 3)
 * @returns {string|null}
 */
export function resolveNextStatus(currentStatus, evaluatorCount, classification = 'Regular') {
  // Guard: evaluatorCount must be exactly 1, 2, or 3 — anything else is invalid
  if (evaluatorCount !== 1 && evaluatorCount !== 2 && evaluatorCount !== 3) return null

  // Regular employees include deliberation in their flow
  // Non-Regular employees (Probationary, Contractual, Fixed Term) skip deliberation
  // Treat 'Rank & File' as equivalent to 'Regular' for deliberation flow
  const isRegular = classification === 'Regular' || classification === 'Rank & File'

  // Regular flows (include deliberation)
  const regularFlow1 = ['draft', 'self-rating', 'supervisor-rating', 'under-review', 'deliberation', 'acknowledged', 'completed']
  const regularFlow2 = ['draft', 'self-rating', 'supervisor-rating', 'evaluator2-review', 'under-review', 'deliberation', 'acknowledged', 'completed']
  const regularFlow3 = ['draft', 'self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'deliberation', 'acknowledged', 'completed']

  // Non-Regular flows (skip deliberation - unchanged from old flow)
  const nonRegularFlow1 = ['draft', 'self-rating', 'supervisor-rating', 'under-review', 'acknowledged', 'completed']
  const nonRegularFlow2 = ['draft', 'self-rating', 'supervisor-rating', 'evaluator2-review', 'under-review', 'acknowledged', 'completed']
  const nonRegularFlow3 = ['draft', 'self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'acknowledged', 'completed']

  // Select flow based on classification and evaluator count
  const flow = (() => {
    if (isRegular) {
      return evaluatorCount === 3 ? regularFlow3 : evaluatorCount === 2 ? regularFlow2 : regularFlow1
    } else {
      return evaluatorCount === 3 ? nonRegularFlow3 : evaluatorCount === 2 ? nonRegularFlow2 : nonRegularFlow1
    }
  })()

  const idx = flow.indexOf(currentStatus)
  if (idx === -1 || idx === flow.length - 1) return null
  return flow[idx + 1]
}

/**
 * Validates that a requested status transition is valid. Throws a 409 error if:
 * - The current status is terminal (no next status exists)
 * - The requested status is not the expected next status (backward or skip transition)
 *
 * @param {string} currentStatus   - The PE's current status string
 * @param {string} requestedStatus - The status the caller is requesting to transition to
 * @param {number} evaluatorCount  - Number of assigned evaluators (1, 2, or 3)
 * @param {string} classification  - Employee classification ('Regular', 'Probationary', 'Contractual', 'Fixed Term')
 * @throws {Error} With status: 409 if transition is invalid
 */
export function assertValidTransition(currentStatus, requestedStatus, evaluatorCount, classification = 'Regular') {
  const expectedNext = resolveNextStatus(currentStatus, evaluatorCount, classification)

  if (expectedNext === null) {
    throw Object.assign(
      new Error(`PE is already in terminal status '${currentStatus}'`),
      { status: 409 }
    )
  }

  if (requestedStatus !== expectedNext) {
    // Determine if backward or skip transition for better error message
    const allStatuses = ['draft', 'self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'acknowledged', 'deliberation', 'completed', 'administratively-closed']
    const currentIdx = allStatuses.indexOf(currentStatus)
    const requestedIdx = allStatuses.indexOf(requestedStatus)

    if (requestedIdx <= currentIdx) {
      throw Object.assign(
        new Error(`Backward transition not permitted. Current: '${currentStatus}'.`),
        { status: 409 }
      )
    }

    throw Object.assign(
      new Error(`Invalid transition from '${currentStatus}' to '${requestedStatus}'. Expected next: '${expectedNext}'.`),
      { status: 409 }
    )
  }
}

/**
 * Computes the total score using a cascade fallback: evaluatorN value → evaluator2 value (if 3rd) → evaluator1 supervisor value
 * Sums only the SCORING_KEYS (the 8 factor keys that count toward the total).
 *
 * @param {Object} evaluatorNScores - Scores object from the nth evaluator (evaluator2 or evaluator3)
 * @param {Object} evaluator1Scores - Scores object from evaluator1 (supervisor), with nested {supervisor, hr, self} structure
 * @param {Object} [evaluator2Scores=null] - Scores object from evaluator2 (optional for 3rd evaluator cascade)
 * @param {Boolean} [isLeadershipRole=false] - Whether this is a leadership role PE
 * @returns {Number} The total score (0–100)
 */
export function computeScoreWithFallback(evaluatorNScores, evaluator1Scores, evaluator2Scores = null, isLeadershipRole = false) {
  // Filter SCORING_KEYS based on leadership role
  const scoringKeysToUse = isLeadershipRole 
    ? SCORING_KEYS 
    : SCORING_KEYS.filter(key => key !== 'leadership')

  return scoringKeysToUse.reduce((sum, key) => {
    // Cascade: evaluatorN value → evaluator2 value (if 3rd) → evaluator1 supervisor value
    const val = evaluatorNScores?.[key]
      ?? evaluator2Scores?.[key]
      ?? evaluator1Scores?.[key]?.hr
      ?? evaluator1Scores?.[key]?.supervisor
      ?? 0
    return sum + Number(val)
  }, 0)
}

// ---------------------------------------------------------------------------
// Audit Timestamp Map — maps each status to the field that records when the PE
// entered that status. Used by every service function that advances the status.
// ---------------------------------------------------------------------------

export const STATUS_AUDIT_FIELD = {
  'self-rating':        'selfRatedAt',
  'supervisor-rating':  'supervisorRatedAt',
  'evaluator2-review':  'evaluator2RatedAt',
  'evaluator3-review':  'evaluator3RatedAt',
  'under-review':       'underReviewAt',
  'acknowledged':       'acknowledgedAt',
  'deliberation':       'deliberationStartedAt',
  'completed':          'completedAt',
}

// ---------------------------------------------------------------------------

const ACTIVE_PE_STATUSES = [
  'self-rating',
  'supervisor-rating',
  'evaluator2-review',
  'evaluator3-review',
  'under-review',
  'acknowledged',
  'deliberation',
  'completed',
]

// Only these statuses represent an evaluation that is still in progress.
// Terminal statuses must not prevent the next scheduled evaluation from being
// surfaced by the needs-create workflow.
const IN_PROGRESS_PE_STATUSES = [
  'self-rating',
  'supervisor-rating',
  'evaluator2-review',
  'evaluator3-review',
  'under-review',
  'deliberation',
]

const NEXT_PE_FLOW_BY_CLASSIFICATION = {
  Probationary: ['1st-month', '3rd-month', '5th-month'],
  Contractual: ['1st-month', '2nd-month', '4th-month'],
  'Fixed Term': ['1st-month', '2nd-month', '3rd-month', '4th-month', '5th-month'],
  Regular: ['1st-half', '2nd-half'],
}

const MONTHLY_PE_WINDOWS = {
  '1st-month': { periodDays: 29, dueDays: 30 },
  '2nd-month': { periodDays: 59, dueDays: 60 },
  '3rd-month': { periodDays: 89, dueDays: 90 },
  '4th-month': { periodDays: 119, dueDays: 120 },
  '5th-month': { periodDays: 149, dueDays: 150 },
}

const toValidDate = (value) => {
  if (!value) return null

  let normalized = value
  if (normalized && typeof normalized === 'object' && !(normalized instanceof Date)) {
    if (Object.prototype.hasOwnProperty.call(normalized, '$date')) {
      normalized = normalized.$date
    } else {
      return null
    }
  }

  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

const addDays = (baseDate, days) => {
  const next = new Date(baseDate)
  next.setDate(next.getDate() + days)
  return next
}

const normalizePerformanceClassification = (employee = {}) => {
  const rawValue =
    employee?.classification ??
    employee?.employmentInfo?.classification ??
    employee?.employmentStatus ??
    employee?.status ??
    ''

  const normalized = String(rawValue).trim().toLowerCase()
  if (
    normalized.includes('probation') ||
    normalized.includes('new hire')
  ) return 'Probationary'
  if (
    normalized.includes('contractual') ||
    normalized === 'contract'
  ) return 'Contractual'
  if (
    normalized.includes('fixed-term') ||
    normalized.includes('fixed term')
  ) return 'Fixed Term'
  if (normalized.includes('regular')) return 'Regular'
  return 'Regular'
}

const resolvePEBaseDate = (employee = {}) => {
  return (
    toValidDate(employee?.dateOfEmployment) ||
    toValidDate(employee?.hireDate) ||
    toValidDate(employee?.employmentInfo?.hireDate) ||
    toValidDate(employee?.employmentInfo?.dateOfEmployment) ||
    toValidDate(employee?.employmentInfo?.dateHired) ||
    toValidDate(employee?.employmentInfo?.startDate) ||
    toValidDate(employee?.createdAt)
  )
}

const getNeededEvaluationWindow = (evaluationType, baseDate, referenceDate = new Date()) => {
  if (MONTHLY_PE_WINDOWS[evaluationType]) {
    if (!baseDate) return null
    const { periodDays, dueDays } = MONTHLY_PE_WINDOWS[evaluationType]
    return {
      periodFrom: new Date(baseDate),
      periodTo: addDays(baseDate, periodDays),
      dueAt: addDays(baseDate, dueDays),
      cycleKey: evaluationType,
    }
  }

  const year = referenceDate.getFullYear()
  if (evaluationType === '1st-half') {
    return {
      periodFrom: new Date(year, 0, 1),
      periodTo: new Date(year, 5, 30),
      dueAt: new Date(year, 0, 1),
      cycleKey: `${evaluationType}-${year}`,
    }
  }

  if (evaluationType === '2nd-half') {
    return {
      periodFrom: new Date(year, 6, 1),
      periodTo: new Date(year, 11, 31),
      dueAt: new Date(year, 6, 1),
      cycleKey: `${evaluationType}-${year}`,
    }
  }

  return null
}

const findEvaluationForWindow = (evaluations, evaluationType, window) => {
  if (!Array.isArray(evaluations) || !window) return null

  if (MONTHLY_PE_WINDOWS[evaluationType]) {
    return evaluations.find((evaluation) => evaluation.evaluationType === evaluationType) ?? null
  }

  const targetYear = window.periodFrom.getFullYear()
  return (
    evaluations.find((evaluation) => {
      if (evaluation.evaluationType !== evaluationType) return false
      const evaluationYear = toValidDate(evaluation.periodFrom)?.getFullYear()
      return evaluationYear === targetYear
    }) ?? null
  )
}

const computeDueBy = (nextType, hireDate) => {
  const year = new Date().getFullYear()

  if (nextType === '1st-month' && hireDate) return addDays(new Date(hireDate), 29).toISOString()
  if (nextType === '2nd-month' && hireDate) return addDays(new Date(hireDate), 59).toISOString()
  if (nextType === '3rd-month' && hireDate) return addDays(new Date(hireDate), 89).toISOString()
  if (nextType === '4th-month' && hireDate) return addDays(new Date(hireDate), 119).toISOString()
  if (nextType === '5th-month' && hireDate) return addDays(new Date(hireDate), 149).toISOString()
  if (nextType === '1st-half') return new Date(`${year}-06-30`).toISOString()
  if (nextType === '2nd-half') return new Date(`${year}-12-31`).toISOString()
  if (nextType === 'annual') return new Date(`${year}-12-31`).toISOString()
  return null
}

const getUserDisplayName = (user, fallback = 'User') => {
  const firstName = user?.personalInfo?.firstName ?? ''
  const lastName = user?.personalInfo?.lastName ?? ''
  const composed = `${firstName} ${lastName}`.trim()
  if (composed) return composed

  const fullName = user?.personalInfo?.fullName
  const normalizedFullName = typeof fullName === 'string' ? fullName.trim() : ''
  const placeholderNames = ['hr', 'admin', 'super admin', 'super-admin', 'system administrator', 'protected']
  if (normalizedFullName && !placeholderNames.includes(normalizedFullName.toLowerCase())) return normalizedFullName

  const positionTitle = typeof user?.positionTitle === 'string' ? user.positionTitle.trim() : ''
  if (positionTitle) return positionTitle

  return user?.email ?? fallback
}

const getAbsoluteAppUrl = (pathOrUrl) => {
  if (!pathOrUrl) return process.env.FRONTEND_URL || ''
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl
  const baseUrl = String(process.env.FRONTEND_URL || '').replace(/\/+$/, '')
  const path = String(pathOrUrl).startsWith('/') ? pathOrUrl : `/${pathOrUrl}`
  return `${baseUrl}${path}`
}

const getEvaluationPeriodLabel = (pe) => {
  if (!pe?.periodFrom || !pe?.periodTo) return 'Period not specified'
  return `${formatDate(pe.periodFrom, 'MMM d, yyyy')} — ${formatDate(pe.periodTo, 'MMM d, yyyy')}`
}

const getEvaluationContext = (pe, employee, { role = null, action = null, deadline = null } = {}) => ({
  employeeName: getUserDisplayName(employee, 'Employee'),
  evaluationType: getEvaluationTypeLabel(pe?.evaluationType),
  period: getEvaluationPeriodLabel(pe),
  role,
  action,
  deadline: deadline ? formatDateTime(deadline) : null,
})

const getDiscussionScheduledByName = (discussionScheduledBy, fallbackUser = null) => {
  if (!discussionScheduledBy) return getUserDisplayName(fallbackUser, 'HR')
  return getUserDisplayName(discussionScheduledBy, 'HR')
}

const hasAdminOrHrRole = (user) => {
  const normalizedRole = String(user?.role ?? '').trim().toLowerCase()
  const normalizedRoles = Array.isArray(user?.roles)
    ? user.roles.map((role) => String(role ?? '').trim().toLowerCase())
    : []

  return ['admin', 'super-admin', 'hr'].includes(normalizedRole) ||
    normalizedRoles.some((role) => ['admin', 'super-admin', 'hr'].includes(role))
}

const getUserEmail = (user) => {
  if (hasAdminOrHrRole(user)) {
    return (
      user?.contactInfo?.companyEmail ||
      user?.email ||
      user?.contactInfo?.personalEmail ||
      null
    )
  }

  return (
    user?.email ||
    user?.contactInfo?.companyEmail ||
    user?.contactInfo?.personalEmail ||
    null
  )
}

const getPerformanceLinkForUser = (user) => (
  hasAdminOrHrRole(user) ? '/admin/performance' : '/employee/performance'
)

const getPrimaryEvaluatorId = (pe) => pe?.evaluator1Id || pe?.evaluatorId || null

const getAssignedEvaluatorIds = (pe) => {
  return [pe?.evaluator1Id || pe?.evaluatorId, pe?.evaluator2Id, pe?.evaluator3Id]
    .filter(Boolean)
}

const haveAllEvaluatorRatings = (pe) => {
  const evaluatorCount = Number(pe?.evaluatorCount) || getAssignedEvaluatorIds(pe).length || 1

  if (evaluatorCount === 1) return pe?.supervisorRatedAt != null
  if (evaluatorCount === 2) {
    return pe?.supervisorRatedAt != null && pe?.evaluator2RatedAt != null
  }
  if (evaluatorCount === 3) {
    return pe?.supervisorRatedAt != null &&
      pe?.evaluator2RatedAt != null &&
      pe?.evaluator3RatedAt != null
  }

  return false
}

const getEvaluatorRoleForPe = (pe, userId) => {
  const normalizedUserId = String(userId ?? '')
  if (String(pe?.evaluator1Id || pe?.evaluatorId || '') === normalizedUserId) return 'Evaluator 1'
  if (String(pe?.evaluator2Id || '') === normalizedUserId) return 'Evaluator 2'
  if (String(pe?.evaluator3Id || '') === normalizedUserId) return 'Evaluator 3'
  return 'Evaluator'
}

const getEvaluatorContext = async (pe) => {
  const evaluatorIds = getAssignedEvaluatorIds(pe)
  const evaluators = await User.find({ _id: { $in: evaluatorIds } })
    .select('personalInfo email contactInfo role')
    .lean()
  const usersById = new Map(evaluators.map((evaluator) => [String(evaluator._id), evaluator]))

  return evaluatorIds.map((evaluatorId) => {
    const evaluator = usersById.get(String(evaluatorId))
    return {
      id: String(evaluatorId),
      name: getUserDisplayName(evaluator, 'Evaluator'),
      role: getEvaluatorRoleForPe(pe, evaluatorId),
    }
  })
}

const resolveNextSupervisorStatus = (pe) => {
  if (!pe) return 'under-review'
  const count = Number(pe.evaluatorCount) || getAssignedEvaluatorIds(pe).length || 1
  if (count === 1) return 'under-review'
  return 'evaluator2-review'
}

const computeActiveTotal = (pe) => {
  // Filter SCORING_KEYS based on leadership role
  const scoringKeysToUse = pe?.isLeadershipRole 
    ? SCORING_KEYS 
    : SCORING_KEYS.filter(key => key !== 'leadership')
  
  return scoringKeysToUse.reduce((sum, factor) => {
    const score = Number(pe?.scores?.[factor]?.hr ?? pe?.scores?.[factor]?.supervisor ?? 0)
    return sum + (Number.isFinite(score) ? score : 0)
  }, 0)
}

const buildSimpleEmailHtml = ({ title, message, buttonLabel, buttonLink }) => `
  <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
    <h2 style="color:#1a3a5c">${title}</h2>
    <p style="color:#4b5563;line-height:1.6">${message}</p>
    ${buttonLink ? `<a href="${getAbsoluteAppUrl(buttonLink)}" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">${buttonLabel ?? 'Open Performance Module'}</a>` : ''}
    <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
  </div>
`

const notifyUsersWithEmail = async ({
  users = [],
  notificationType,
  title,
  message,
  link,
  eventKeyPrefix,
  emailSubject,
  emailHtml,
}) => {
  await Promise.allSettled(
    users.map(async (user) => {
      const userId = user?._id
      if (!userId) return null

      await createNotificationSafe({
        userId,
        type: notificationType,
        title,
        message,
        link: typeof link === 'function' ? link(user) : link,
        eventKey: `${eventKeyPrefix}_${userId}`,
      })

      const email = getUserEmail(user)
      if (!email) return null

      await sendEmail({
        to: email,
        subject: emailSubject,
        html: typeof emailHtml === 'function' ? emailHtml(user) : emailHtml,
      })

      return null
    })
  )
}

/**
 * Returns the HR creator of the PE + all super-admins as notification recipients.
 * Replaces broad User.find({ role: { $in: ['admin','super-admin','hr'] } }) queries
 * to avoid flooding every admin with emails/notifications.
 */
const getAdminRecipients = async (pe) => {
  const superAdmins = await User.find({ role: 'super-admin' })
    .select('_id email personalInfo contactInfo role')
    .lean()

  if (!pe?.createdBy) return superAdmins

  const creator = await User.findById(pe.createdBy)
    .select('_id email personalInfo contactInfo role')
    .lean()

  if (!creator) return superAdmins

  const superAdminIds = new Set(superAdmins.map((u) => String(u._id)))
  if (superAdminIds.has(String(creator._id))) return superAdmins
  return [creator, ...superAdmins]
}

const notifyEvaluatorOverride = async (pe, submittingUserId, newScores, previousScores) => {
  try {
    if (!newScores || Object.keys(newScores).length === 0) return

    // Determine who is submitting and identify changed factors
    const isEvaluator2 = pe.evaluator2Id && String(pe.evaluator2Id) === String(submittingUserId)
    const isEvaluator3 = pe.evaluator3Id && String(pe.evaluator3Id) === String(submittingUserId)

    // Identify which factors changed
    const changedFactors = []
    const scoringKeys = getScoringKeysForRole(pe.isLeadershipRole)
    scoringKeys.forEach(key => {
      if (newScores[key] !== undefined && newScores[key] !== previousScores?.[key]) {
        changedFactors.push({
          factor: key,
          oldScore: previousScores?.[key] ?? '—',
          newScore: newScores[key]
        })
      }
    })

    if (changedFactors.length === 0) return

    // Determine recipients: previous evaluators + HR Admin
    const recipients = []
    const recipientIds = new Set()

    // Always notify Evaluator 1
    if (pe.evaluator1Id && !recipientIds.has(String(pe.evaluator1Id))) {
      const evaluator1 = await User.findById(pe.evaluator1Id)
        .select('_id email personalInfo contactInfo role')
        .lean()
      if (evaluator1) {
        recipients.push(evaluator1)
        recipientIds.add(String(evaluator1._id))
      }
    }

    // If Evaluator 3 is submitting, also notify Evaluator 2
    if (isEvaluator3 && pe.evaluator2Id && !recipientIds.has(String(pe.evaluator2Id))) {
      const evaluator2 = await User.findById(pe.evaluator2Id)
        .select('_id email personalInfo contactInfo role')
        .lean()
      if (evaluator2) {
        recipients.push(evaluator2)
        recipientIds.add(String(evaluator2._id))
      }
    }

    // Add all HR Admin users
    const admins = await getAdminRecipients(pe)
    admins.forEach(admin => {
      if (!recipientIds.has(String(admin._id))) {
        recipients.push(admin)
        recipientIds.add(String(admin._id))
      }
    })

    // Get submitter and employee info
    const submitter = await User.findById(submittingUserId)
      .select('personalInfo email role')
      .lean()
    const employee = await User.findById(pe.employeeId)
      .select('personalInfo')
      .lean()

    const submitterName = getUserDisplayName(submitter, 'Evaluator')
    const employeeName = getUserDisplayName(employee, 'Employee')
    const evaluationType = getEvaluationTypeLabel(pe.evaluationType)

    // Build email with changed factors table
    const factorRows = changedFactors
      .map(cf => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:left">${cf.factor}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center">${cf.oldScore}</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;font-weight:bold;color:#059669">${cf.newScore}</td>
        </tr>
      `)
      .join('')

    const emailHtml = (recipient) => `
      <div style="font-family:sans-serif;max-width:620px;margin:0 auto;padding:32px 24px">
        <h2 style="color:#1a3a5c">Performance Evaluation Score Override</h2>
        <p style="color:#4b5563;line-height:1.6">
          ${submitterName} has overridden evaluation scores for ${employeeName}'s ${evaluationType} evaluation.
        </p>
        <table style="width:100%;border-collapse:collapse;margin:20px 0;background:#f9fafb;border:1px solid #e5e7eb">
          <thead>
            <tr style="background:#f3f4f6">
              <th style="padding:12px;text-align:left;color:#1f2937;font-weight:600">Factor</th>
              <th style="padding:12px;text-align:center;color:#1f2937;font-weight:600">Previous Score</th>
              <th style="padding:12px;text-align:center;color:#1f2937;font-weight:600">New Score</th>
            </tr>
          </thead>
          <tbody>
            ${factorRows}
          </tbody>
        </table>
        <p style="color:#4b5563;line-height:1.6">
          Please review the updated evaluation and contact HR if you have questions.
        </p>
        <a href="${getAbsoluteAppUrl(getPerformanceLinkForUser(recipient))}" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">View Evaluation</a>
        <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
      </div>
    `

    // Send in-app notifications to all recipients
    await Promise.allSettled(
      recipients.map(async (recipient) => {
        try {
          await createNotificationSafe({
            userId: recipient._id,
            type: 'pe_evaluator_override',
            title: 'Evaluation score updated',
            message: `The evaluation score for ${employeeName} has been revised by a subsequent evaluator.`,
             link: getPerformanceLinkForUser(recipient),
            eventKey: `${buildNotificationEventKey('pe_evaluator_override', pe._id)}_${recipient._id}`,
          })
        } catch (notifErr) {
          logger.error(
            `PE evaluator override notification failed for PE ${pe._id}, recipient ${recipient._id} — ${notifErr.message}`
          )
        }
      })
    )

    // Send emails to all recipients with await for 5-minute SLA
    for (const recipient of recipients) {
      const email = getUserEmail(recipient)
      if (email) {
        try {
          await sendEmail({
            to: email,
            subject: `[PE] Score Override Notification — ${employeeName}`,
             html: emailHtml(recipient)
          })
        } catch (emailErr) {
          logger.error(
            `PE evaluator override email failed for PE ${pe._id}, recipient ${recipient._id}, notification type: pe_evaluator_override — ${emailErr.message}`
          )
        }
      }
    }

    logger.info(
      `PE override notification sent for PE ${pe._id}: submitter ${submittingUserId}, ${changedFactors.length} factors changed`
    )
  } catch (error) {
    logger.error(`notifyEvaluatorOverride error for PE ${pe._id}: ${error.message}`)
  }
}

export const notifyUnderReview = async (pe) => {
  try {
    const employee = await User.findById(pe.employeeId)
      .select('personalInfo email contactInfo role')
      .lean()

    if (!employee?._id) return

    // Regular/Rank & File employees should NOT be notified at under-review
    // They need to wait for deliberation before acknowledging
    const isRegular = pe.classification === 'Regular' || pe.classification === 'Rank & File'
    if (isRegular) return

    // Under-review is only actionable for the employee after every assigned
    // evaluator and HR have completed their parts. Evaluator 2/3 submissions
    // can set the PE status early, before HR records adherenceCRR; do not send
    // an acknowledgment email during that intermediate state.
    if (!haveAllEvaluatorRatings(pe) || pe.scores?.adherenceCRR?.hr == null) return

    // Start the employee-facing acknowledgment SLA exactly when the employee
    // becomes eligible to review/acknowledge. Do not restart an existing timer
    // when this helper is reached by a later transition or retry.
    if (!pe.slaStartAcknowledgment && !pe.acknowledgedAt) {
      startAcknowledgmentSLA(pe)
      if (pe.discussionRequestedAt && !pe.discussionDoneAt) {
        pauseAcknowledgmentSLA(pe)
      }
      if (typeof pe.save === 'function') await pe.save()
    }

    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
    const periodLabel = getEvaluationPeriodLabel(pe)

    await notifyUsersWithEmail({
      users: [employee],
      notificationType: 'pe_under_review',
      title: `Your ${evaluationTypeLabel} evaluation is ready for acknowledgment`,
      message: `Your ${evaluationTypeLabel} evaluation for ${periodLabel} is ready for your review and acknowledgment. You may request a discussion if you need clarification before acknowledging.`,
       link: '/employee/performance',
      eventKeyPrefix: buildNotificationEventKey('pe_under_review', pe._id, `employee_${pe.employeeId}`),
      emailSubject: `Action required: Acknowledge your ${evaluationTypeLabel} evaluation`,
      emailHtml: (user) => buildSimpleEmailHtml({
        title: `Your ${evaluationTypeLabel} evaluation is ready`,
        message: `Hi ${getUserDisplayName(user, 'Employee')},<br/><br/>Your <strong>${evaluationTypeLabel}</strong> evaluation for <strong>${periodLabel}</strong> is ready for your review and acknowledgment. If you need clarification, you may request a discussion before acknowledging.`,
        buttonLabel: 'View Evaluation',
         buttonLink: '/employee/performance',
      }),
    })
  } catch (error) {
    logger.error(`notifyUnderReview error for PE ${pe._id}: ${error.message}`)
  }
}

const deriveThresholdResult = (
  totalScore,
  classification,
  evaluationType
) => {
  const cl = (classification ?? '').toLowerCase()
  const isSupervisorOrManager =
    cl.includes('supervisor') || cl.includes('manager')

  // Compute grade from total score
  const grade = computeGrade(totalScore)
  
  // Fail only if grade is E OR score is 69 or below
  const failed = grade === 'E' || totalScore <= 69
  const isFinalPE = evaluationType === '5th-month'

  if (failed) {
    return { passed: false, failThreshold: 69, disposition: 'fail' }
  }

  return {
    passed: true,
    failThreshold: 69,
    disposition: isFinalPE ? 'regularize' : 'next-pe',
  }
}

const meetsStandardPass = (rating, classification) => {
  const cl = (classification ?? '').toLowerCase()
  if (cl.includes('supervisor') || cl.includes('manager')) {
    return ['S', 'A+', 'A-'].includes(rating)
  }
  return ['S', 'A+', 'A-', 'B+', 'B-'].includes(rating)
}


const suggestDisposition = (rating, evalType) => {
  if (rating === 'E') return 'fail'
  if (['C', 'D'].includes(rating)) return 'next-pe'
  if (evalType === '5th-month' && ['S', 'A+', 'A-', 'B+', 'B-'].includes(rating))
    return 'regularize'
  if (evalType === 'annual') return null
  return 'next-pe'
}

const sendFailDispositionNotifications = (pe) => {
  if (!pe || pe.disposition !== 'fail' || !pe.employeeId) return

  Promise.resolve()
    .then(async () => {
      const employee = await User.findById(pe.employeeId)
        .select('personalInfo email')
        .lean()
      const employeeName = getUserDisplayName(employee, 'Employee')
      const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
      const periodLabel = getEvaluationPeriodLabel(pe)

      if (employee?.email) {
        await sendEmail({
          to: employee.email,
          subject: `Action required: ${employeeName} — ${evaluationTypeLabel} evaluation requires attention`,
          html: `
            <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
              <h2 style="color:#1a3a5c">Performance Evaluation Rejected — Action Required</h2>
              <p style="color:#4b5563;line-height:1.6">Dear ${employeeName},</p>
              <p style="color:#4b5563;line-height:1.6">Your performance evaluation result requires your attention.</p>
              <p style="color:#4b5563;line-height:1.6"><strong>Evaluation Type:</strong> ${evaluationTypeLabel}</p>
              <p style="color:#4b5563;line-height:1.6"><strong>Period:</strong> ${periodLabel}</p>
              <p style="color:#4b5563;line-height:1.6"><strong>Disposition:</strong> ${getDispositionLabel(pe.disposition)}</p>
              <p style="color:#4b5563;line-height:1.6">Please contact HR for next steps.</p>
              <a href="${getAbsoluteAppUrl('/employee/performance')}" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Performance Module</a>
              <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
            </div>
          `,
        })
      }

      // In-app notification to employee (pe_rejected — 20/20 signal coverage)
      await createNotificationSafe({
        userId: pe.employeeId,
        type: 'pe_rejected',
        title: 'Performance evaluation — action required',
        message: `Your ${evaluationTypeLabel} performance evaluation requires attention. Please contact HR for next steps.`,
        link: '/employee/performance',
        eventKey: buildNotificationEventKey('pe_rejected', pe._id, 'employee'),
      })

      const recipients = await getAdminRecipients(pe)

      await Promise.allSettled(
        recipients.map((recipient) =>
          createNotificationSafe({
            userId: recipient._id,
            type: 'pe_failed',
            title: 'Employee evaluation failed',
            message: `${employeeName}'s ${evaluationTypeLabel} performance evaluation has been marked as failed.`,
            link: '/admin/performance',
            eventKey: buildNotificationEventKey('pe_failed', pe._id, `admin_${recipient._id}`)
          })
        )
      )
    })
    .catch(err =>
      logger.error(`PE fail notification error: ${err.message}`)
    )
}

export const createPerformanceEvaluation = async (data) => {
  try {
    const {
      employeeId,
      evaluatorId,
      evaluator1Id,
      evaluator2Id,
      evaluator3Id,
      evaluatorCount,
      evaluationType,
      periodFrom,
      periodTo,
      adminId,
    } = data

    // Parse date inputs as local dates (not UTC) and accept strings, Date objects, or BSON date wrappers.
    const parseLocalDateString = (dateInput) => {
      if (!dateInput) return new Date(NaN)

      const rawValue = dateInput && typeof dateInput === 'object' && dateInput['$date']
        ? dateInput['$date']
        : dateInput

      if (rawValue instanceof Date) {
        return new Date(
          rawValue.getFullYear(),
          rawValue.getMonth(),
          rawValue.getDate()
        )
      }

      if (typeof rawValue === 'string') {
        const trimmedValue = rawValue.trim()
        const isoDateMatch = trimmedValue.match(/^(\d{4})-(\d{2})-(\d{2})$/)

        if (isoDateMatch) {
          const [, year, month, day] = isoDateMatch
          return new Date(Number(year), Number(month) - 1, Number(day))
        }

        const parsedDate = new Date(trimmedValue)
        if (!Number.isNaN(parsedDate.getTime())) {
          return new Date(
            parsedDate.getFullYear(),
            parsedDate.getMonth(),
            parsedDate.getDate()
          )
        }
      }

      const fallbackDate = new Date(rawValue)
      if (!Number.isNaN(fallbackDate.getTime())) {
        return new Date(
          fallbackDate.getFullYear(),
          fallbackDate.getMonth(),
          fallbackDate.getDate()
        )
      }

      return new Date(NaN)
    }

    const normalizedPeriodFrom = parseLocalDateString(periodFrom)
    const normalizedPeriodTo = parseLocalDateString(periodTo)

    if (
      Number.isNaN(normalizedPeriodFrom.getTime()) ||
      Number.isNaN(normalizedPeriodTo.getTime())
    ) {
      throw Object.assign(
        new Error('Invalid evaluation period dates'),
        { status: 400 }
      )
    }

    if (normalizedPeriodFrom >= normalizedPeriodTo) {
      throw Object.assign(
        new Error('periodFrom must be earlier than periodTo'),
        { status: 400 }
      )
    }

    const employee = await User.findOne({
      _id: employeeId,
      $or: [
        { role: 'employee' },
        { isFormerEmployee: true }
      ]
    }).select(
      'personalInfo email employmentType employmentStatus classification employmentInfo.classification isActive terminatedAt dateOfEmployment evaluatorAssignment employmentInfo.directSupervisor positionTitle isEvaluator'
    ).lean()

    if (!employee)
      throw Object.assign(
        new Error('Employee not found'), { status: 404 }
      )

    if (employee.terminatedAt) {
      throw Object.assign(
        new Error('Cannot create Performance Evaluation for a terminated employee'),
        { status: 400 }
      )
    }

    // Detect leadership role: explicit per-user override wins, otherwise the
    // evaluator pool membership is treated as leadership/managerial for KPI
    const isLeadershipRole = resolveLeadershipRole(employee)

    // Auto-populate evaluators from employee's evaluatorAssignment if not provided
    const assignment = employee.evaluatorAssignment || {}
    const autoEvaluator1Id = assignment.slot1 || null
    const autoEvaluator2Id = assignment.slot2 || null
    const autoEvaluator3Id = assignment.slot3 || null

    // Use auto-populated values if not explicitly provided
    const finalEvaluator1Id = evaluator1Id || evaluatorId || autoEvaluator1Id
    const finalEvaluator2Id = evaluator2Id || autoEvaluator2Id
    const finalEvaluator3Id = evaluator3Id || autoEvaluator3Id

    // Fallback to direct supervisor if slot1 is empty
    let fallbackEvaluatorId = null
    if (!finalEvaluator1Id && employee.employmentInfo?.directSupervisor) {
      fallbackEvaluatorId = employee.employmentInfo.directSupervisor
    }

    const primaryEvaluatorId = finalEvaluator1Id || fallbackEvaluatorId

    // Update the variables used in validation
    const assignedEvaluators = [primaryEvaluatorId, finalEvaluator2Id, finalEvaluator3Id].filter(Boolean)
    const normalizedEvaluatorCount = Number(evaluatorCount) || assignedEvaluators.length || 1

    // Change 1: Validate evaluator1Id is present (Requirement 1.10)
    if (!primaryEvaluatorId) {
      throw Object.assign(
        new Error('evaluator1Id is required. Please assign evaluators in the Evaluator Assignments page or provide a direct supervisor.'),
        { status: 400 }
      )
    }

    // Guard: every provided evaluator ID must be a valid MongoDB ObjectId.
    // Rejects corrupted values (e.g. the literal string "null") that would otherwise
    // be stored as truthy and treated as an assigned evaluator.
    const evaluatorSlots = [
      ['evaluator1Id', primaryEvaluatorId],
      ['evaluator2Id', finalEvaluator2Id],
      ['evaluator3Id', finalEvaluator3Id],
    ]
    for (const [slotName, slotValue] of evaluatorSlots) {
      if (slotValue && !mongoose.Types.ObjectId.isValid(slotValue)) {
        throw Object.assign(
          new Error(`${slotName} must be a valid evaluator ID. Received: ${JSON.stringify(slotValue)}`),
          { status: 400 }
        )
      }
    }

    // Change 3a: Validate evaluatorCount range (1–3) — must come before count-match check
    if (normalizedEvaluatorCount < 1 || normalizedEvaluatorCount > 3) {
      throw Object.assign(
        new Error('evaluatorCount must be between 1 and 3.'),
        { status: 400 }
      )
    }

    // Change 3b: Validate evaluatorCount matches the number of non-null evaluator IDs provided (Requirement 1.2)
    const providedEvaluatorCount = [primaryEvaluatorId, finalEvaluator2Id, finalEvaluator3Id].filter(Boolean).length
    if (normalizedEvaluatorCount !== providedEvaluatorCount) {
      throw Object.assign(
        new Error(`evaluatorCount (${normalizedEvaluatorCount}) does not match the number of evaluators provided (${providedEvaluatorCount}).`),
        { status: 400 }
      )
    }

    // Change 2: Validate all provided evaluator IDs are distinct (Requirement 1.11)
    const evaluatorIdList = [primaryEvaluatorId, finalEvaluator2Id, finalEvaluator3Id].filter(Boolean).map(String)
    const uniqueIds = new Set(evaluatorIdList)
    if (uniqueIds.size !== evaluatorIdList.length) {
      throw Object.assign(
        new Error('evaluator1Id, evaluator2Id, and evaluator3Id must all be distinct.'),
        { status: 400 }
      )
    }

    const activeOffboarding = await (await import('../offboarding/offboarding.model.js')).default.findOne({
      employeeId,
      status: { $nin: ['completed'] }
    }).lean();
    if (activeOffboarding) {
      throw Object.assign(
        new Error('Cannot create Performance Evaluation for an employee with active offboarding'),
        { status: 400 }
      );
    }


    const existingBlockingPE = await PerformanceEvaluation.findOne({
      employeeId,
      status: { $in: ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'deliberation'] },
    }).lean()

    if (existingBlockingPE) {
      throw Object.assign(
        new Error(
          'Cannot create a new Performance Evaluation while another evaluation is still active'
        ),
        { status: 409 }
      )
    }

    if (evaluationType === 'annual') {
      const fiscalYear = normalizedPeriodFrom.getUTCFullYear()
      const fiscalYearStart = new Date(Date.UTC(fiscalYear, 0, 1, 0, 0, 0, 0))
      const fiscalYearEnd = new Date(Date.UTC(fiscalYear, 11, 31, 23, 59, 59, 999))

      const existingAnnualPE = await PerformanceEvaluation.findOne({
        employeeId,
        evaluationType: 'annual',
        periodFrom: { $lte: fiscalYearEnd },
        periodTo: { $gte: fiscalYearStart },
      }).lean()

      if (existingAnnualPE) {
        throw Object.assign(
          new Error(
            `An annual Performance Evaluation already exists for fiscal year ${fiscalYear}`
          ),
          { status: 409 }
        )
      }
    }

    const overlappingPE = await PerformanceEvaluation.findOne({
      employeeId,
      status: { $nin: ['completed', 'acknowledged', 'administratively-closed'] },
      periodFrom: { $lt: normalizedPeriodTo },
      periodTo: { $gt: normalizedPeriodFrom },
    }).lean()

    if (overlappingPE) {
      throw Object.assign(
        new Error('Evaluation period overlaps with an existing active Performance Evaluation'),
        { status: 400 }
      )
    }

    // Duplicate PE prevention: check for ANY PE of same type (regardless of status)
    const existingPE = await PerformanceEvaluation.findOne({
      employeeId,
      evaluationType,
    }).lean()

    if (existingPE)
      throw Object.assign(
        new Error(
          `An evaluation of type '${evaluationType}' already exists for this employee`
        ),
        { status: 409 }
      )

    // Classification-type validation: enforce PE type eligibility by employee classification
    const classification = employee.classification ?? employee.employmentInfo?.classification ?? 'Regular'
    const ALLOWED_TYPES = {
      Probationary: ['1st-month', '3rd-month', '5th-month'],
      Contractual:  ['1st-month', '2nd-month', '3rd-month', '4th-month', '5th-month'],
      'Fixed Term': ['1st-month', '2nd-month', '3rd-month', '4th-month', '5th-month'],
      Regular:      ['1st-half',  '2nd-half'],
    }

    const allowedForClass = ALLOWED_TYPES[classification] ?? ALLOWED_TYPES.Regular

    const cycleException = !allowedForClass.includes(evaluationType)
      ? await getCreationCycleException(mongoose.connection.db, employee, evaluationType, normalizedPeriodFrom, normalizedPeriodTo)
      : null
    if (!allowedForClass.includes(evaluationType) && !cycleException) {
      const labels = {
        Probationary: '1st Month, 3rd Month, 5th Month',
        Contractual:  '1st Month, 2nd Month, 3rd Month, 4th Month, 5th Month',
        'Fixed Term': '1st Month, 2nd Month, 3rd Month, 4th Month, 5th Month',
        Regular:      '1st Half (Jan–Jun), 2nd Half (Jul–Dec)',
      }
      throw Object.assign(
        new Error(
          `${classification} employees can only have: ${labels[classification] ?? allowedForClass.join(', ')} evaluations`
        ),
        { status: 400 }
      )
    }

    // Validate that probationary/contractual/fixed-term evaluations start after hired date
    if ((classification === 'Probationary' || classification === 'Contractual' || classification === 'Fixed Term') && employee.dateOfEmployment) {
      const rawHiredDate = employee.dateOfEmployment && typeof employee.dateOfEmployment === 'object' && employee.dateOfEmployment['$date']
        ? employee.dateOfEmployment['$date']
        : employee.dateOfEmployment;
      
      // Parse hired date the same way as period dates (as local date)
      const hiredDateObj = new Date(rawHiredDate);
      const hiredDateStr = `${hiredDateObj.getUTCFullYear()}-${String(hiredDateObj.getUTCMonth() + 1).padStart(2, '0')}-${String(hiredDateObj.getUTCDate()).padStart(2, '0')}`;
      const normalizedHiredDate = parseLocalDateString(hiredDateStr);
      
      if (normalizedPeriodFrom < normalizedHiredDate) {
        throw Object.assign(
          new Error('Evaluation period must start on or after the employee\'s hired date'),
          { status: 400 }
        )
      }
    }

    const calculateDueDate = () => {
      if (cycleException) return new Date(`${cycleException.validTo}T00:00:00.000Z`)
      const rawDate = employee.dateOfEmployment;
      const hireDateSource = rawDate && typeof rawDate === 'object' && rawDate['$date']
        ? rawDate['$date']
        : rawDate
      let baseDate = hireDateSource ? new Date(hireDateSource) : null
      if (!baseDate || Number.isNaN(baseDate.getTime())) {
        baseDate = normalizedPeriodFrom
      }
      // For tenure-based types (NEW HIRE/CONTRACTUAL/FIXED TERM), add days from hire date
      // For fiscal-year types (REGULAR), use calendar dates
      let daysOffset;
      if (evaluationType === '1st-month') {
        daysOffset = 30
      } else if (evaluationType === '2nd-month') {
        daysOffset = 60
      } else if (evaluationType === '3rd-month') {
        daysOffset = 90
      } else if (evaluationType === '4th-month') {
        daysOffset = 120
      } else if (evaluationType === '5th-month') {
        daysOffset = 150
      } else if (evaluationType === '1st-half') {
        // For 1st-half, due date is end of June of current year
        const currentYear = new Date().getFullYear()
        return new Date(currentYear, 5, 30) // Jun 30
      } else if (evaluationType === '2nd-half') {
        // For 2nd-half, due date is end of December of current year
        const currentYear = new Date().getFullYear()
        return new Date(currentYear, 11, 31) // Dec 31
      } else {
        daysOffset = 7
      }
      const due = new Date(baseDate)
      due.setDate(due.getDate() + daysOffset)
      return due
    }

    const pe = await PerformanceEvaluation.create({
      employeeId,
      evaluator1Id: primaryEvaluatorId,
      evaluator2Id: finalEvaluator2Id || null,
      evaluator3Id: finalEvaluator3Id || null,
      evaluatorCount: normalizedEvaluatorCount,
      evaluationType,
      periodFrom: normalizedPeriodFrom,
      periodTo: normalizedPeriodTo,
      classification: employee.classification ?? employee.employmentInfo?.classification ?? employee.employmentStatus ?? employee.employmentType ?? 'Probationary',
      ...(cycleException ? { eligibilityException: { ...cycleException, originalClassification: classification } } : {}),
      isLeadershipRole,
      status: 'self-rating',
      dueDate: calculateDueDate(),
      createdBy: adminId ?? null,
    })

    // Start self-rating SLA timer when PE is created
    startSelfRatingSLA(pe)
    await pe.save()

    const empName = getUserDisplayName(employee, 'Employee')

    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
    const context = getEvaluationContext(pe, employee, {
      action: 'Complete your self-rating',
      deadline: pe.slaDueSelfRating,
    })
    const dueDate = context.deadline

    sendEmail({
      to: employee.email,
      subject: `Action required: Complete your ${evaluationTypeLabel} self-rating`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
          <h2 style="color:#1a3a5c">Your ${evaluationTypeLabel} evaluation is ready</h2>
          <p style="color:#4b5563;line-height:1.6">Dear ${empName},</p>
          <p style="color:#4b5563;line-height:1.6">Your <strong>${context.evaluationType}</strong> performance evaluation for <strong>${context.period}</strong> is ready.</p>
          <p style="color:#4b5563;line-height:1.6"><strong>Action:</strong> ${context.action}</p>
          ${dueDate ? `<p style="color:#4b5563;line-height:1.6"><strong>Complete by:</strong> ${dueDate}</p>` : ''}
          <a href="${getAbsoluteAppUrl('/employee/performance')}" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Complete self-rating</a>
          <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
        </div>
      `,
    }).catch((err) => logger.error(`PE notification email error: ${err.message}`))

    // Fire-and-forget in-app notification (silent fail)
    createNotification(
      pe.employeeId,
      'pe_created',
      'Performance evaluation initiated',
      `Your ${pe.evaluationType} performance evaluation has been created and is awaiting your self-assessment.`,
      '/employee/performance',
      `pe_created_${pe.employeeId}_${pe._id}`
    ).catch(err =>
      logger.error(
        `PE created notif error: ${err.message}`
      )
    )

    // Notify assigned evaluators (if set) — fire-and-forget
    const assignedEvaluatorIds = getAssignedEvaluatorIds(pe)
    if (assignedEvaluatorIds.length > 0) {
      User.find({ _id: { $in: assignedEvaluatorIds } })
        .select('personalInfo email contactInfo role')
        .lean()
        .then((evaluators) => {
          const evaluatorNames = new Map(
            evaluators.map((evaluator) => [
              String(evaluator._id),
              `${getEvaluatorRoleForPe(pe, evaluator._id)}: ${getUserDisplayName(evaluator, 'Evaluator')}`,
            ])
          )
          evaluators.forEach((evaluator) => {
            if (!evaluator?._id) return

            const evaluatorEmail = getUserEmail(evaluator)
            const evaluatorName = getUserDisplayName(evaluator, 'Evaluator')
            const evaluatorRole = getEvaluatorRoleForPe(pe, evaluator._id)
            const coEvaluators = evaluators
              .filter((candidate) => String(candidate._id) !== String(evaluator._id))
              .map((candidate) => evaluatorNames.get(String(candidate._id)))
              .join(', ') || 'None assigned'

            if (evaluatorEmail) {
              sendEmail({
                to: evaluatorEmail,
                subject: `Assigned: ${empName} — ${evaluationTypeLabel} (${evaluatorRole})`,
                html: buildSimpleEmailHtml({
                  title: `Assigned: ${empName}`,
                  message: `Hi ${evaluatorName},<br/><br/>You are assigned as <strong>${evaluatorRole}</strong> for <strong>${empName}</strong>'s <strong>${evaluationTypeLabel}</strong> performance evaluation (${getEvaluationPeriodLabel(pe)}).<br/><br/><strong>Co-evaluators:</strong> ${coEvaluators}<br/><br/><strong>No action is required yet.</strong> We will email you when your review opens.`,
                  buttonLabel: 'View assignment',
               buttonLink: getPerformanceLinkForUser(evaluator),
                }),
              }).catch((err) =>
                logger.error(`PE assigned evaluator email error: ${err.message}`)
              )
            }

            createNotification(
              evaluator._id,
              'pe_assigned',
              `${evaluatorRole} assignment`,
              `You are assigned as ${evaluatorRole} for ${empName}'s ${evaluationTypeLabel} performance review. Co-evaluators: ${coEvaluators}.`,
              '/employee/performance',
              `pe_assigned_${pe._id}_${evaluator._id}`
            ).catch((err) =>
              logger.error(`PE assigned evaluator notif error: ${err.message}`)
            )
          })
        })
        .catch((err) =>
          logger.error(`PE evaluator lookup error: ${err.message}`)
        )
    }

    logger.info(
      `PE created for employee ${employeeId} by admin ${adminId}`
    )

    return pe
  } catch (error) {
    logger.error(`createPE error: ${error.message}`)
    throw error
  }
}

export const submitSelfRating = async (
  peId, selfScores, employeeComment, factorComments, userId
) => {
  return withOptimisticRetry(async () => {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe)
      throw Object.assign(new Error('PE not found'), { status: 404 })
    if (pe.employeeId.toString() !== userId)
      throw Object.assign(new Error('Forbidden'), { status: 403 })
    if (pe.status !== 'self-rating')
      throw Object.assign(
        new Error('Self-rating is not open for this PE'), { status: 400 }
      )

    const selfScoringKeys = getSelfScoringKeysForRole(pe.isLeadershipRole)
    assertSubmittedScoresAreSupported(selfScores, selfScoringKeys, 'Self-rating')
    assertCompleteFlatScores(selfScores, selfScoringKeys, 'Self-rating')

    const requiredCommentFactors = selfScoringKeys
    const missingCommentFactor = requiredCommentFactors.find(
      (factor) => !String(factorComments?.[factor] ?? '').trim()
    )
    if (missingCommentFactor) {
      throw Object.assign(
        new Error(`Comment required for ${missingCommentFactor}`),
        { status: 400 }
      )
    }

    if (!String(employeeComment ?? '').trim()) {
      throw Object.assign(
        new Error('Overall employee comment is required'),
        { status: 400 }
      )
    }

    selfScoringKeys.forEach(f => {
      pe.scores[f].self = Number(selfScores[f])
    })

    pe.employeeComment = employeeComment ?? ''
    pe.factorComments = factorComments ?? {}
    pe.selfRatedAt = new Date()
    pe.status = 'supervisor-rating'

    // Mark self-rating SLA as completed and start supervisor SLA
    completeSLA(pe, 'self-rating')
    startSupervisorRatingSLA(pe)

    // Clear draft fields after successful submission
    pe.draftSelfScores = {}
    pe.draftSelfComments = {}
    pe.draftSelfOverallComment = ''
    pe.draftSelfSavedAt = null

    await pe.save()

    // Fetch employee data for notifications (outside try block so it's available for all notification paths)
    const employee = await User.findById(pe.employeeId)
      .select('personalInfo email')
      .lean();
    const employeeName = getUserDisplayName(employee, 'Employee')
    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)

    // Non-blocking email to the primary evaluator
    try {
      const primaryEvaluatorId = getPrimaryEvaluatorId(pe)
      if (primaryEvaluatorId) {
        const evaluator = await User.findById(primaryEvaluatorId)
          .select('personalInfo email')
          .lean();

        const evaluatorEmail = getUserEmail(evaluator)
        if (evaluatorEmail) {
          const periodLabel = getEvaluationPeriodLabel(pe)
          sendEmail({
            to: evaluatorEmail,
            subject: `Action required: Rate ${employeeName} — ${evaluationTypeLabel}`,
            html: `
              <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
                <h2 style="color:#1a3a5c">Self-Rating Submitted — Action Required</h2>
                <p style="color:#4b5563;line-height:1.6"><strong>${employeeName}</strong> has submitted the self-rating for their <strong>${evaluationTypeLabel}</strong> evaluation.</p>
                <p style="color:#4b5563;line-height:1.6"><strong>Period:</strong> ${periodLabel}</p>
                <p style="color:#4b5563;line-height:1.6"><strong>Action:</strong> Complete the supervisor rating.</p>
                 <a href="${getAbsoluteAppUrl(getPerformanceLinkForUser(evaluator))}" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Complete supervisor rating</a>
                <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
              </div>
            `,
          }).catch((emailErr) =>
            logger.error(`PE self-rating email error for ${peId}: ${emailErr.message}`)
          )
        }
      }
    } catch (emailErr) {
      logger.error(
        `PE self-rating recipient lookup error for ${peId}: ${emailErr.message}`
      )
    }

    // Notify primary evaluator that employee submitted self-rating
    const primaryEvaluatorId = getPrimaryEvaluatorId(pe)
    if (primaryEvaluatorId) {
      createNotification(
        primaryEvaluatorId,
        'pe_self_rated',
        'Self-assessment submitted',
        `${employeeName} has completed their self-assessment. Please submit your evaluation.`,
        '/employee/performance',
        buildNotificationEventKey('pe_self_rated', pe._id, `evaluator_${primaryEvaluatorId}`)
      ).catch(err =>
        logger.error(`PE self-rated notif error: ${err.message}`)
      )
    }

    logger.info(`Self-rating submitted for PE ${peId}`)
    return pe
  })
}

export const submitSupervisorRating = async (
  peId, supervisorScores, sections, supervisorFactorComments, userId, userRole
) => {
  return withOptimisticRetry(async () => {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe)
      throw Object.assign(
        new Error('PE not found'), { status: 404 }
      )

    const isHRAdmin = ['admin', 'super-admin', 'hr'].includes(userRole)
    const primaryEvaluatorId = getPrimaryEvaluatorId(pe)
    const isAssignedEvaluator = primaryEvaluatorId && String(primaryEvaluatorId) === String(userId)
    const evaluatorRateableFactors = pe.isLeadershipRole 
      ? ['kpi1', 'teamKpi', 'leadership', 'qualityOfWork', 'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations']
      : ['kpi1', 'teamKpi', 'qualityOfWork', 'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations']
    const isSubmittingEvaluatorScores = Object.keys(supervisorScores || {}).some((factor) =>
      evaluatorRateableFactors.includes(factor)
    )
    const canRateHROnly = isHRAdmin && !isAssignedEvaluator && !isSubmittingEvaluatorScores

    if (!isHRAdmin && !isAssignedEvaluator) {
      throw Object.assign(new Error('Forbidden'), { status: 403 })
    }
    if (isSubmittingEvaluatorScores && !isAssignedEvaluator) {
      throw Object.assign(new Error('Only Evaluator 1 can submit supervisor rating scores'), { status: 403 })
    }

    const allowedHrStatuses = ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review']
    if (isAssignedEvaluator || isSubmittingEvaluatorScores) {
      if (pe.status !== 'supervisor-rating') {
        throw Object.assign(
          new Error('Supervisor rating not open for this PE'),
          { status: 400 }
        )
      }
    } else if (!allowedHrStatuses.includes(pe.status)) {
      throw Object.assign(
        new Error('Supervisor rating not open for this PE'),
        { status: 400 }
      )
    }

    if (pe.scoresLockedAt) {
      throw Object.assign(
        new Error('Scores are locked for this evaluation'),
        { status: 400 }
      )
    }

    // For assigned evaluators or HR/admin submitting evaluator scores, exclude HR-only factors; otherwise handle HR-only review only
    const allowedFactors = isAssignedEvaluator || isSubmittingEvaluatorScores
      ? evaluatorRateableFactors
      : ['adherenceCRR']

    if (isAssignedEvaluator || isSubmittingEvaluatorScores) {
      assertSubmittedScoresAreSupported(supervisorScores, evaluatorRateableFactors, 'Supervisor rating')
      assertCompleteFlatScores(supervisorScores, evaluatorRateableFactors, 'Supervisor rating')
    } else if (canRateHROnly) {
      assertSubmittedScoresAreSupported(supervisorScores, ['adherenceCRR'], 'HR review')
      assertCompleteFlatScores(supervisorScores, ['adherenceCRR'], 'HR review')
    }

    // Validate comments only for evaluator-rateable factors; HR-only factors do not require supervisor comments
    const evaluatorCommentFactors = isAssignedEvaluator || isSubmittingEvaluatorScores
      ? evaluatorRateableFactors
      : []
    const missingSupervisorComment = evaluatorCommentFactors.find(
      (factor) => !String(supervisorFactorComments?.[factor] ?? '').trim()
    )
    if (missingSupervisorComment) {
      throw Object.assign(
        new Error(`Comment required for ${missingSupervisorComment}`),
        { status: 400 }
      )
    }

    // Validate all supervisor narrative sections for assigned evaluators.
    if (isAssignedEvaluator || isSubmittingEvaluatorScores) {
      const mandatorySections = ['strengths', 'progress', 'mistakes', 'corrections', 'overallComment']
      const missingSection = mandatorySections.find(
        (section) => !String(sections?.[section] ?? '').trim()
      )
      if (missingSection) {
        throw Object.assign(
          new Error(`Section ${missingSection} is required`),
          { status: 400 }
        )
      }
    }

    // Validate HR-only factors can only be submitted by HR users outside the evaluator role
    if (supervisorScores['adherenceCRR'] !== undefined && !canRateHROnly) {
      throw Object.assign(
        new Error('Attendance & Punctuality can only be rated by HR'),
        { status: 403 }
      )
    }

    // If the caller is an HR/admin acting NOT as the assigned evaluator, save their
    // inputs separately under an HR namespace so they do not overwrite the assigned
    // supervisor's scores. For assigned evaluators, write to the supervisor fields
    // and proceed with the normal workflow.
    if (canRateHROnly) {
      // Only write HR-only factors (adherenceCRR) — exclude kpi2, kpi3, and evaluator factors
      const hrOnlyFactors = ['adherenceCRR']
      hrOnlyFactors.forEach(f => {
        if (supervisorScores[f] === '' || supervisorScores[f] == null) return
        if (!pe.scores[f]) pe.scores[f] = {}
        pe.scores[f].hr = supervisorScores[f]
      })

      pe.hrFactorComments = pe.hrFactorComments || {}
      Object.keys(supervisorFactorComments || {}).forEach(f => {
        pe.hrFactorComments[f] = supervisorFactorComments[f]
      })

      pe.hrReviewedAt = new Date()
      pe.hrReviewedBy = userId

      // Only transition to under-review if all required evaluators have submitted
      // Check based on evaluator count
      const evaluatorCount = Number(pe.evaluatorCount) || getAssignedEvaluatorIds(pe).length || 1
      const allEvaluatorsSubmitted = (() => {
        if (evaluatorCount === 1) {
          return pe.supervisorRatedAt != null
        } else if (evaluatorCount === 2) {
          return pe.supervisorRatedAt != null && pe.evaluator2RatedAt != null
        } else if (evaluatorCount === 3) {
          return pe.supervisorRatedAt != null && pe.evaluator2RatedAt != null && pe.evaluator3RatedAt != null
        }
        return false
      })()

      // Only transition to under-review if all evaluators have submitted AND HR has rated adherenceCRR
      if (allEvaluatorsSubmitted && ['supervisor-rating', 'evaluator2-review', 'evaluator3-review'].includes(pe.status)) {
        pe.status = 'under-review'
        pe.underReviewAt = new Date()
      }

      await pe.save()
      logger.info(`HR-only review saved for PE ${peId} by ${userId}`)

      // Notify evaluators that HR has completed their review (only if transitioning to under-review)
      if (pe.status === 'under-review') {
        const evaluatorIds = getAssignedEvaluatorIds(pe)
        if (evaluatorIds.length > 0) {
          const evaluators = await User.find({ _id: { $in: evaluatorIds } })
            .select('personalInfo email contactInfo role')
            .lean()

          if (evaluators.length > 0) {
            const employee = await User.findById(pe.employeeId).select('personalInfo email').lean()
            const employeeName = getUserDisplayName(employee, 'Employee')
            const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
            const periodLabel = getEvaluationPeriodLabel(pe)
            const isRegular = ['Regular', 'Rank & File'].includes(pe.classification)

            notifyUsersWithEmail({
              users: evaluators,
              notificationType: 'pe_hr_review_complete',
              title: 'HR review complete',
              message: isRegular
                ? `HR has completed their review for ${employeeName}'s ${evaluationTypeLabel} performance evaluation. It is ready for management deliberation.`
                : `HR has completed their review for ${employeeName}'s ${evaluationTypeLabel} performance evaluation. It is ready for employee acknowledgment.`,
              link: '/admin/performance',
              eventKeyPrefix: buildNotificationEventKey('pe_hr_review_complete', pe._id),
              emailSubject: `HR review complete: ${employeeName} — ${evaluationTypeLabel}`,
           emailHtml: (recipient) => buildSimpleEmailHtml({
                title: 'HR Review Complete',
                message: isRegular
                  ? `HR has completed their review for <strong>${employeeName}</strong>'s ${evaluationTypeLabel} performance evaluation (<strong>${periodLabel}</strong>). The evaluation is now ready for management deliberation.`
                  : `HR has completed their review for <strong>${employeeName}</strong>'s ${evaluationTypeLabel} performance evaluation (<strong>${periodLabel}</strong>). The evaluation is now ready for employee acknowledgment.`,
                buttonLabel: 'Open Performance Module',
                buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
              }),
            }).catch(err => logger.error(`PE HR review complete notification error: ${err.message}`))
          }
        }
      }

      // Notify employee that evaluation is ready for acknowledgment (if transitioning to under-review)
      if (pe.status === 'under-review') {
        await notifyUnderReview(pe)
      }

      return pe
    }

    // Only set scores for allowed factors (assigned evaluator path)
    allowedFactors.forEach(f => {
      if (supervisorScores[f] !== undefined && supervisorScores[f] !== null && supervisorScores[f] !== '') {
        pe.scores[f].supervisor = supervisorScores[f]
      }
    })

    // Calculate total using exactly these 8 scoring factors (not kpi2, kpi3, or attendance)
    const scoringFactors = getScoringKeysForRole(pe.isLeadershipRole)
    const total = scoringFactors.reduce((sum, f) => {
      const v = Number(pe?.scores?.[f]?.hr ?? pe?.scores?.[f]?.supervisor ?? 0)
      return sum + (Number.isFinite(v) ? v : 0)
    }, 0)

    pe.totalScore    = total
    pe.overallRating = computeGrade(total)
    pe.meetsStandard = meetsStandardPass(
      pe.overallRating, pe.classification
    )
    // Disposition will be set later at the appropriate stage:
    // - Regular employees: after deliberation confirmation
    // - Non-Regular employees: after acknowledgment
    // Removed early disposition setting to prevent misleading displays

    pe.strengths      = sections.strengths      ?? ''
    pe.progress       = sections.progress       ?? ''
    pe.mistakes       = sections.mistakes       ?? ''
    pe.corrections    = sections.corrections    ?? ''
    pe.overallComment = sections.overallComment ?? ''
    // Only save supervisor comments for evaluator-rateable factors (exclude HR-only factors like adherenceCRR)
    pe.supervisorFactorComments = {}
    evaluatorCommentFactors.forEach(f => {
      if (supervisorFactorComments?.[f]) {
        pe.supervisorFactorComments[f] = supervisorFactorComments[f]
      }
    })
    pe.supervisorRatedAt = new Date()

    // Mark supervisor SLA as completed and start evaluator2 SLA if applicable
    completeSLA(pe, 'supervisor-rating')
    const evaluatorCount = Number(pe.evaluatorCount) || getAssignedEvaluatorIds(pe).length || 1
    if (evaluatorCount >= 2) {
      startEvaluator2SLA(pe)
    }

    // Clear draft fields after successful submission
    pe.draftSupervisorScores = {}
    pe.draftSupervisorFactorComments = {}
    pe.draftSupervisorSections = {}
    pe.draftSupervisorSavedAt = null

    if (evaluatorCount === 1) {
      // Transition to under-review after supervisor submits
      pe.status = 'under-review'
      pe[STATUS_AUDIT_FIELD['under-review']] = new Date()
    } else {
      pe.status = 'evaluator2-review'
    }

    await pe.save()

    const employee = await User.findById(pe.employeeId)
      .select('personalInfo email contactInfo role')
      .lean()

    const employeeName = getUserDisplayName(employee, 'Employee')
    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)

    try {
      const admins = await getAdminRecipients(pe)

      // Send in-app notification only (no email at this stage) when actually under-review
      if (pe.status === 'under-review') {
        await Promise.allSettled(
          admins.map(admin =>
            createNotificationSafe({
              userId: admin._id,
              type: 'pe_under_review',
              title: 'Evaluation under review',
              message: `${employeeName}'s ${evaluationTypeLabel} performance evaluation is now under review.`,
              link: '/admin/performance',
              eventKey: buildNotificationEventKey('pe_under_review', pe._id, `admin_${admin._id}`),
            }).catch(err => logger.error(`PE under-review notification error for ${peId}, admin ${admin._id}: ${err.message}`))
          )
        )
      }

      // Notify the employee (in-app + email) that their supervisor has submitted
      // the rating only when the supervisor is the final evaluator. With
      // Evaluator 2/3 still pending, the employee should not be told that the
      // evaluation is already under review.
      try {
        // Notify if the employee record exists (role guard removed — pe.employeeId is already validated)
        if (employee?._id && evaluatorCount === 1) {
          notifyUsersWithEmail({
            users: [employee],
            notificationType: 'pe_under_review_employee',
            title: 'Your evaluation is under review',
            message: `Your ${evaluationTypeLabel} performance evaluation has been submitted and is currently under review.`,
            link: `/employee/performance`,
            eventKeyPrefix: buildNotificationEventKey('pe_under_review_employee', pe._id),
            emailSubject: 'Your performance evaluation is under review',
            emailHtml: (user) => buildSimpleEmailHtml({
              title: 'Supervisor Completed Rating',
              message: `Hi ${getUserDisplayName(user, 'Employee')},<br/><br/>Your supervisor has completed the rating for your ${evaluationTypeLabel} performance evaluation. HR review is in progress. You will be notified when the evaluation is ready for review and acknowledgment.`,
              buttonLabel: 'View Evaluation',
              buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
            }),
          }).catch((err) => {
            logger.error(`PE under-review employee notification error for ${peId}: ${err.message}`)
          })
        }
      } catch (err) {
        logger.error(`PE under-review employee notify error for ${peId}: ${err.message}`)
      }

      // Notify Evaluator 2 when evaluator2Id is assigned (evaluatorCount > 1)
      if (pe.evaluator2Id) {
        const evaluator2 = await User.findById(pe.evaluator2Id)
          .select('personalInfo email contactInfo role')
          .lean()

        if (evaluator2?.email) {
          const evaluator2Name = getUserDisplayName(evaluator2, 'Evaluator')
          const evaluationPeriodLabel = `${formatDate(pe.periodFrom, 'MMM d, yyyy')} — ${formatDate(pe.periodTo, 'MMM d, yyyy')}`
          const evaluatorContext = await getEvaluatorContext(pe)
          const coEvaluators = evaluatorContext
            .filter((evaluator) => evaluator.id !== String(pe.evaluator2Id))
            .map((evaluator) => `${evaluator.role}: ${evaluator.name}`)
            .join(', ') || 'None assigned'

          notifyUsersWithEmail({
            users: [evaluator2],
            notificationType: 'pe_evaluator2_assigned',
            title: 'Your turn: Evaluator 2 review required',
            message: `You are Evaluator 2 for ${employeeName}'s ${evaluationTypeLabel}. Your review is now required. Co-evaluators: ${coEvaluators}.`,
            link: getPerformanceLinkForUser(evaluator2),
            eventKeyPrefix: buildNotificationEventKey('pe_evaluator2_assigned', pe._id),
            emailSubject: `Your turn: Evaluator 2 review required for ${employeeName}`,
           emailHtml: (recipient) => buildSimpleEmailHtml({
              title: 'Your turn: Evaluator 2 review required',
              message: `Hi ${evaluator2Name},<br/><br/>Evaluator 1 has completed the rating for <strong>${employeeName}</strong>'s <strong>${evaluationTypeLabel}</strong> performance evaluation (${evaluationPeriodLabel}). You are <strong>Evaluator 2</strong>, and your review is now required.<br/><br/><strong>Co-evaluators:</strong> ${coEvaluators}`,
              buttonLabel: 'Open Employee Performance',
              buttonLink: getPerformanceLinkForUser(evaluator2),
            }),
          }).catch((err) => {
            logger.error(`PE evaluator2 assignment notification error for ${peId}: ${err.message}`)
          })
        }
      }

    } catch (emailErr) {
      logger.error(
        `PE under-review recipient lookup error for ${peId}: ${emailErr.message}`
      )
    }

    const transitionLabel = pe.status === 'completed' ? 'completed' : 'evaluator2-review'
    logger.info(
      `Supervisor rating submitted for PE ${peId}. Score: ${total} Rating: ${pe.overallRating} -> ${transitionLabel}`
    )
    return pe
  })
}

export const submitEvaluator2Rating = async (
  peId, evaluator2Scores, evaluator2FactorComments, evaluator2OverallComment, userId
) => {
  return withOptimisticRetry(async () => {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe)
      throw Object.assign(new Error('PE not found'), { status: 404 })
    if (!pe.evaluator2Id || String(pe.evaluator2Id) !== String(userId))
      throw Object.assign(new Error('Forbidden'), { status: 403 })
    if (pe.status !== 'evaluator2-review')
      throw Object.assign(
        new Error('Evaluator 2 rating is not open for this PE'),
        { status: 409 }
      )
    if (HR_ONLY_FACTORS.some((key) => evaluator2Scores?.[key] !== undefined)) {
      throw Object.assign(
        new Error('Evaluator 2 cannot rate HR-only factors'),
        { status: 403 }
      )
    }

    // =========================================================================
    // GUARD: Validate comments ≥ 10 chars for each changed factor
    // =========================================================================
    // Compare against evaluator1's supervisor scores
    const e1Scores = pe.scores
    const evaluatorScoringKeys = getEvaluatorScoringKeysForRole(pe.isLeadershipRole)
    const evaluator1ScoreMap = Object.fromEntries(
      evaluatorScoringKeys.map(key => [key, e1Scores?.[key]?.supervisor])
    )
    assertCompleteFlatScores(evaluator1ScoreMap, evaluatorScoringKeys, 'Evaluator 2 review')
    assertSubmittedScoresAreSupported(evaluator2Scores, evaluatorScoringKeys, 'Evaluator 2 review')
    if (!String(evaluator2OverallComment ?? '').trim() || String(evaluator2OverallComment).trim().length < 10) {
      throw Object.assign(
        new Error('Evaluator 2 overall comment is required (minimum 10 characters)'),
        { status: 400 }
      )
    }

    for (const key of evaluatorScoringKeys) {
      const submitted = evaluator2Scores?.[key]
      const e1Val = e1Scores?.[key]?.supervisor
      // If factor value differs from evaluator1 supervisor score, comment required
      if (submitted !== undefined && submitted !== e1Val) {
        const comment = evaluator2FactorComments?.[key]
        if (!comment || comment.trim().length < 10) {
          throw Object.assign(
            new Error(`Comment required (minimum 10 characters) to apply changes for factor: ${key}`),
            { status: 400 }
          )
        }
      }
    }

    // =========================================================================
    // Compute new total and validate it's in [0, 100]
    // =========================================================================
    const newTotal = computeScoreWithFallback(evaluator2Scores, e1Scores, null, pe.isLeadershipRole)
    if (newTotal < 0 || newTotal > 100) {
      throw Object.assign(
        new Error(`Computed total score ${newTotal} is outside valid range [0, 100]`),
        { status: 400 }
      )
    }

    // =========================================================================
    // Store evaluator2 data
    // =========================================================================
    // Keep track of previous scores for override notification
    const previousScores = {}
    for (const key of evaluatorScoringKeys) {
      previousScores[key] = pe.scores?.[key]?.supervisor ?? null
    }

    pe.evaluator2Scores = pe.evaluator2Scores || {}
    for (const key of evaluatorScoringKeys) {
      if (evaluator2Scores?.[key] !== undefined && evaluator2Scores?.[key] !== null) {
        pe.evaluator2Scores[key] = evaluator2Scores[key]
      }
    }

    // Only save evaluator2 comments for evaluator-rateable factors (exclude HR-only factors like adherenceCRR)
    pe.evaluator2FactorComments = {}
    evaluatorScoringKeys.forEach(f => {
      if (evaluator2FactorComments?.[f]) {
        pe.evaluator2FactorComments[f] = evaluator2FactorComments[f]
      }
    })
    pe.evaluator2OverallComment = evaluator2OverallComment || ''
    pe.evaluator2RatedAt = new Date()
    pe.evaluator2RatedBy = userId
    pe.evaluator2AgreedWithEvaluator1 = false
    pe.evaluator2AgreedAt = null
    pe.evaluator2ReopenForEdit = false

    // Mark evaluator2 SLA as completed and start evaluator3 SLA if applicable
    completeSLA(pe, 'evaluator2')
    const evaluatorCount = Number(pe.evaluatorCount) || getAssignedEvaluatorIds(pe).length || 2
    if (evaluatorCount === 3) {
      startEvaluator3SLA(pe)
    }

    // Clear draft fields after successful submission
    pe.draftEvaluator2Scores = {}
    pe.draftEvaluator2Comments = {}
    pe.draftEvaluator2OverallComment = ''
    pe.draftEvaluator2SavedAt = null

    // =========================================================================
    // Status transition using resolveNextStatus
    // =========================================================================
    // Transition from evaluator2-review to either evaluator3-review or under-review
    if (evaluatorCount === 3) {
      pe.status = 'evaluator3-review'
    } else {
      // evaluatorCount === 2
      pe.status = 'under-review'
    }

    // Write audit timestamp for the new status (but not for evaluator3-review)
    if (pe.status !== 'evaluator3-review') {
      pe[STATUS_AUDIT_FIELD[pe.status]] = new Date()
    }

    // =========================================================================
    // Recalculate scores using multi-evaluator hierarchy
    // =========================================================================
    recalculatePEScores(pe)

    // =========================================================================
    // Save atomically with optimistic retry
    // =========================================================================
    await pe.save()

    // =========================================================================
    // Notify previous evaluators of score changes (Task 10.2)
    // =========================================================================
    await notifyEvaluatorOverride(pe, userId, evaluator2Scores, previousScores)

    // =========================================================================
    // Notify next evaluator or trigger under-review notifications
    // =========================================================================
    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
    const periodLabel = getEvaluationPeriodLabel(pe)
    const employee = await User.findById(pe.employeeId)
      .select('personalInfo email contactInfo role')
      .lean()
    const employeeName = getUserDisplayName(employee, 'Employee')

    if (pe.status === 'evaluator3-review' && pe.evaluator3Id) {
      const evaluator3 = await User.findById(pe.evaluator3Id)
        .select('personalInfo email contactInfo role')
        .lean()

      if (evaluator3) {
        notifyUsersWithEmail({
          users: [evaluator3],
          notificationType: 'pe_evaluator3_review',
          title: 'Deliberation review required',
          message: `Evaluator 2 has submitted their review for ${employeeName}. Your deliberation is now required.`,
          link: getPerformanceLinkForUser(evaluator3),
          eventKeyPrefix: buildNotificationEventKey('pe_evaluator3_review', pe._id, `evaluator3_${pe.evaluator3Id}`),
          emailSubject: 'Action required: Evaluator 2 has submitted — your deliberation is needed',
          emailHtml: () => buildSimpleEmailHtml({
            title: 'Evaluator 2 Review Complete',
            message: `Hi ${getUserDisplayName(evaluator3, 'Evaluator')},<br/><br/>Evaluator 2 has completed the rating for <strong>${employeeName}</strong>'s ${evaluationTypeLabel} performance evaluation (<strong>${periodLabel}</strong>). Your review is now required.`,
            buttonLabel: 'Open Performance Module',
            buttonLink: getPerformanceLinkForUser(evaluator3),
          }),
        }).catch(err => logger.error(`PE evaluator3 review notif error: ${err.message}`))
      }

      // Also notify employee that Evaluator 2 has completed
      if (employee) {
        notifyUsersWithEmail({
          users: [employee],
          notificationType: 'pe_evaluator2_completed',
          title: 'Evaluation progressing',
          message: `Your ${evaluationTypeLabel} performance evaluation review is progressing. You will be notified once complete.`,
          link: '/employee/performance',
          eventKeyPrefix: buildNotificationEventKey('pe_evaluator2_completed', pe._id, `employee_${pe.employeeId}`),
          emailSubject: 'Update: Your performance evaluation review is progressing',
          emailHtml: () => buildSimpleEmailHtml({
            title: 'Evaluator 2 Review Complete',
            message: `Hi ${employeeName},<br/><br/>Evaluator 2 has completed the review for your ${evaluationTypeLabel} performance evaluation (<strong>${periodLabel}</strong>). The evaluation is now with Evaluator 3 for final review.`,
            buttonLabel: 'View Evaluation',
            buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
          }),
        }).catch(err => logger.error(`PE evaluator2 completed employee notif error: ${err.message}`))
      }

      // Notify Evaluator 1 that Evaluator 2 has completed
      if (pe.evaluator1Id) {
        const evaluator1 = await User.findById(pe.evaluator1Id)
          .select('personalInfo email contactInfo role')
          .lean()

        if (evaluator1?.email) {
          notifyUsersWithEmail({
            users: [evaluator1],
            notificationType: 'pe_evaluator2_completed_evaluator1',
            title: 'Evaluator 2 review complete',
            message: `Evaluator 2 has completed their review for ${employeeName}'s ${evaluationTypeLabel} performance evaluation.`,
            link: getPerformanceLinkForUser(evaluator1),
            eventKeyPrefix: buildNotificationEventKey('pe_evaluator2_completed_evaluator1', pe._id, `evaluator1_${pe.evaluator1Id}`),
            emailSubject: 'Evaluator 2 has completed their review',
            emailHtml: () => buildSimpleEmailHtml({
              title: 'Evaluator 2 Review Complete',
              message: `Hi ${getUserDisplayName(evaluator1, 'Evaluator')},<br/><br/>Evaluator 2 has completed the review for <strong>${employeeName}</strong>'s ${evaluationTypeLabel} performance evaluation (<strong>${periodLabel}</strong>).`,
              buttonLabel: 'Open Performance Module',
              buttonLink: getPerformanceLinkForUser(evaluator1),
            }),
          }).catch(err => logger.error(`PE evaluator2 completed evaluator1 notif error: ${err.message}`))
        }
      }
    } else if (pe.status === 'under-review') {
      await notifyUnderReview(pe)
    }

    return pe
  })
}

export const submitEvaluator3Rating = async (
  peId, evaluator3Scores, evaluator3FactorComments, evaluator3OverallComment, userId
) => {
  return withOptimisticRetry(async () => {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe)
      throw Object.assign(new Error('PE not found'), { status: 404 })
    if (!pe.evaluator3Id || String(pe.evaluator3Id) !== String(userId))
      throw Object.assign(new Error('Forbidden'), { status: 403 })
    if (pe.status !== 'evaluator3-review')
      throw Object.assign(
        new Error('Evaluator 3 rating is not open for this PE'),
        { status: 400 }
      )
    if (pe.scoresLockedAt) {
      throw Object.assign(
        new Error('Scores are locked for this evaluation'),
        { status: 400 }
      )
    }

    if (HR_ONLY_FACTORS.some((key) => evaluator3Scores?.[key] !== undefined)) {
      throw Object.assign(
        new Error('Evaluator 3 cannot rate HR-only factors'),
        { status: 403 }
      )
    }

    const scoringKeys = getEvaluatorScoringKeysForRole(pe.isLeadershipRole)
    const priorScoreMap = Object.fromEntries(scoringKeys.map(key => [
      key,
      pe.evaluator2Scores?.[key] ?? pe.scores?.[key]?.supervisor,
    ]))
    assertCompleteFlatScores(priorScoreMap, scoringKeys, 'Evaluator 3 review')
    assertSubmittedScoresAreSupported(evaluator3Scores, scoringKeys, 'Evaluator 3 review')
    if (!String(evaluator3OverallComment ?? '').trim() || String(evaluator3OverallComment).trim().length < 10) {
      throw Object.assign(
        new Error('Evaluator 3 overall comment is required (minimum 10 characters)'),
        { status: 400 }
      )
    }

    // Validate comments for changed factors (comparing against evaluator2 scores with fallback to evaluator1)
    scoringKeys.forEach((key) => {
      if (evaluator3Scores?.[key] !== undefined && evaluator3Scores?.[key] !== null && evaluator3Scores?.[key] !== '') {
        // Determine the comparison value (from evaluator2, fallback to evaluator1)
        const e2Value = pe.evaluator2Scores?.[key]
        const e1Value = pe.scores?.[key]?.supervisor
        const previousValue = e2Value !== undefined && e2Value !== null ? e2Value : e1Value

        // If score differs from previous evaluator's value, comment is required
        if (evaluator3Scores[key] !== previousValue) {
          const comment = evaluator3FactorComments?.[key]?.trim()
          if (!comment || comment.length < 10) {
            throw Object.assign(
              new Error(`Comment required (minimum 10 characters) to apply changes for factor: ${key}`),
              { status: 400 }
            )
          }
        }
      }
    })

    // Keep track of previous scores for override notification (evaluator2 with fallback to evaluator1)
    const previousScores = {}
    scoringKeys.forEach((key) => {
      const e2Value = pe.evaluator2Scores?.[key]
      const e1Value = pe.scores?.[key]?.supervisor
      previousScores[key] = e2Value !== undefined && e2Value !== null ? e2Value : e1Value
    })

    // Store evaluator3 scores
    scoringKeys.forEach((key) => {
      if (evaluator3Scores?.[key] !== undefined && evaluator3Scores?.[key] !== null && evaluator3Scores?.[key] !== '') {
        pe.evaluator3Scores = pe.evaluator3Scores || {}
        pe.evaluator3Scores[key] = evaluator3Scores[key]
      }
    })

    // Only save evaluator3 comments for evaluator-rateable factors (exclude HR-only factors like adherenceCRR)
    pe.evaluator3FactorComments = {}
    scoringKeys.forEach(f => {
      if (evaluator3FactorComments?.[f]) {
        pe.evaluator3FactorComments[f] = evaluator3FactorComments[f]
      }
    })
    pe.evaluator3OverallComment = evaluator3OverallComment || ''
    pe.evaluator3RatedAt = new Date()
    pe.evaluator3RatedBy = userId

    // Mark evaluator3 SLA as completed
    completeSLA(pe, 'evaluator3')

    // Clear draft fields after successful submission
    pe.draftEvaluator3Scores = {}
    pe.draftEvaluator3Comments = {}
    pe.draftEvaluator3OverallComment = ''
    pe.draftEvaluator3SavedAt = null

    // Compute total score with fallback chain: evaluator3 → evaluator2 → evaluator1 supervisor
    const total = computeScoreWithFallback(pe.evaluator3Scores, pe.scores, pe.evaluator2Scores, pe.isLeadershipRole)

    // Validate score is in valid range [0, 100]
    if (total < 0 || total > 100) {
      throw Object.assign(
        new Error(`Total score must be between 0 and 100, got ${total}`),
        { status: 400 }
      )
    }

    pe.totalScore = total
    pe.overallRating = computeGrade(total)
    pe.meetsStandard = meetsStandardPass(pe.overallRating, pe.classification)
    // Disposition will be set later at the appropriate stage:
    // - Regular employees: after deliberation confirmation
    // - Non-Regular employees: after acknowledgment
    // Removed early disposition setting to prevent misleading displays

    // Transition to under-review after Evaluator 3 submits
    pe.status = 'under-review'
    pe.underReviewAt = new Date()

    await pe.save()

    // =========================================================================
    // Notify previous evaluators of score changes (Task 10.2)
    // =========================================================================
    await notifyEvaluatorOverride(pe, userId, evaluator3Scores, previousScores)

    // Notify Evaluator 1 and Evaluator 2 that Evaluator 3 has completed
    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
    const employee = await User.findById(pe.employeeId)
      .select('personalInfo email contactInfo role')
      .lean()
    const employeeName = getUserDisplayName(employee, 'Employee')
    const periodLabel = getEvaluationPeriodLabel(pe)

    const previousEvaluators = []
    if (pe.evaluator1Id) previousEvaluators.push(pe.evaluator1Id)
    if (pe.evaluator2Id) previousEvaluators.push(pe.evaluator2Id)

    if (previousEvaluators.length > 0) {
      const evaluatorUsers = await User.find({ _id: { $in: previousEvaluators } })
        .select('personalInfo email contactInfo role')
        .lean()

      if (evaluatorUsers.length > 0) {
        notifyUsersWithEmail({
          users: evaluatorUsers,
           notificationType: 'pe_evaluator3_completed',
           title: 'Evaluator 3 review complete',
           message: `Evaluator 3 has completed their review for ${employeeName}'s ${evaluationTypeLabel} performance evaluation.`,
           link: (recipient) => getPerformanceLinkForUser(recipient),
           eventKeyPrefix: buildNotificationEventKey('pe_evaluator3_completed', pe._id),
           emailSubject: 'Evaluator 3 has completed their review',
           emailHtml: (recipient) => buildSimpleEmailHtml({
            title: 'Evaluator 3 Review Complete',
            message: `Evaluator 3 has completed the review for <strong>${employeeName}</strong>'s ${evaluationTypeLabel} performance evaluation (<strong>${periodLabel}</strong>). The evaluation is now ready for HR review.`,
            buttonLabel: 'Open Performance Module',
             buttonLink: getPerformanceLinkForUser(recipient),
          }),
        }).catch(err => logger.error(`PE evaluator3 completed evaluators notif error: ${err.message}`))
      }
    }

    // Notify employee that evaluation is ready for acknowledgment (only if actually under-review)
    if (pe.status === 'under-review') {
      await notifyUnderReview(pe)
    }

    return pe
  })
}

export const agreeEvaluator2Rating = async (peId, userId) => {
  return withOptimisticRetry(async () => {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe)
      throw Object.assign(new Error('PE not found'), { status: 404 })
    if (!pe.evaluator2Id || String(pe.evaluator2Id) !== String(userId))
      throw Object.assign(new Error('Forbidden'), { status: 403 })
    if (pe.status !== 'evaluator2-review')
      throw Object.assign(
        new Error('Evaluator 2 rating is not open for this PE'),
        { status: 409 }
      )

    // =========================================================================
    // Copy Evaluator 1's scores to Evaluator 2 scores
    // =========================================================================
    const e1Scores = pe.scores
    pe.evaluator2Scores = {}
    const evaluatorScoringKeys = getEvaluatorScoringKeysForRole(pe.isLeadershipRole)
    const evaluator1ScoreMap = Object.fromEntries(
      evaluatorScoringKeys.map(key => [key, e1Scores?.[key]?.supervisor])
    )
    assertCompleteFlatScores(evaluator1ScoreMap, evaluatorScoringKeys, 'Evaluator 2 agreement')
    for (const key of evaluatorScoringKeys) {
      pe.evaluator2Scores[key] = e1Scores[key].supervisor
    }

    // =========================================================================
    // Set agreement flags
    // =========================================================================
    pe.evaluator2AgreedWithEvaluator1 = true
    pe.evaluator2AgreedAt = new Date()
    pe.evaluator2RatedAt = new Date()
    pe.evaluator2RatedBy = userId

    // =========================================================================
    // Status transition using resolveNextStatus
    // =========================================================================
    const evaluatorCount = Number(pe.evaluatorCount) || getAssignedEvaluatorIds(pe).length || 2

    if (evaluatorCount === 3) {
      pe.status = 'evaluator3-review'
    } else {
      pe.status = 'under-review'
    }

    // Write audit timestamp for the new status (but not for evaluator3-review)
    if (pe.status !== 'evaluator3-review') {
      pe[STATUS_AUDIT_FIELD[pe.status]] = new Date()
    }

    // =========================================================================
    // Recalculate scores using multi-evaluator hierarchy
    // =========================================================================
    recalculatePEScores(pe)

    await pe.save()

    // =========================================================================
    // Notify next evaluator or trigger under-review notifications
    // =========================================================================
    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
    const employee = await User.findById(pe.employeeId)
      .select('personalInfo email contactInfo role')
      .lean()
    const employeeName = getUserDisplayName(employee, 'Employee')
    const periodLabel = getEvaluationPeriodLabel(pe)

    if (pe.status === 'evaluator3-review' && pe.evaluator3Id) {
      const evaluator3 = await User.findById(pe.evaluator3Id)
        .select('personalInfo email contactInfo role')
        .lean()

      if (evaluator3) {
        const isAdminOrHR = ['admin', 'super-admin', 'hr'].includes(evaluator3.role);
        notifyUsersWithEmail({
          users: [evaluator3],
          notificationType: 'pe_evaluator3_review',
          title: 'Performance Evaluation Ready for Your Review',
          message: `Evaluator 2 has agreed with the supervisor rating for ${employeeName}'s ${evaluationTypeLabel} evaluation. Please complete your review.`,
          link: isAdminOrHR ? '/admin/performance' : '/employee/performance',
          eventKeyPrefix: buildNotificationEventKey('pe_evaluator3_review', pe._id, `evaluator3_${pe.evaluator3Id}`),
          emailSubject: `Action required: Review ${employeeName}'s ${evaluationTypeLabel} evaluation`,
          emailHtml: () => buildSimpleEmailHtml({
            title: `Your turn: Review ${employeeName}'s evaluation`,
            message: `Evaluator 2 has agreed with the supervisor rating for <strong>${employeeName}</strong>'s <strong>${evaluationTypeLabel}</strong> evaluation (<strong>${periodLabel}</strong>). Please complete your Evaluator 3 review.`,
            buttonLabel: 'Review evaluation',
            buttonLink: isAdminOrHR ? '/admin/performance' : '/employee/performance',
          }),
        })
      }
    } else if (pe.status === 'under-review') {
      await notifyUnderReview(pe)
    }

    return pe
  })
}

export const agreeEvaluator3Rating = async (peId, userId) => {
  return withOptimisticRetry(async () => {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe)
      throw Object.assign(new Error('PE not found'), { status: 404 })
    if (!pe.evaluator3Id || String(pe.evaluator3Id) !== String(userId))
      throw Object.assign(new Error('Forbidden'), { status: 403 })
    if (pe.status !== 'evaluator3-review')
      throw Object.assign(
        new Error('Evaluator 3 rating is not open for this PE'),
        { status: 400 }
      )
    if (pe.scoresLockedAt) {
      throw Object.assign(
        new Error('Scores are locked for this evaluation'),
        { status: 400 }
      )
    }

    // =========================================================================
    // Copy Evaluator 2's scores to Evaluator 3 scores (with fallback to Evaluator 1)
    // =========================================================================
    const e2Scores = pe.evaluator2Scores
    const e1Scores = pe.scores
    pe.evaluator3Scores = {}
    const evaluatorScoringKeys = getEvaluatorScoringKeysForRole(pe.isLeadershipRole)
    const priorScoreMap = Object.fromEntries(evaluatorScoringKeys.map(key => [
      key,
      e2Scores?.[key] ?? e1Scores?.[key]?.supervisor,
    ]))
    assertCompleteFlatScores(priorScoreMap, evaluatorScoringKeys, 'Evaluator 3 agreement')
    for (const key of evaluatorScoringKeys) {
      pe.evaluator3Scores[key] = priorScoreMap[key]
    }

    // =========================================================================
    // Set agreement flags
    // =========================================================================
    pe.evaluator3AgreedWithEvaluator2 = true
    pe.evaluator3AgreedAt = new Date()
    pe.evaluator3RatedAt = new Date()
    pe.evaluator3RatedBy = userId

    // =========================================================================
    // Recalculate scores and transition to under-review
    // =========================================================================
    const total = computeScoreWithFallback(pe.evaluator3Scores, pe.scores, pe.evaluator2Scores, pe.isLeadershipRole)

    if (total < 0 || total > 100) {
      throw Object.assign(
        new Error(`Total score must be between 0 and 100, got ${total}`),
        { status: 400 }
      )
    }

    pe.totalScore = total
    pe.overallRating = computeGrade(total)
    pe.meetsStandard = meetsStandardPass(pe.overallRating, pe.classification)
    // Disposition will be set later at the appropriate stage:
    // - Regular employees: after deliberation confirmation
    // - Non-Regular employees: after acknowledgment
    // Removed early disposition setting to prevent misleading displays

    // Transition to under-review after Evaluator 3 agrees
    pe.status = 'under-review'
    pe.underReviewAt = new Date()

    await pe.save()

    // Notify employee that evaluation is ready for acknowledgment
    await notifyUnderReview(pe)

    return pe
  })
}

export const requestDiscussion = async (peId, userId, reason = '') => {
  try {
    const pe = await PerformanceEvaluation.findById(peId)
      .populate('employeeId', 'personalInfo email contactInfo')
      .populate('evaluator1Id', 'personalInfo email contactInfo')
    if (!pe)
      throw Object.assign(new Error('PE not found'), { status: 404 })

    // Only the assigned employee can request a discussion
    const isEmployee = getRefId(pe.employeeId) === String(userId)
    if (!isEmployee) {
      throw Object.assign(
        new Error('Only the assigned employee may request a discussion'),
        { status: 403 }
      )
    }

    // Reject if PE is already acknowledged, deliberation, or completed
    if (['acknowledged', 'deliberation', 'completed'].includes(pe.status)) {
      throw Object.assign(
        new Error('PE has already been acknowledged'),
        { status: 409 }
      )
    }

    // Set discussionRequestedAt idempotently (no-op if already set)
    if (!pe.discussionRequestedAt) {
      pe.discussionRequestedAt = new Date()
    }
    if (!pe.slaStartDiscussion) {
      startDiscussionSLA(pe, pe.discussionRequestedAt)
    }

    // A pending discussion blocks employee acknowledgment, so pause the
    // employee-facing acknowledgment timer until Evaluator 1 responds.
    pauseAcknowledgmentSLA(pe)

    pe.discussionNotes = typeof reason === 'string' ? reason.trim() : ''
    await pe.save()

    const evaluator1Id = pe.evaluator1Id?._id ?? pe.evaluator1Id ?? pe.evaluatorId
    if (evaluator1Id) {
      const employeeName = getUserDisplayName(pe.employeeId, 'Employee')
      const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
      const evaluatorQuery = User.findById(evaluator1Id)
      const evaluator1 = evaluatorQuery?.select
        ? await evaluatorQuery
          .select('personalInfo email contactInfo role')
          .lean()
        : null

      notifyUsersWithEmail({
        users: evaluator1 ? [evaluator1] : [],
        notificationType: 'pe_discussion_requested',
        title: 'Discussion Requested',
        message: `${employeeName} requested a discussion for their ${evaluationTypeLabel} performance evaluation.`,
        link: getPerformanceLinkForUser(evaluator1),
        eventKeyPrefix: buildNotificationEventKey('pe_discussion_requested', pe._id),
        emailSubject: '[PE] Discussion Requested',
        emailHtml: () => buildSimpleEmailHtml({
          title: 'Discussion Requested',
          message: `${employeeName} requested a discussion for their ${evaluationTypeLabel} performance evaluation. Please complete the discussion and mark it as done.`,
          buttonLabel: 'Open Performance Module',
          buttonLink: getPerformanceLinkForUser(evaluator1),
        }),
      }).catch((notifyErr) => {
        logger.error(`PE discussion request notification error for ${peId}: ${notifyErr.message}`)
      })
    }

    return pe
  } catch (error) {
    logger.error(`requestDiscussion error: ${error.message}`)
    throw error
  }
}

export const requestDeliberationDiscussion = async (peId, userId, reason = '') => {
  try {
    const pe = await PerformanceEvaluation.findById(peId)
      .populate('employeeId', 'personalInfo email contactInfo')
    if (!pe)
      throw Object.assign(new Error('PE not found'), { status: 404 })

    // Only the assigned employee can request a deliberation discussion
    const isEmployee = getRefId(pe.employeeId) === String(userId)
    if (!isEmployee) {
      throw Object.assign(
        new Error('Only the assigned employee may request a deliberation discussion'),
        { status: 403 }
      )
    }

    // Only allow at deliberation status
    if (pe.status !== 'deliberation') {
      throw Object.assign(
        new Error('Deliberation discussion can only be requested during deliberation status'),
        { status: 409 }
      )
    }

    // Set deliberationDiscussionRequestedAt idempotently (no-op if already set)
    if (!pe.deliberationDiscussionRequestedAt) {
      pe.deliberationDiscussionRequestedAt = new Date()
    }

    await pe.save()

    // Notify HR/Admin recipients
    const employeeName = getUserDisplayName(pe.employeeId, 'Employee')
    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
    const admins = await getAdminRecipients(pe)

    if (admins.length > 0) {
      notifyUsersWithEmail({
        users: admins,
        notificationType: 'pe_deliberation_discussion_requested',
        title: 'Deliberation Discussion Requested',
        message: `${employeeName} requested a discussion regarding their deliberation for ${evaluationTypeLabel} performance evaluation.`,
        link: '/admin/performance',
        eventKeyPrefix: buildNotificationEventKey('pe_deliberation_discussion_requested', pe._id),
        emailSubject: '[PE] Deliberation Discussion Requested',
        emailHtml: () => buildSimpleEmailHtml({
          title: 'Deliberation Discussion Requested',
          message: `${employeeName} requested a discussion regarding their deliberation for ${evaluationTypeLabel} performance evaluation. Please review the deliberation and respond to the employee.`,
          buttonLabel: 'Open Performance Module',
          buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
        }),
      }).catch((notifyErr) => {
        logger.error(`PE deliberation discussion request notification error for ${peId}: ${notifyErr.message}`)
      })
    }

    return pe
  } catch (error) {
    logger.error(`requestDeliberationDiscussion error: ${error.message}`)
    throw error
  }
}

/**
 * Starts deliberation for a Regular employee's PE.
 * Validates that all evaluators and HR have rated before allowing the transition.
 *
 * @param {string} peId - PE ID
 * @param {string} userId - User ID of the HR/Admin starting deliberation
 * @returns {Promise<Object>} Updated PE document
 */
export const startDeliberation = async (peId, userId) => {
  try {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe) {
      throw Object.assign(new Error('PE not found'), { status: 404 })
    }

    // Validate status must be under-review
    if (pe.status !== 'under-review') {
      throw Object.assign(
        new Error('PE must be in under-review status to start deliberation'),
        { status: 409 }
      )
    }

    // Validate classification must be Regular (or Rank & File)
    if (pe.classification !== 'Regular' && pe.classification !== 'Rank & File') {
      throw Object.assign(
        new Error('Deliberation is only available for Regular employees'),
        { status: 409 }
      )
    }

    // Validate all assigned evaluators have submitted ratings (reuse existing logic)
    const evaluatorCount = Number(pe.evaluatorCount) || getAssignedEvaluatorIds(pe).length || 1
    const allEvaluatorsSubmitted = (() => {
      if (evaluatorCount === 1) {
        return pe.supervisorRatedAt != null
      } else if (evaluatorCount === 2) {
        return pe.supervisorRatedAt != null && pe.evaluator2RatedAt != null
      } else if (evaluatorCount === 3) {
        return pe.supervisorRatedAt != null && pe.evaluator2RatedAt != null && pe.evaluator3RatedAt != null
      }
      return false
    })()

    if (!allEvaluatorsSubmitted) {
      throw Object.assign(
        new Error('All assigned evaluators must submit ratings before deliberation'),
        { status: 409 }
      )
    }

    // Validate HR has rated adherenceCRR
    if (!pe.scores?.adherenceCRR?.hr && !pe.hrReviewedAt) {
      throw Object.assign(
        new Error('HR must rate Attendance & Punctuality (adherenceCRR) before deliberation'),
        { status: 409 }
      )
    }

    assertResolvedEvaluationComplete(pe, 'Management deliberation')

    // Transition to deliberation
    pe.status = 'deliberation'
    pe.deliberationStartedAt = new Date()
    pe.deliberationStartedBy = userId
    await pe.save()

    // Send notifications to employee and evaluators
    const employee = await User.findById(pe.employeeId)
    const evaluatorIds = getAssignedEvaluatorIds(pe)
    const evaluators = await User.find({ _id: { $in: evaluatorIds } })
    const employeeName = getUserDisplayName(employee, 'Employee')
    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)

    const notificationRecipients = []
    if (employee) notificationRecipients.push({ user: employee, type: 'employee' })
    evaluators.forEach(evaluator => notificationRecipients.push({ user: evaluator, type: 'evaluator' }))

    // Send emails to employee and evaluators
    for (const recipient of notificationRecipients) {
      if (recipient.user?.email) {
        sendEmail({
          to: recipient.user.email,
          subject: '[PE] Management Deliberation Started',
          html: buildSimpleEmailHtml({
            title: 'Management Deliberation Started',
            message: `Management deliberation has started for ${employeeName}'s ${evaluationTypeLabel} performance evaluation. You will be notified when the deliberation is confirmed.`,
             buttonLink: recipient.type === 'employee'
               ? '/employee/performance'
               : getPerformanceLinkForUser(recipient.user),
          }),
        }).catch(err =>
          logger.error(`PE deliberation start email error for ${recipient.type}: ${err.message}`)
        )
      }
    }

    // Send in-app notifications to employee and evaluators
    for (const recipient of notificationRecipients) {
      await createNotificationSafe({
        userId: recipient.user._id,
        type: 'pe_deliberation_started',
        title: 'Management Deliberation Started',
        message: `Management deliberation has started for ${employeeName}'s ${evaluationTypeLabel} evaluation.`,
         link: recipient.type === 'employee'
           ? '/employee/performance'
           : getPerformanceLinkForUser(recipient.user),
        eventKey: buildNotificationEventKey('pe_deliberation_started', pe._id),
      }).catch(err =>
        logger.error(`PE deliberation start in-app notification error for ${recipient.type}: ${err.message}`)
      )
    }

    logger.info(`Deliberation started for PE ${peId} by user ${userId}`)
    return pe
  } catch (error) {
    logger.error(`startDeliberation error: ${error.message}`)
    throw error
  }
}

/**
 * Count PEs eligible for bulk deliberation without executing.
 * Finds all PEs in under-review status with all evaluators and HR ratings complete.
 *
 * @returns {Promise<Object>} Object with count of eligible PEs
 */
const normalizeBulkDeliberationCountry = (value) => {
  const requested = typeof value === 'string' ? value.trim().toLocaleLowerCase() : ''
  return EMPLOYMENT_COUNTRY_VALUES.find(country => country.toLocaleLowerCase() === requested) ?? null
}

const getBulkDeliberationCountryFilter = async (countryOfEmployment) => {
  const normalizedCountry = normalizeBulkDeliberationCountry(countryOfEmployment)
  if (!normalizedCountry) {
    throw Object.assign(new Error('Select a valid country of employment before continuing.'), { status: 400 })
  }

  // Archived employees retain their PE history but are excluded from the
  // active country deliberation cohort.
  const employeeIds = await User.distinct('_id', {
    countryOfEmployment: normalizedCountry,
    isArchived: { $ne: true },
  })
  return { countryOfEmployment: normalizedCountry, filter: { employeeId: { $in: employeeIds } } }
}

const getBulkDeliberationReadiness = (evaluations) => {
  const notUnderReview = evaluations.filter(pe => pe.status !== 'under-review')
  if (notUnderReview.length) return { notUnderReview, notReady: [] }

  const notReady = evaluations.filter(pe => {
    const evaluatorCount = Number(pe.evaluatorCount) || 1
    const submittedAt = [pe.supervisorRatedAt, pe.evaluator2RatedAt, pe.evaluator3RatedAt]
    const allEvaluatorsSubmitted = evaluatorCount >= 1 && evaluatorCount <= 3 &&
      submittedAt.slice(0, evaluatorCount).every(value => value != null)
    const hrComplete = pe.scores?.adherenceCRR?.hr != null && pe.hrReviewedAt != null
    try {
      assertResolvedEvaluationComplete(pe, 'Management deliberation')
      return !allEvaluatorsSubmitted || !hrComplete
    } catch {
      return true
    }
  })
  return { notUnderReview, notReady }
}

const summarizeBulkDeliberationBlocker = (pe, blockerType) => {
  const employee = pe.employeeId && typeof pe.employeeId === 'object' ? pe.employeeId : null
  const employeeName = [employee?.personalInfo?.firstName, employee?.personalInfo?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim() || 'Employee name unavailable'

  let reason
  if (blockerType === 'not-under-review') {
    reason = 'Complete the current evaluation step before deliberation.'
  } else {
    const evaluatorCount = Number(pe.evaluatorCount) || 1
    const ratedAt = [pe.supervisorRatedAt, pe.evaluator2RatedAt, pe.evaluator3RatedAt]
    const pendingRatings = ratedAt
      .slice(0, evaluatorCount)
      .flatMap((submittedAt, index) => submittedAt ? [] : [index === 0 ? 'Supervisor rating' : `Evaluator ${index + 1} rating`])
    if (pe.scores?.adherenceCRR?.hr == null || !pe.hrReviewedAt) pendingRatings.push('HR review')
    try {
      assertResolvedEvaluationComplete(pe, 'Management deliberation')
    } catch {
      pendingRatings.push('Required factor scores')
    }
    reason = pendingRatings.length ? `Pending: ${[...new Set(pendingRatings)].join(', ')}.` : 'Required ratings are incomplete.'
  }

  return {
    id: String(pe._id),
    employeeName,
    evaluationType: pe.evaluationType,
    status: pe.status,
    periodFrom: pe.periodFrom,
    periodTo: pe.periodTo,
    reason,
  }
}

const throwIfBulkDeliberationBlocked = ({ notUnderReview, notReady }) => {
  if (notUnderReview.length) {
    throw Object.assign(
      new Error(`Cannot start bulk deliberation. ${notUnderReview.length} PE(s) are still in progress. All 1st-half/2nd-half Regular PEs must be in under-review status.`),
      { status: 400 }
    )
  }
  if (notReady.length) {
    throw Object.assign(
      new Error(`Cannot start bulk deliberation. ${notReady.length} PEs are not fully rated. All evaluators and HR must complete ratings.`),
      { status: 400 }
    )
  }
}

export const countEligibleForBulkDeliberation = async (countryOfEmployment) => {
  try {
    const normalized = await getBulkDeliberationCountryFilter(countryOfEmployment)
    countryOfEmployment = normalized.countryOfEmployment
    const countryFilter = normalized.filter
    // FIRST: Find ALL active 1st-half/2nd-half Regular PEs (any status except completed/acknowledged/deliberation)
    const activePEQuery = PerformanceEvaluation.find({
      ...countryFilter,
      status: { $nin: ['deliberation', 'acknowledged', 'completed', 'administratively-closed'] },
      classification: { $in: ['Regular', 'Rank & File'] },
      evaluationType: { $in: ['1st-half', '2nd-half'] },
    })
    const allActivePEs = await (typeof activePEQuery.populate === 'function'
      ? activePEQuery.populate('employeeId', 'personalInfo.firstName personalInfo.lastName')
      : activePEQuery)

    const readiness = getBulkDeliberationReadiness(allActivePEs)
    if (readiness.notUnderReview.length > 0) {
      // Some PEs are NOT in under-review (still in supervisor-rating, evaluator-review, etc.)
      return { 
        count: 0, 
        countryOfEmployment,
        blocked: true,
        reason: `Cannot start bulk deliberation. ${readiness.notUnderReview.length} PE(s) are still in progress (not in under-review status). All 1st-half/2nd-half Regular PEs must reach under-review status first.`,
        notReadyCount: readiness.notUnderReview.length,
        blockerType: 'not-under-review',
        blockingEvaluations: readiness.notUnderReview.map(pe => summarizeBulkDeliberationBlocker(pe, 'not-under-review')),
      }
    }

    // THIRD: Now check which under-review PEs are actually ready (all ratings + HR review complete)
    if (readiness.notReady.length > 0) {
      // Some PEs are under-review but NOT fully ready (missing ratings or HR review)
      return { 
        count: 0, 
        countryOfEmployment,
        blocked: true,
        reason: `Cannot start bulk deliberation. ${readiness.notReady.length} PE(s) in under-review are not fully rated. All evaluators and HR must complete their ratings.`,
        notReadyCount: readiness.notReady.length,
        blockerType: 'incomplete-ratings',
        blockingEvaluations: readiness.notReady.map(pe => summarizeBulkDeliberationBlocker(pe, 'incomplete-ratings')),
      }
    }

    // All PEs are under-review AND all ratings/HR review are complete
    const count = allActivePEs.length

    return { count, countryOfEmployment, blocked: false }
  } catch (error) {
    logger.error(`countEligibleForBulkDeliberation error: ${error.message}`)
    throw error
  }
}

/**
 * Bulk starts deliberation for all Regular/Rank & File PEs ready for deliberation.
 * Finds all PEs in under-review status with all evaluators and HR ratings complete.
 *
 * @param {string} userId - User ID of the HR/Admin starting deliberation
 * @returns {Promise<Object>} Object with count of PEs updated and list of updated PE IDs
 */
export const bulkStartDeliberation = async (userId, countryOfEmployment) => {
  try {
    const normalized = await getBulkDeliberationCountryFilter(countryOfEmployment)
    countryOfEmployment = normalized.countryOfEmployment
    const filter = {
      ...normalized.filter,
      status: { $nin: ['deliberation', 'acknowledged', 'completed', 'administratively-closed'] },
      classification: { $in: ['Regular', 'Rank & File'] },
      evaluationType: { $in: ['1st-half', '2nd-half'] },
    }

    const session = await mongoose.startSession()
    let pendingPEs = []
    try {
      await session.withTransaction(async () => {
        pendingPEs = await PerformanceEvaluation.find(filter).session(session)
        throwIfBulkDeliberationBlocked(getBulkDeliberationReadiness(pendingPEs))

        for (const pe of pendingPEs) {
          assertResolvedEvaluationComplete(pe, 'Management deliberation')
          pe.status = 'deliberation'
          pe.deliberationStartedAt = new Date()
          pe.deliberationStartedBy = userId
          await pe.save({ session })
        }
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' })
    } finally {
      await session.endSession()
    }

    if (pendingPEs.length === 0) {
      return { count: 0, updatedIds: [], countryOfEmployment }
    }

    const updatedIds = pendingPEs.map(pe => pe._id)
    for (const pe of pendingPEs) {
      try {
        const employee = await User.findById(pe.employeeId)
        const evaluatorIds = getAssignedEvaluatorIds(pe)
        const evaluators = await User.find({ _id: { $in: evaluatorIds } })
        const employeeName = getUserDisplayName(employee, 'Employee')
        const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
        const notificationRecipients = []
        if (employee) notificationRecipients.push({ user: employee, type: 'employee' })
        evaluators.forEach(evaluator => notificationRecipients.push({ user: evaluator, type: 'evaluator' }))

        for (const recipient of notificationRecipients) {
          if (recipient.user?.email) {
            sendEmail({
              to: recipient.user.email,
              subject: '[PE] Management Deliberation Started',
              html: buildSimpleEmailHtml({
                title: 'Management Deliberation Started',
                message: "Management deliberation has started for " + employeeName + "'s " + evaluationTypeLabel + " performance evaluation. You will be notified when the deliberation is confirmed.",
                buttonLink: recipient.type === 'employee'
                  ? '/employee/performance'
                  : getPerformanceLinkForUser(recipient.user),
              }),
            }).catch(err =>
              logger.error("PE bulk deliberation start email error for " + recipient.type + ": " + err.message)
            )
          }
        }

        for (const recipient of notificationRecipients) {
          await createNotificationSafe({
            userId: recipient.user._id,
            type: 'pe_deliberation_started',
            title: 'Management Deliberation Started',
            message: "Management deliberation has started for " + employeeName + "'s " + evaluationTypeLabel + " evaluation.",
            link: recipient.type === 'employee'
              ? '/employee/performance'
              : getPerformanceLinkForUser(recipient.user),
            eventKey: buildNotificationEventKey('pe_deliberation_started', pe._id),
          }).catch(err =>
            logger.error("PE bulk deliberation start in-app notification error for " + recipient.type + ": " + err.message)
          )
        }
      } catch (error) {
        logger.error("Bulk deliberation notification error for PE " + pe._id + ": " + error.message)
      }
    }

    logger.info("Bulk deliberation started for " + pendingPEs.length + " PEs by user " + userId)
    return { count: pendingPEs.length, updatedIds, countryOfEmployment }
  } catch (error) {
    logger.error("bulkStartDeliberation error: " + error.message)
    throw error
  }
}
/**
 * Marks a deliberation-stage discussion as done.
 * Only HR/Admin or assigned evaluators can mark it done.
 *
 * @param {string} peId - PE ID
 * @param {string} doneBy - User ID marking the discussion as done
 * @returns {Promise<Object>} Updated PE document
 */
export const markDeliberationDiscussionDone = async (peId, doneBy) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(doneBy)) {
      throw Object.assign(new Error('Invalid doneBy user ID'), { status: 400 })
    }

    const pe = await PerformanceEvaluation.findById(peId)
      .populate('employeeId', 'personalInfo email contactInfo')
      .populate('evaluator1Id', 'personalInfo email contactInfo')
      .populate('evaluator2Id', 'personalInfo email contactInfo')
      .populate('evaluator3Id', 'personalInfo email contactInfo')
      .lean(false)

    if (!pe) {
      throw Object.assign(new Error('Performance evaluation not found'), { status: 404 })
    }

    // Validate status is deliberation
    if (pe.status !== 'deliberation') {
      throw Object.assign(
        new Error('Deliberation discussion can only be marked done during deliberation status'),
        { status: 409 }
      )
    }

    // Validate discussion has been requested
    if (!pe.deliberationDiscussionRequestedAt) {
      throw Object.assign(
        new Error('Deliberation discussion must be requested before it can be marked done'),
        { status: 409 }
      )
    }

    // Validate discussion hasn't already been marked done
    if (pe.deliberationDiscussionDoneAt) {
      throw Object.assign(
        new Error('Deliberation discussion has already been marked done'),
        { status: 409 }
      )
    }

    // Fetch the user who is marking discussion done to validate assignment/role
    const doneByUser = await User.findById(doneBy)
      .select('_id role positionTitle roles')
      .lean()

    if (!doneByUser) {
      throw Object.assign(new Error('User not found'), { status: 400 })
    }

    const isHrAdmin = hasAdminOrHrRole(doneByUser)
    const evaluator1Id = pe.evaluator1Id?._id ?? pe.evaluator1Id
    const evaluator2Id = pe.evaluator2Id?._id ?? pe.evaluator2Id
    const evaluator3Id = pe.evaluator3Id?._id ?? pe.evaluator3Id
    const isEvaluator1 = evaluator1Id && String(evaluator1Id) === String(doneBy)
    const isEvaluator2 = evaluator2Id && String(evaluator2Id) === String(doneBy)
    const isEvaluator3 = evaluator3Id && String(evaluator3Id) === String(doneBy)
    const isAssignedEvaluator = isEvaluator1 || isEvaluator2 || isEvaluator3

    if (!isHrAdmin && !isAssignedEvaluator) {
      throw Object.assign(
        new Error('Only HR Admin or assigned evaluators can mark deliberation discussion done'),
        { status: 403 }
      )
    }

    // Mark discussion as done and transition to acknowledged status
    pe.deliberationDiscussionDoneAt = new Date()
    pe.deliberationDiscussionDoneBy = doneBy
    pe.status = 'acknowledged'
    await pe.save()

    // Notify employee that deliberation discussion is complete
    const employeeName = getUserDisplayName(pe.employeeId, 'Employee')
    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)

    if (pe.employeeId) {
      notifyUsersWithEmail({
        users: [pe.employeeId],
        notificationType: 'pe_deliberation_discussion_done',
        title: 'Deliberation discussion complete',
        message: `Your deliberation discussion for your ${evaluationTypeLabel} performance evaluation has been completed. Please acknowledge your evaluation.`,
        link: '/employee/performance',
        eventKeyPrefix: buildNotificationEventKey('pe_deliberation_discussion_done', pe._id, `employee_${pe.employeeId}`),
        emailSubject: 'Your deliberation discussion is complete',
        emailHtml: () => buildSimpleEmailHtml({
          title: 'Deliberation Discussion Complete',
          message: `Hi ${employeeName},<br/><br/>Your deliberation discussion for your ${evaluationTypeLabel} performance evaluation has been completed. Please log in to acknowledge your evaluation.`,
          buttonLabel: 'View Evaluation',
          buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
        }),
      }).catch(err => logger.error(`PE deliberation discussion done notification error: ${err.message}`))
    }

    logger.info(`Deliberation discussion marked done for PE ${peId} by user ${doneBy}`)
    return pe
  } catch (error) {
    logger.error(`markDeliberationDiscussionDone error: ${error.message}`)
    throw error
  }
}

export const confirmDeliberation = async (
  peId,
  userId,
  deliberationScore,
  deliberationScores = null,
  deliberationComments = null,
  deliberationRemarks = null,
  user = null
) => {
  try {
    // Validate deliberationScore range FIRST — before any DB access
    const numericScore = Number(deliberationScore)
    if (Number.isNaN(numericScore)) {
      throw Object.assign(new Error('Invalid deliberation score'), { status: 400 })
    }

    if (numericScore < 0 || numericScore > 100) {
      throw Object.assign(
        new Error('deliberationScore must be between 0 and 100'),
        { status: 400 }
      )
    }

    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe)
      throw Object.assign(new Error('PE not found'), { status: 404 })

    // Access control already verified by middleware (requireAnyAssignedEvaluator).
    // Middleware checks: isHrAdmin OR isAssignedEvaluator.
    // This service receives userId and checks only assigned IDs for business logic (deliberation participants).
    // To support both HR Admin and evaluators, we don't re-check here — middleware is the gate.

    // HR-only factor authorization check: adherenceCRR can only be changed by HR users
    if (deliberationScores && deliberationScores['adherenceCRR'] !== undefined) {
      const isHRAdmin = hasAdminOrHrRole(user)
      if (!isHRAdmin) {
        throw Object.assign(
          new Error('Attendance & Punctuality (adherenceCRR) can only be changed by HR Admin'),
          { status: 403 }
        )
      }
    }

    if (pe.status === 'completed') {
      throw Object.assign(
        new Error('This PE has already been completed'),
        { status: 409 }
      )
    }

    if (pe.status !== 'deliberation') {
      throw Object.assign(
        new Error('Deliberation is not open for this PE'),
        { status: 409 }
      )
    }

    const resolvedScores = assertResolvedEvaluationComplete(pe, 'Management deliberation')
    const deliberationScoringKeys = getScoringKeysForRole(pe.isLeadershipRole)
    assertSubmittedScoresAreSupported(
      deliberationScores || {},
      deliberationScoringKeys,
      'Management deliberation'
    )

    const changedDeliberationKeys = Object.keys(deliberationScores || {}).filter(
      key => Number(deliberationScores[key]) !== Number(resolvedScores[key])
    )
    const missingDeliberationComment = changedDeliberationKeys.find(
      key => String(deliberationComments?.[key] ?? '').trim().length < 10
    )
    if (missingDeliberationComment) {
      throw Object.assign(
        new Error(`Management deliberation comment is required (minimum 10 characters) for: ${missingDeliberationComment}`),
        { status: 400 }
      )
    }
    if (changedDeliberationKeys.length > 0 && String(deliberationRemarks ?? '').trim().length < 10) {
      throw Object.assign(
        new Error('Management deliberation overall comment is required (minimum 10 characters) when scores change'),
        { status: 400 }
      )
    }

    const calculatedDeliberationTotal = deliberationScoringKeys.reduce((sum, key) => {
      const value = hasSubmittedScore(deliberationScores?.[key])
        ? deliberationScores[key]
        : resolvedScores[key]
      return sum + Number(value)
    }, 0)
    if (Math.abs(numericScore - calculatedDeliberationTotal) > 0.000001) {
      throw Object.assign(
        new Error(`Deliberation total does not match the completed factor ratings (expected ${calculatedDeliberationTotal})`),
        { status: 400 }
      )
    }

    const previousTotalScore = pe.totalScore
    const scoreChanged = numericScore !== previousTotalScore

    pe.deliberationScore = numericScore
    pe.deliberationConfirmedAt = new Date()
    pe.deliberationConfirmedBy = userId

    // Save per-factor scores and comments if provided (for HR override of adherenceCRR)
    if (deliberationScores) {
      pe.deliberationScores = deliberationScores
    }
    if (deliberationComments) {
      pe.deliberationComments = deliberationComments
    }
    if (deliberationRemarks) {
      pe.deliberationRemarks = deliberationRemarks
    }

    // Status transition: stay in deliberation for employee to acknowledge
    // (Only Regular employees go through deliberation)
    pe.status = 'deliberation'

    await pe.save()

    // PART 2: Send notifications based on score change
    const employee = await User.findById(pe.employeeId)
    const evaluator1Id = pe.evaluator1Id?._id ?? pe.evaluator1Id
    const evaluator1 = evaluator1Id ? await User.findById(evaluator1Id) : null
    const evaluator2Id = pe.evaluator2Id?._id ?? pe.evaluator2Id
    const evaluator2 = evaluator2Id ? await User.findById(evaluator2Id) : null
    const evaluator3Id = pe.evaluator3Id?._id ?? pe.evaluator3Id
    const evaluator3 = evaluator3Id ? await User.findById(evaluator3Id) : null
    const employeeName = getUserDisplayName(employee, 'Employee')

    if (scoreChanged) {
      // When score changes: notify all evaluators only (NOT employee)
      const evaluators = [evaluator1, evaluator2, evaluator3].filter(Boolean)
      const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)

      if (evaluators.length > 0) {
        notifyUsersWithEmail({
          users: evaluators,
          notificationType: 'pe_deliberation_score_changed',
          title: 'Deliberation score changed',
          message: `The evaluation score for ${employeeName}'s ${evaluationTypeLabel} performance evaluation has been revised during deliberation from ${previousTotalScore} to ${numericScore}.`,
          link: (recipient) => getPerformanceLinkForUser(recipient),
          eventKeyPrefix: buildNotificationEventKey('pe_deliberation_score_changed', pe._id),
          emailSubject: 'Deliberation score revised',
          emailHtml: (recipient) => buildSimpleEmailHtml({
            title: 'Deliberation Score Revised',
            message: `The evaluation score for ${employeeName}'s ${evaluationTypeLabel} performance evaluation has been revised during deliberation from ${previousTotalScore} to ${numericScore} (${computeGrade(numericScore)}).`,
            buttonLabel: 'Open Performance Module',
            buttonLink: getPerformanceLinkForUser(recipient),
          }),
        }).catch(err => logger.error(`PE deliberation score change notification error: ${err.message}`))
      }
    } else {
      // When score doesn't change: notify employee and evaluator 1 (existing behavior)
      const notificationRecipients = []
      if (employee) notificationRecipients.push({ user: employee, type: 'employee' })
      if (evaluator1) notificationRecipients.push({ user: evaluator1, type: 'evaluator1' })

      const emailSubject = '[PE] Management deliberation confirmed'
      const emailTitle = 'Management Deliberation Confirmed'
      const emailMessage = `Your performance evaluation score of ${numericScore} (${computeGrade(numericScore)}) has been confirmed after management deliberation. Please review and acknowledge your results.`

      const notificationTitle = 'Management Deliberation Confirmed'
      const notificationMessage = `The evaluation score for ${employeeName} has been confirmed during deliberation.`

      // Send emails to both employee and evaluator 1
      for (const recipient of notificationRecipients) {
        if (recipient.user?.email) {
          sendEmail({
            to: recipient.user.email,
            subject: emailSubject,
            html: buildSimpleEmailHtml({
              title: emailTitle,
              message: emailMessage,
               buttonLink: recipient.type === 'employee'
                 ? '/employee/performance'
                 : getPerformanceLinkForUser(recipient.user),
            }),
          }).catch(err =>
            logger.error(`PE deliberation notification email error for ${recipient.type}: ${err.message}`)
          )
        }
      }

      // Send in-app notifications to both employee and evaluator 1
      for (const recipient of notificationRecipients) {
        await createNotificationSafe({
          userId: recipient.user._id,
          type: 'pe_deliberation_confirmed',
          title: notificationTitle,
          message: notificationMessage,
           link: recipient.type === 'employee'
             ? '/employee/performance'
             : getPerformanceLinkForUser(recipient.user),
          eventKey: buildNotificationEventKey('pe_deliberation_confirmed', pe._id),
        }).catch(err =>
          logger.error(`PE deliberation in-app notification error for ${recipient.type}: ${err.message}`)
        )
      }
    }

    return pe
  } catch (error) {
    logger.error(`confirmDeliberation error: ${error.message}`)
    throw error
  }
}

/**
 * PART 3: Employee acknowledgment of deliberation override
 * Called by employee to acknowledge a deliberation override (when score changed).
 * Transitions status from 'deliberation' to 'completed' and sets deliberationAcknowledgedAt.
 *
 * @param {string} peId - Performance evaluation ID
 * @param {string} userId - User ID of the employee acknowledging
 * @returns {Promise<Object>} Updated PE document
 */
export const acknowledgeDeliberation = async (peId, userId, acknowledgmentComment = null) => {
  try {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe) {
      throw Object.assign(new Error('PE not found'), { status: 404 })
    }

    // Verify the user is the employee
    const employeeId = pe.employeeId?._id ?? pe.employeeId
    if (String(employeeId) !== String(userId)) {
      throw Object.assign(new Error('Only the employee can acknowledge deliberation'), { status: 403 })
    }

    // Verify status is 'acknowledged' (discussion already marked done)
    if (pe.status !== 'acknowledged') {
      throw Object.assign(new Error('Deliberation discussion must be marked done before acknowledgment'), { status: 409 })
    }

    if (pe.deliberationScore == null) {
      throw Object.assign(new Error('Deliberation score not set'), { status: 400 })
    }

    // Verify deliberationAcknowledgedAt is not already set
    if (pe.deliberationAcknowledgedAt != null) {
      throw Object.assign(new Error('Deliberation already acknowledged'), { status: 409 })
    }

    // Verify mandatory discussion gate: discussion must be requested AND marked done
    if (!pe.deliberationDiscussionRequestedAt) {
      throw Object.assign(
        new Error('Deliberation discussion must be requested before acknowledgment'),
        { status: 409 }
      )
    }

    if (!pe.deliberationDiscussionDoneAt) {
      throw Object.assign(
        new Error('Deliberation discussion must be completed before acknowledgment'),
        { status: 409 }
      )
    }

    // Set acknowledgment timestamp and transition to completed
    pe.deliberationAcknowledgedAt = new Date()
    pe.status = 'completed'
    pe.completedAt = new Date()

    // Store employee acknowledgment comment if provided
    if (acknowledgmentComment) {
      pe.acknowledgmentComment = acknowledgmentComment
    }

    await pe.save()

    // Notify admins that employee has acknowledged deliberation override
    const employee = await User.findById(pe.employeeId).select('personalInfo email').lean()
    const employeeName = getUserDisplayName(employee, 'Employee')
    const admins = await getAdminRecipients(pe)

    if (admins.length > 0) {
      notifyUsersWithEmail({
        users: admins,
        notificationType: 'pe_acknowledged',
        title: 'Deliberation override acknowledged',
        message: `${employeeName} has acknowledged their deliberation override for ${getEvaluationTypeLabel(pe.evaluationType)} performance evaluation.`,
        link: '/admin/performance',
        eventKeyPrefix: buildNotificationEventKey('pe_acknowledged', pe._id),
        emailSubject: '[PE] Deliberation override acknowledged',
        emailHtml: () => buildSimpleEmailHtml({
          title: 'Deliberation Override Acknowledged',
          message: `${employeeName} has acknowledged the deliberation override for their ${getEvaluationTypeLabel(pe.evaluationType)} performance evaluation. The evaluation is now complete.`,
          buttonLabel: 'Open Performance Module',
          buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
        }),
      }).catch(err => logger.error(`PE deliberation acknowledgment notification error: ${err.message}`))
    }

    return pe
  } catch (error) {
    logger.error(`acknowledgeDeliberation error: ${error.message}`)
    throw error
  }
}

/**
 * Fetches a paginated list of performance evaluations in deliberation status.
 * Non-HR users see only PEs where they are assigned as one of the three evaluators.
 * HR Admins see all deliberation-status PEs.
 *
 * @param {string} userId - The user ID making the request
 * @param {boolean} isHrAdmin - Whether the user has HR/Admin role
 * @param {object} filters - Query filters
 * @param {number} filters.page - Page number (default: 1)
 * @param {number} filters.limit - Items per page (default: 20)
 * @param {string} [filters.department] - Optional department filter for employee's department
 * @returns {Promise<object>} Paginated response with data array and pagination metadata
 *
 * Requirements: 5.1, 5.2, 5.5, 13.6
 */
export const getDeliberationList = async (userId, isHrAdmin, filters = {}) => {
  try {
    const { page, limit, department } = filters
    const { skip, limit: lim, page: p } = paginate(page, limit ?? 20)

    // Build base filter for deliberation status
    let filter = { status: 'deliberation' }

    // For non-HR users, apply $or evaluator filter to show only PEs where user is an assigned evaluator
    if (!isHrAdmin) {
      filter = {
        ...filter,
        $or: [
          { evaluator1Id: userId },
          { evaluator2Id: userId },
          { evaluator3Id: userId },
        ],
      }
    }

    // Fetch all matching PEs (we'll apply department filter after population)
    const [items, total] = await Promise.all([
      PerformanceEvaluation.find(filter)
        .populate('employeeId')
        .populate('evaluator1Id')
        .populate('evaluator2Id')
        .populate('evaluator3Id')
        .sort({ createdAt: -1 })
        .lean(),
      PerformanceEvaluation.countDocuments(filter),
    ])

    // Filter by department if provided (after population so we can access employeeId.department)
    let filtered = items
    if (department && typeof department === 'string' && department.trim()) {
      const deptTrim = department.trim()
      filtered = items.filter(pe => pe.employeeId?.department === deptTrim)
    }

    // Apply pagination to filtered results
    const paginatedItems = filtered.slice(skip, skip + lim)
    const totalFiltered = filtered.length

    // Transform items to match expected response format with evaluator score details
    const data = paginatedItems.map(pe => {
      // Compute total scores per evaluator using fallback chain
      const scoringKeys = getScoringKeysForRole(pe.isLeadershipRole)
      const evaluator1Total = computeActiveTotal(pe)
      const evaluator2Total = pe.evaluator2Scores
        ? scoringKeys.reduce((sum, key) => sum + (pe.evaluator2Scores[key] ?? 0), 0)
        : 0
      const evaluator3Total = pe.evaluator3Scores
        ? scoringKeys.reduce((sum, key) => sum + (pe.evaluator3Scores[key] ?? 0), 0)
        : 0

      return {
        _id: pe._id,
        employee: {
          name: pe.employeeId?.personalInfo?.fullName || 'N/A',
          department: pe.employeeId?.department || 'N/A',
          position: pe.employeeId?.positionTitle || 'N/A',
        },
        evaluator1: {
          name: pe.evaluator1Id?.personalInfo?.fullName || 'N/A',
          totalScore: evaluator1Total,
        },
        evaluator2: pe.evaluator2Id
          ? {
              name: pe.evaluator2Id.personalInfo?.fullName || 'N/A',
              totalScore: evaluator2Total,
            }
          : null,
        evaluator3: pe.evaluator3Id
          ? {
              name: pe.evaluator3Id.personalInfo?.fullName || 'N/A',
              totalScore: evaluator3Total,
            }
          : null,
        totalScore: pe.totalScore,
        evaluator2Scores: pe.evaluator2Scores || null,
        evaluator3Scores: pe.evaluator3Scores || null,
        deliberationScore: pe.deliberationScore,
        status: pe.status,
      }
    })

    return {
      data,
      total: totalFiltered,
      page: p,
      totalPages: Math.ceil(totalFiltered / lim),
    }
  } catch (error) {
    logger.error(`getDeliberationList error: ${error.message}`)
    throw error
  }
}

// Legacy function name for backward compatibility
export const getDeliberationEvaluations = async (query = {}) => {
  try {
    const filter = { status: 'deliberation' }
    const { page, limit } = query
    const { skip, limit: lim, page: p } = paginate(page, limit ?? 20)

    const [items, total] = await Promise.all([
      PerformanceEvaluation.find(filter)
        .populate('employeeId', 'personalInfo.fullName email department positionTitle')
        .populate('evaluator1Id', 'personalInfo.fullName email positionTitle')
        .populate('evaluator2Id', 'personalInfo.fullName email positionTitle')
        .populate('evaluator3Id', 'personalInfo.fullName email positionTitle')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(lim)
        .lean(),
      PerformanceEvaluation.countDocuments(filter),
    ])

    return {
      items,
      pagination: {
        total,
        page: p,
        limit: lim,
        totalPages: Math.ceil(total / lim),
        hasNextPage: p < Math.ceil(total / lim),
        hasPrevPage: p > 1,
      },
    }
  } catch (error) {
    logger.error(`getDeliberationEvaluations error: ${error.message}`)
    throw error
  }
}

export const acknowledgePE = async (peId, userId, acknowledgmentComment = null) => {
  try {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe)
      throw Object.assign(
        new Error('PE not found'), { status: 404 }
      )

    // Reject non-employee with 403
    if (getRefId(pe.employeeId) !== String(userId))
      throw Object.assign(
        new Error('Only the assigned employee may acknowledge this evaluation'),
        { status: 403 }
      )

    // Branch by classification
    // Treat 'Rank & File' as equivalent to 'Regular' for deliberation flow
    const isRegular = pe.classification === 'Regular' || pe.classification === 'Rank & File'

    if (isRegular) {
      // Regular employees: acknowledge after deliberation
      // Reject if already acknowledged/completed with 409
      if (['acknowledged', 'completed'].includes(pe.status)) {
        throw Object.assign(
          new Error('PE has already been acknowledged'),
          { status: 409 }
        )
      }

      // Require status === 'deliberation' and deliberationConfirmedAt set
      if (pe.status !== 'deliberation') {
        throw Object.assign(
          new Error(`PE must be in deliberation status before acknowledging. Current status: ${pe.status}`),
          { status: 409 }
        )
      }

      if (pe.deliberationConfirmedAt == null) {
        throw Object.assign(
          new Error('Deliberation must be confirmed before acknowledgment'),
          { status: 409 }
        )
      }

      // Set acknowledgment timestamp and transition to completed
      pe.acknowledgedAt = new Date()
      pe.acknowledgedBy = userId
      pe.status = 'completed'
      pe.completedAt = new Date()

      // Store employee acknowledgment comment if provided
      if (acknowledgmentComment) {
        pe.acknowledgmentComment = acknowledgmentComment
      }

      completeSLA(pe, 'acknowledgment')

      await pe.save()

      // Threshold enforcement using deliberationScore (always set by this point)
      try {
        const thresholdResult = deriveThresholdResult(
          pe.deliberationScore,
          pe.classification,
          pe.evaluationType
        )

        pe.totalScore = pe.deliberationScore
        pe.overallRating = computeGrade(pe.deliberationScore)
        pe.meetsStandard = thresholdResult.passed
        // Validate disposition before setting
        if (validateDisposition(thresholdResult.disposition)) {
          pe.disposition = thresholdResult.disposition
        } else {
          logger.warn(`Invalid threshold disposition "${thresholdResult.disposition}" for PE ${pe._id}, skipping disposition update`)
        }
        await pe.save()

        // Keep onboarding side-effects consistent with manual disposition updates.
        if (thresholdResult.disposition === 'fail') {
          try {
            await triggerPIP(pe.employeeId, peId)
            logger.info(`PIP triggered via acknowledged PE ${peId}`)
          } catch (pipErr) {
            logger.error(`Failed to trigger PIP from acknowledgePE: ${pipErr.message}`)
          }
        }

        if (thresholdResult.disposition === 'regularize') {
          try {
            await triggerRegularization(pe.employeeId, peId)
            logger.info(`Regularization triggered via acknowledged PE ${peId}`)
          } catch (regErr) {
            logger.error(`Failed to trigger regularization from acknowledgePE: ${regErr.message}`)
          }
        }

        sendFailDispositionNotifications(pe)
      } catch (thresholdErr) {
        logger.error(`PE threshold enforcement failed for ${peId}: ${thresholdErr.message}`)
      }
    } else {
      // Non-Regular employees: unchanged flow (acknowledge before deliberation)
      // Reject if already deliberation/completed with 409
      if (['deliberation', 'completed'].includes(pe.status)) {
        throw Object.assign(
          new Error('PE has already been acknowledged'),
          { status: 409 }
        )
      }

      const resolvedScores = assertResolvedEvaluationComplete(pe, 'Employee acknowledgment')

      // If already in acknowledged status, transition to completed
      if (pe.status === 'acknowledged') {
        pe.status = 'completed'
        pe.completedAt = new Date()
        
        // Store employee acknowledgment comment if provided
        if (acknowledgmentComment) {
          pe.acknowledgmentComment = acknowledgmentComment
        }

        completeSLA(pe, 'acknowledgment')
        
        await pe.save()

        // Non-blocking threshold enforcement
        try {
          const factors = getScoringKeysForRole(pe.isLeadershipRole)

          const totalScore = factors.reduce((sum, factor) => {
            return sum + Number(resolvedScores[factor])
          }, 0)

          const thresholdResult = deriveThresholdResult(
            totalScore,
            pe.classification,
            pe.evaluationType
          )

          if (thresholdResult && thresholdResult.disposition) {
            // Validate disposition before setting
            if (validateDisposition(thresholdResult.disposition)) {
              pe.disposition = thresholdResult.disposition
              await pe.save()
            } else {
              logger.warn(`Invalid threshold disposition "${thresholdResult.disposition}" for PE ${pe._id}, skipping disposition update`)
            }
          }
        } catch (thresholdErr) {
          logger.error(`PE threshold enforcement failed for ${peId}: ${thresholdErr.message}`)
        }

        // Send notifications to evaluators and admin/HR
        const employee = await User.findById(pe.employeeId).select('personalInfo email').lean()
        const employeeName = getUserDisplayName(employee, 'Employee')
        const admins = await getAdminRecipients(pe)

        if (admins.length > 0) {
          notifyUsersWithEmail({
            users: admins,
            notificationType: 'pe_completed',
            title: 'Performance Evaluation Completed',
            message: `${employeeName} has completed their ${getEvaluationTypeLabel(pe.evaluationType)} performance evaluation.`,
            link: '/admin/performance',
            eventKeyPrefix: buildNotificationEventKey('pe_completed', pe._id),
            emailSubject: '[PE] Performance Evaluation Completed',
            emailHtml: () => buildSimpleEmailHtml({
              title: 'Performance Evaluation Completed',
              message: `${employeeName} has completed their performance evaluation. The final disposition is ${pe.disposition || 'pending'}.`,
              buttonLabel: 'View Evaluation',
              buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
            }),
          }).catch(err => logger.error(`PE completion notification error: ${err.message}`))
        }

        logger.info(`PE ${peId} completed by user ${userId}`)
        return pe
      }

      // Reject if status ≠ under-review with 409
      if (pe.status !== 'under-review') {
        throw Object.assign(
          new Error(`PE must be in under-review status before acknowledging. Current status: ${pe.status}`),
          { status: 409 }
        )
      }

      // Require HR to rate adherenceCRR before allowing acknowledgement
      if (pe.scores?.adherenceCRR?.hr == null) {
        throw Object.assign(
          new Error('Adherence to Employee Handbook / CR&R must be rated by HR before acknowledging this evaluation'),
          { status: 400 }
        )
      }

      if (pe.discussionRequestedAt && !pe.discussionDoneAt) {
        throw Object.assign(
          new Error('Discussion must be completed before acknowledging this evaluation'),
          { status: 409 }
        )
      }

      // If discussion was never requested (skipped), auto-set discussionDoneAt
      // so downstream logic (PDF, frontend messages) treats it as completed
      if (!pe.discussionRequestedAt && !pe.discussionDoneAt) {
        pe.discussionDoneAt = new Date()
        pe.discussionDoneBy = userId
      }

      // Set acknowledgedAt, acknowledgedBy and transition to acknowledged status
      // Non-Regular employees go through acknowledged status before completion
      pe.acknowledgedAt = new Date()
      pe.acknowledgedBy = userId
      pe.status = 'acknowledged'
      completeSLA(pe, 'acknowledgment')

      // Store employee acknowledgment comment if provided
      if (acknowledgmentComment) {
        pe.acknowledgmentComment = acknowledgmentComment
      }

      // Single atomic save
      await pe.save()

      // Non-blocking threshold enforcement on acknowledged PE
      try {
        const factors = getScoringKeysForRole(pe.isLeadershipRole)

        const totalScore = factors.reduce((sum, factor) => {
          return sum + Number(resolvedScores[factor])
        }, 0)

        const thresholdResult = deriveThresholdResult(
          totalScore,
          pe.classification,
          pe.evaluationType
        )

        pe.totalScore = totalScore
        pe.overallRating = computeGrade(totalScore)
        pe.meetsStandard = thresholdResult.passed
        pe.disposition = thresholdResult.disposition
        await pe.save()

        // Keep onboarding side-effects consistent with manual disposition updates.
        if (thresholdResult.disposition === 'fail') {
          try {
            await triggerPIP(pe.employeeId, peId)
            logger.info(`PIP triggered via acknowledged PE ${peId}`)

            // Notify employee about PIP trigger
            const employee = await User.findById(pe.employeeId).select('personalInfo email').lean()
            const employeeName = getUserDisplayName(employee, 'Employee')
            if (employee?.email) {
              notifyUsersWithEmail({
                users: [employee],
                notificationType: 'pe_pip_triggered',
                title: 'Performance Improvement Plan Initiated',
                message: `Based on your performance evaluation, a Performance Improvement Plan (PIP) has been initiated for you.`,
                link: '/employee/performance',
                eventKeyPrefix: buildNotificationEventKey('pe_pip_triggered', pe._id, `employee_${pe.employeeId}`),
                emailSubject: '[PE] Performance Improvement Plan Initiated',
                emailHtml: () => buildSimpleEmailHtml({
                  title: 'Performance Improvement Plan Initiated',
                  message: `Hi ${employeeName},<br/><br/>Based on your performance evaluation results, a Performance Improvement Plan (PIP) has been initiated for you. Please contact HR for more details.`,
                  buttonLabel: 'View My Performance',
                  buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
                }),
              }).catch(err => logger.error(`PE PIP trigger notification error: ${err.message}`))
            }
          } catch (pipErr) {
            logger.error(`Failed to trigger PIP from acknowledgePE: ${pipErr.message}`)
          }
        }

        if (thresholdResult.disposition === 'regularize') {
          try {
            await triggerRegularization(pe.employeeId, peId, userId)
            logger.info(`Regularization triggered via acknowledged PE ${peId}`)

            // Notify employee about regularization trigger
            const employee = await User.findById(pe.employeeId).select('personalInfo email').lean()
            const employeeName = getUserDisplayName(employee, 'Employee')
            if (employee?.email) {
              notifyUsersWithEmail({
                users: [employee],
                notificationType: 'pe_regularization_triggered',
                title: 'Congratulations - Regularization Process Initiated',
                message: `Based on your performance evaluation, your regularization process has been initiated.`,
                link: '/employee/performance',
                eventKeyPrefix: buildNotificationEventKey('pe_regularization_triggered', pe._id, `employee_${pe.employeeId}`),
                emailSubject: '[PE] Regularization Process Initiated',
                emailHtml: () => buildSimpleEmailHtml({
                  title: 'Congratulations - Regularization Process Initiated',
                  message: `Hi ${employeeName},<br/><br/>Based on your performance evaluation results, your regularization process has been initiated. Please contact HR for more details.`,
                  buttonLabel: 'View My Performance',
                  buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
                }),
              }).catch(err => logger.error(`PE regularization trigger notification error: ${err.message}`))
            }
          } catch (regErr) {
            logger.error(`Failed to trigger regularization from acknowledgePE: ${regErr.message}`)
          }
        }

        sendFailDispositionNotifications(pe)
      } catch (thresholdErr) {
        logger.error(
          `PE threshold enforcement failed for ${peId}: ${thresholdErr.message}`
        )
        // Non-blocking: do not fail acknowledgement if threshold calc fails
      }
    }

    // Non-blocking email to evaluators and admin/HR recipients on acknowledgement
    try {
      const employee = await User.findById(pe.employeeId)
        .select('personalInfo email contactInfo')
        .lean()
      const employeeName = getUserDisplayName(employee, 'Employee')
      const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
      const evaluatorUsers = await User.find({
        _id: { $in: getAssignedEvaluatorIds(pe) }
      })
        .select('personalInfo email contactInfo')
        .lean()

      const adminRecipients = await getAdminRecipients(pe)

      // Notify both assigned evaluators and HR/admin recipients. De-duplicate
      // users who are both an evaluator and an admin so they receive one email.
      const recipients = Array.from(
        new Map(
          [...evaluatorUsers, ...adminRecipients]
            .filter((recipient) => recipient?._id)
            .map((recipient) => [String(recipient._id), recipient])
        ).values()
      )

      notifyUsersWithEmail({
        users: recipients,
        notificationType: 'pe_acknowledged',
        title: 'Evaluation acknowledged',
        message: `${employeeName} has acknowledged their ${getEvaluationTypeLabel(pe.evaluationType)} performance evaluation.`,
        link: (recipient) => getPerformanceLinkForUser(recipient),
        eventKeyPrefix: buildNotificationEventKey('pe_acknowledged', pe._id),
        emailSubject: `${employeeName} has acknowledged their ${evaluationTypeLabel} performance evaluation`,
        emailHtml: (recipient) => buildSimpleEmailHtml({
          title: 'Performance Evaluation Acknowledged',
          message: `<strong>${employeeName}</strong> has acknowledged a <strong>${getEvaluationTypeLabel(pe.evaluationType)}</strong> performance evaluation.<br/><br/><strong>Final Disposition:</strong> ${getDispositionLabel(pe.disposition)}`,
          buttonLabel: 'Open Performance Module',
          buttonLink: getPerformanceLinkForUser(recipient),
        }),
      }).catch((emailErr) => {
        logger.error(
          `PE acknowledge email error for ${peId}: ${emailErr.message}`
        )
      })
    } catch (emailErr) {
      logger.error(
        `PE acknowledge recipient lookup error for ${peId}: ${emailErr.message}`
      )
    }

    logger.info(`PE ${peId} acknowledged by ${userId}`)

    // Cross-module signal: auto-complete PE-related onboarding step
    const peToOnboardingKey = {
      '1st-month': 'pe-1st-month',
      '3rd-month': 'pe-3rd-month',
      '5th-month': 'pe-5th-month',
    }
    const checklistKey = peToOnboardingKey[pe.evaluationType]
    if (checklistKey) {
      import('../onboarding/onboarding.service.js')
        .then(async ({ deriveCurrentPhase, markStepComplete }) => {
          const employee = await User.findById(pe.employeeId)
            .select('onboardingChecklist')
            .lean()

          const checklist = Array.isArray(employee?.onboardingChecklist)
            ? employee.onboardingChecklist
            : []
          const step = checklist.find((entry) => entry.key === checklistKey)

          if (!step) return

          const currentPhase = deriveCurrentPhase(checklist)
          if (currentPhase !== 'complete' && step.phase !== currentPhase) return

          return markStepComplete(pe.employeeId, checklistKey, userId)
        })
        .catch((err) =>
          logger.error(`PE->onboarding completion sync failed: ${err.message}`)
        )
    }

    return pe
  } catch (error) {
    logger.error(`acknowledgePE error: ${error.message}`)
    throw error
  }
}

export const updateDisposition = async (
  peId, disposition, adminId
) => {
  try {
    const allowed = ['fail', 'next-pe', 'regularize']
    if (!allowed.includes(disposition))
      throw Object.assign(
        new Error(
          `Invalid disposition. Must be: ${allowed.join(', ')}`
        ), { status: 400 }
      )

    const pe = await PerformanceEvaluation
      .findByIdAndUpdate(
        peId,
        { disposition },
        { new: true }
      )
    if (!pe)
      throw Object.assign(
        new Error('PE not found'), { status: 404 }
      )

    logger.info(
      `Disposition updated to ${disposition} for PE ${peId} by admin ${adminId}`
    )

    try {
      const employee = await User.findById(pe.employeeId)
        .select('personalInfo email contactInfo')
        .lean()
      const employeeName = getUserDisplayName(employee, 'Employee')
      const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
      const evaluatorUsers = await User.find({
        _id: { $in: getAssignedEvaluatorIds(pe) }
      })
        .select('personalInfo email contactInfo')
        .lean()

      const recipients = [employee, ...evaluatorUsers].filter(Boolean).filter((recipient, index, array) => (
        array.findIndex((candidate) => String(candidate._id) === String(recipient._id)) === index
      ))

      notifyUsersWithEmail({
        users: recipients,
        notificationType: 'pe_disposition',
        title: `Evaluation outcome recorded for ${employeeName}`,
        message: `${employeeName}'s ${evaluationTypeLabel} evaluation outcome has been recorded as ${getDispositionLabel(disposition)}.`,
        link: (recipient) => String(recipient?._id) === String(employee?._id)
          ? '/employee/performance'
          : '/admin/performance',
        eventKeyPrefix: buildNotificationEventKey('pe_disposition', pe._id),
        emailSubject: `${employeeName}'s ${evaluationTypeLabel} evaluation outcome was updated`,
        emailHtml: (recipient) => {
          const isEmployee = String(recipient?._id) === String(employee?._id)
          return buildSimpleEmailHtml({
            title: isEmployee ? 'Your evaluation outcome was updated' : 'Performance evaluation outcome updated',
            message: isEmployee
              ? `Your ${evaluationTypeLabel} performance evaluation outcome is <strong>${getDispositionLabel(disposition)}</strong>.`
              : `<strong>${employeeName}</strong>'s ${evaluationTypeLabel} performance evaluation outcome is <strong>${getDispositionLabel(disposition)}</strong>.`,
            buttonLabel: isEmployee ? 'View my evaluation' : 'Open Performance Module',
            buttonLink: isEmployee ? '/employee/performance' : '/admin/performance',
          })
        },
      }).catch((notifyErr) => {
        logger.error(`PE disposition notification error for ${peId}: ${notifyErr.message}`)
      })
    } catch (notifyErr) {
      logger.error(`PE disposition recipient lookup error for ${peId}: ${notifyErr.message}`)
    }

    sendFailDispositionNotifications(pe)

    // Sprint 3: Trigger onboarding flows based on disposition
    if (disposition === 'fail') {
      try {
        await triggerPIP(pe.employeeId, peId);
        logger.info(`PIP triggered via PE ${peId}`);
      } catch (pipErr) {
        logger.error(`Failed to trigger PIP: ${pipErr.message}`);
      }
    }

    if (disposition === 'regularize') {
      try {
        await triggerRegularization(pe.employeeId, peId, adminId);
        logger.info(`Regularization triggered via PE ${peId}`);
      } catch (regErr) {
        logger.error(`Failed to trigger regularization: ${regErr.message}`);
      }
    }

    return pe
  } catch (error) {
    logger.error(
      `updateDisposition error: ${error.message}`
    )
    throw error
  }
}

export const scheduleDiscussion = async (peId, scheduledAt, location, notes, adminId) => {
  try {
    // Validate inputs FIRST — before any DB access
    const discussionDate = new Date(scheduledAt)
    if (Number.isNaN(discussionDate.getTime())) {
      throw Object.assign(new Error('Invalid discussion date'), { status: 400 })
    }

    // Validate scheduledAt is in the future (Requirement 6.2, 6.3, 13.4)
    const now = new Date()
    if (discussionDate <= now) {
      throw Object.assign(
        new Error('Discussion must be scheduled for a future date and time'),
        { status: 400 }
      )
    }

    const normalizedLocation = typeof location === 'string' ? location.trim() : ''
    if (!normalizedLocation) {
      throw Object.assign(new Error('Discussion location is required'), { status: 400 })
    }

    // Validate discussionLocation is ≤ 200 characters (Requirement 6.2, 6.3, 13.4)
    if (normalizedLocation.length > 200) {
      throw Object.assign(
        new Error('Discussion location must be no more than 200 characters'),
        { status: 400 }
      )
    }

    // Fetch the scheduler user to validate role/position title
    const schedulerUser = await User.findById(adminId)
      .select('_id role positionTitle roles')
      .lean()

    if (!schedulerUser) {
      throw Object.assign(new Error('Scheduler user not found'), { status: 400 })
    }

    // Apply position-title auth check: allow HR Admin or Supervisor/Manager
    const isHrAdmin = hasAdminOrHrRole(schedulerUser)
    const isSupervisorOrManager = /supervisor|manager/i.test(schedulerUser.positionTitle ?? '')

    if (!isHrAdmin && !isSupervisorOrManager) {
      throw Object.assign(
        new Error('Requires HR Admin, Supervisor, or Manager role'),
        { status: 403 }
      )
    }

    const pe = await PerformanceEvaluation.findById(peId)
      .populate('employeeId', 'personalInfo email contactInfo')
      .lean(false)

    if (!pe) {
      throw Object.assign(new Error('Performance evaluation not found'), { status: 404 })
    }

    if (!['under-review', 'completed'].includes(pe.status)) {
      throw Object.assign(new Error('Discussion can only be scheduled while the evaluation is finalized for discussion'), { status: 400 })
    }

    // Allow scheduling only after HR has rated the CR&R factor.
    if (
      pe.scores?.adherenceCRR?.hr == null
    ) {
      throw Object.assign(
        new Error('Adherence to Employee Handbook / CR&R must be rated by HR before scheduling discussion'),
        { status: 400 }
      )
    }

    pe.discussionScheduledAt = discussionDate
    pe.discussionScheduledBy = adminId
    pe.discussionLocation = normalizedLocation
    pe.discussionNotes = typeof notes === 'string' ? notes.trim() : ''
    await pe.save()

    const scheduler = await User.findById(adminId)
      .select('personalInfo email contactInfo role positionTitle')
      .lean()

    const employeeName = getUserDisplayName(pe.employeeId, 'Employee')
    const evaluatorUsers = await User.find({
      _id: { $in: getAssignedEvaluatorIds(pe) }
    }).select('personalInfo email positionTitle').lean()
    const evaluatorName = evaluatorUsers.length > 0
      ? evaluatorUsers.map((user) => getUserDisplayName(user, 'Evaluator')).join(', ')
      : 'Evaluator'
    const schedulerName = getUserDisplayName(scheduler, 'HR')
    const formattedSchedule = formatDateTime(discussionDate)

    const adminRecipients = await getAdminRecipients(pe)

    const employeeUser = await User.findById(pe.employeeId)
      .select('_id email personalInfo contactInfo role')
      .lean()
    const personalRecipients = [employeeUser, ...evaluatorUsers].filter(Boolean)

    // Notify admins (admin-facing link)
    notifyUsersWithEmail({
      users: adminRecipients,
      notificationType: 'pe_discussion_scheduled',
      title: 'Discussion scheduled',
      message: `Your performance evaluation discussion has been scheduled. Please check your calendar.`,
      link: '/admin/performance',
      eventKeyPrefix: buildNotificationEventKey('pe_discussion_scheduled', pe._id),
      emailSubject: 'Your performance evaluation discussion has been scheduled',
      emailHtml: () => buildSimpleEmailHtml({
        title: 'Performance Evaluation Discussion Scheduled',
        message: `PE discussion scheduled by <strong>${schedulerName}</strong> for <strong>${employeeName}</strong> on <strong>${formattedSchedule}</strong>.<br/><br/><strong>Location:</strong> ${normalizedLocation}<br/><strong>Supervisor:</strong> ${evaluatorName}`,
        buttonLabel: 'Open Performance Module',
        buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
      }),
    }).catch((notifyErr) => {
      logger.error(`PE discussion scheduled notification error for ${peId}: ${notifyErr.message}`)
    })

    // Notify employee and evaluators with employee-facing link
    try {
      const personalRecipientsFiltered = personalRecipients.filter((u) => u && u._id)
      if (personalRecipientsFiltered.length > 0) {
        notifyUsersWithEmail({
          users: personalRecipientsFiltered,
          notificationType: 'pe_discussion_scheduled',
          title: 'Discussion scheduled',
          message: `Your performance evaluation discussion has been scheduled. Please check your calendar.`,
          link: '/employee/performance',
          eventKeyPrefix: buildNotificationEventKey('pe_discussion_scheduled', pe._id),
          emailSubject: 'Your performance evaluation discussion has been scheduled',
          emailHtml: () => buildSimpleEmailHtml({
            title: 'Performance Evaluation Discussion Scheduled',
            message: `PE discussion scheduled by <strong>${schedulerName}</strong> for <strong>${employeeName}</strong> on <strong>${formattedSchedule}</strong>.<br/><br/><strong>Location:</strong> ${normalizedLocation}<br/><strong>Supervisor:</strong> ${evaluatorName}`,
            buttonLabel: 'Open My Performance',
            buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
          }),
        }).catch((notifyErr) => {
          logger.error(`PE discussion scheduled personal notification error for ${peId}: ${notifyErr.message}`)
        })
      }
    } catch (err) {
      logger.error(`PE discussion scheduled personal notify error for ${peId}: ${err.message}`)
    }

    await pe.populate('discussionScheduledBy', 'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role')
    pe.discussionScheduledByName = getDiscussionScheduledByName(pe.discussionScheduledBy, scheduler)
    logger.info(`Discussion scheduled for PE ${peId} by admin ${adminId}`)
    return pe.toObject()
  } catch (error) {
    logger.error(`scheduleDiscussion error: ${error.message}`)
    throw error
  }
}

export const markDiscussionDone = async (peId, doneBy) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(doneBy)) {
      throw Object.assign(new Error('Invalid doneBy user ID'), { status: 400 })
    }

    const pe = await PerformanceEvaluation.findById(peId)
      .populate('employeeId', 'personalInfo email contactInfo')
      .populate('evaluator1Id', 'personalInfo email contactInfo')
      .lean(false)

    if (!pe) {
      throw Object.assign(new Error('Performance evaluation not found'), { status: 404 })
    }

    // Fetch the user who is marking discussion done to validate assignment/role
    const doneByUser = await User.findById(doneBy)
      .select('_id role positionTitle roles')
      .lean()

    if (!doneByUser) {
      throw Object.assign(new Error('User not found'), { status: 400 })
    }

    const isHrAdmin = hasAdminOrHrRole(doneByUser)
    const evaluator1Id = pe.evaluator1Id?._id ?? pe.evaluator1Id
    const isEvaluator1 = evaluator1Id && String(evaluator1Id) === String(doneBy)

    if (!isHrAdmin && !isEvaluator1) {
      throw Object.assign(
        new Error('Only Evaluator 1 or HR Admin can mark discussion done'),
        { status: 403 }
      )
    }

    const now = new Date()
    pe.discussionScheduledAt = pe.discussionScheduledAt || now
    pe.discussionDoneAt = now
    pe.discussionDoneBy = doneBy
    pe.scoresLockedAt = now
    completeSLA(pe, 'discussion')

    // For Non-Regular employees, auto-transition to acknowledged status when discussion is done
    // Note: acknowledgedAt is NOT set here - it should only be set when employee actually acknowledges
    const isRegular = pe.classification === 'Regular' || pe.classification === 'Rank & File'
    if (!isRegular && pe.status === 'under-review') {
      pe.status = 'acknowledged'
      // Do NOT set acknowledgedAt here - employee must click acknowledge button
      // Give the employee a fresh acknowledgment window after the discussion.
      startAcknowledgmentSLA(pe, now)
    }

    await pe.save()

    const employeeRecipients = [pe.employeeId].filter(Boolean)
      .filter((recipient, index, array) => (
        array.findIndex((candidate) => String(candidate._id) === String(recipient._id)) === index
      ))

    notifyUsersWithEmail({
      users: employeeRecipients,
      notificationType: 'pe_discussion_done',
      title: 'Discussion complete',
      message: 'Your performance evaluation discussion has been marked complete. Please acknowledge your evaluation.',
      link: '/employee/performance',
      eventKeyPrefix: buildNotificationEventKey('pe_discussion_done', pe._id),
      emailSubject: 'Your performance evaluation discussion is complete',
      emailHtml: () => buildSimpleEmailHtml({
        title: 'Performance Evaluation Discussion Complete',
        message: `Your PE discussion is complete. Please log in to acknowledge your evaluation.`,
        buttonLabel: 'Open My Performance',
        buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
      }),
    }).catch((notifyErr) => {
      logger.error(`PE discussion completion notification error for ${peId}: ${notifyErr.message}`)
    })

    logger.info(`Discussion marked done for PE ${peId} by user ${doneBy}`)
    return pe.toObject()
  } catch (error) {
    logger.error(`markDiscussionDone error: ${error.message}`)
    throw error
  }
}

export const listPerformanceEvaluations = async (
  query = {}
) => {
  try {
    const {
      employeeId, status, evaluationType,
      disposition, page, limit, department, countryOfEmployment
    } = query

    const filter = {}
    if (employeeId)     filter.employeeId = employeeId
    if (status)         filter.status = status
    if (evaluationType) filter.evaluationType = evaluationType
    if (disposition)    filter.disposition = disposition
    if (countryOfEmployment) {
      const employeeIds = await User.distinct('_id', { countryOfEmployment })
      if (employeeId) {
        filter.$and = [
          { employeeId },
          { employeeId: { $in: employeeIds } },
        ]
        delete filter.employeeId
      } else {
        filter.employeeId = { $in: employeeIds }
      }
    }
    
    // Department filtering happens after populate (department lives on the
    // employee document), so a department request must fetch all matching PEs
    // and filter/paginate in memory. Without a department filter, paginate at
    // the database level so list queries stay bounded.
    const { skip, limit: lim, page: p } = paginate(page, limit ?? 20)

    const baseQuery = PerformanceEvaluation.find(filter)
      .select(
        'employeeId evaluator1Id evaluator2Id evaluator3Id evaluatorCount evaluationType status dueDate lastReminderSentAt ' +
        'scores totalScore overallRating disposition strengths progress mistakes corrections overallComment ' +
        'remarks developmentNotes employeeComment factorComments supervisorFactorComments ' +
        'evaluator2Scores evaluator3Scores evaluator2FactorComments evaluator3FactorComments ' +
        'underReviewAt discussionScheduledAt discussionScheduledBy discussionLocation discussionNotes ' +
        'discussionDoneAt discussionDoneBy scoresLockedAt selfRatedAt supervisorRatedAt acknowledgedAt acknowledgedBy ' +
        'deliberationScore deliberationScores deliberationComments deliberationRemarks deliberationAcknowledgedAt ' +
        'deliberationConfirmedAt deliberationConfirmedBy meetsStandard classification isLeadershipRole'
      )
      .populate('employeeId',
        'personalInfo.fullName personalInfo.firstName ' +
        'personalInfo.lastName email department ' +
        'positionTitle countryOfEmployment employmentInfo.countryOfEmployment employmentInfo.hireDate dateOfEmployment isLeadershipRole'
      )
      .populate('evaluator1Id',
        'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role positionTitle'
      )
      .populate('evaluator2Id',
        'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role positionTitle'
      )
      .populate('evaluator3Id',
        'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role positionTitle'
      )
      .populate('discussionScheduledBy',
        'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role'
      )
      .sort({ createdAt: -1 })

    const [allEvaluations, total] = await Promise.all([
      department
        ? baseQuery.lean()
        : baseQuery.skip(skip).limit(lim).lean(),
      PerformanceEvaluation.countDocuments(filter),
    ])

    // Apply department filter if specified (filter by employee's department)
    let filteredEvaluations = allEvaluations
    let filteredTotal = total
    if (department) {
      filteredEvaluations = allEvaluations.filter((evaluation) => {
        const empDepartment = evaluation?.employeeId?.department || evaluation?.employeeId?.employmentInfo?.department || ''
        return empDepartment === department
      })
      filteredTotal = filteredEvaluations.length
      // Paginate the in-memory filtered results
      filteredEvaluations = filteredEvaluations.slice(skip, skip + lim)
    }

    const evaluations = filteredEvaluations

    return {
      evaluations: evaluations.map((evaluation) => {
        // Compute manager total using evaluatorCount-based logic (match frontend computeManagerTotal)
        // Use SCORING_KEYS which matches frontend SCORING_FACTOR_KEYS (excludes futureOnly keys)
        // Include leadership factor for leadership roles
        const baseKeys = [
          'kpi1', 'teamKpi',
          'qualityOfWork', 'accuracy', 'customerSatisfaction',
          'mvvEmbrace', 'adherenceCRR', 'humanRelations',
        ]
        const keys = evaluation?.isLeadershipRole 
          ? [...baseKeys, 'leadership']
          : baseKeys
        const evaluatorCount = Number(evaluation?.evaluatorCount) || getAssignedEvaluatorIds(evaluation).length || 1
        const managerTotalComputed = keys.reduce((sum, k) => {
          const value = evaluatorCount >= 3
            ? (evaluation?.evaluator3Scores?.[k] ?? evaluation?.evaluator2Scores?.[k] ?? evaluation?.scores?.[k]?.hr ?? evaluation?.scores?.[k]?.supervisor ?? 0)
            : evaluatorCount >= 2
              ? (evaluation?.evaluator2Scores?.[k] ?? evaluation?.scores?.[k]?.hr ?? evaluation?.scores?.[k]?.supervisor ?? 0)
              : (evaluation?.scores?.[k]?.hr ?? evaluation?.scores?.[k]?.supervisor ?? 0)
          return sum + (Number(value) || 0)
        }, 0)
        const computedGrade = computeGrade(managerTotalComputed)

        return {
          ...evaluation,
          evaluatorId: evaluation.evaluatorId || evaluation.evaluator1Id || null,
          type: evaluation.evaluationType,
          lastReminderSentAt: evaluation.lastReminderSentAt || null,
          discussionScheduledByName: getDiscussionScheduledByName(
            evaluation.discussionScheduledBy,
            evaluation.discussionScheduledBy
          ),
          // Expose computed manager total for UI display; also override totalScore and grade for list views
          totalScoreComputed: managerTotalComputed,
          totalScore: managerTotalComputed,
          overallRating: computedGrade,
        }
      }),
      pagination: {
        total: filteredTotal, page: p, limit: lim,
        totalPages: Math.ceil(filteredTotal / lim),
        hasNextPage: p < Math.ceil(filteredTotal / lim),
        hasPrevPage: p > 1,
      }
    }
  } catch (error) {
    logger.error(`listPE error: ${error.message}`)
    throw error
  }
}

export const sendReminder = async (evaluationId, target) => {
  try {
    const normalizedTarget = String(target || '').trim().toLowerCase()

    if (!mongoose.Types.ObjectId.isValid(evaluationId)) {
      throw Object.assign(new Error('Invalid performance evaluation ID'), { status: 400 })
    }

    if (!['employee', 'supervisor', 'evaluator2', 'evaluator3'].includes(normalizedTarget)) {
      throw Object.assign(new Error('target must be employee, supervisor, evaluator2, or evaluator3'), { status: 400 })
    }

    const pe = await PerformanceEvaluation.findById(evaluationId)
      .populate('employeeId', 'personalInfo.fullName personalInfo.firstName personalInfo.lastName email')
      .populate('evaluator1Id', 'personalInfo.fullName personalInfo.firstName personalInfo.lastName email')
      .populate('evaluator2Id', 'personalInfo.fullName personalInfo.firstName personalInfo.lastName email')
      .populate('evaluator3Id', 'personalInfo.fullName personalInfo.firstName personalInfo.lastName email')
      .exec()

    if (!pe) {
      throw Object.assign(new Error('Performance evaluation not found'), { status: 404 })
    }

    // Stage-aware reminder validation so reminders match the active workflow step.
    if (normalizedTarget === 'employee' && pe.status !== 'self-rating') {
      throw Object.assign(
        new Error('Employee reminders are only allowed while PE status is self-rating.'),
        { status: 400 }
      )
    }

    if (normalizedTarget === 'supervisor' && pe.status !== 'supervisor-rating') {
      throw Object.assign(
        new Error('Supervisor reminders are only allowed while PE status is supervisor-rating'),
        { status: 400 }
      )
    }

    if (normalizedTarget === 'evaluator2' && pe.status !== 'evaluator2-review') {
      throw Object.assign(
        new Error('Evaluator 2 reminders are only allowed while PE status is evaluator2-review'),
        { status: 400 }
      )
    }

    if (normalizedTarget === 'evaluator3' && pe.status !== 'evaluator3-review') {
      throw Object.assign(
        new Error('Evaluator 3 reminders are only allowed while PE status is evaluator3-review'),
        { status: 400 }
      )
    }

    const now = new Date()
    const twentyFourHoursAgo = new Date(now.getTime() - (24 * 60 * 60 * 1000))
    
    let targetReminderField, targetUserId, targetUser
    if (normalizedTarget === 'employee') {
      targetReminderField = 'lastReminderSentAtEmployee'
    } else if (normalizedTarget === 'supervisor') {
      targetReminderField = 'lastReminderSentAtSupervisor'
    } else if (normalizedTarget === 'evaluator2') {
      targetReminderField = 'lastReminderSentAtEvaluator2'
      targetUserId = pe.evaluator2Id
    } else if (normalizedTarget === 'evaluator3') {
      targetReminderField = 'lastReminderSentAtEvaluator3'
      targetUserId = pe.evaluator3Id
    }

    const lastTargetReminder = pe[targetReminderField]

    if (lastTargetReminder && new Date(lastTargetReminder) > twentyFourHoursAgo) {
      const duplicateMessage = normalizedTarget === 'employee' && pe.status === 'completed'
        ? 'An employee acknowledgment reminder was already sent today. Please try again tomorrow.'
        : `A ${normalizedTarget} reminder was already sent today. Please try again tomorrow.`
      throw Object.assign(
        new Error(duplicateMessage),
        { status: 429 }
      )
    }

    const employeeUser = pe.employeeId?._id
      ? pe.employeeId
      : pe.employeeId
        ? await User.findById(pe.employeeId)
          .select('personalInfo.fullName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
          .lean()
        : null

    const evaluator1User = pe.evaluator1Id?._id
      ? pe.evaluator1Id
      : pe.evaluator1Id
        ? await User.findById(pe.evaluator1Id)
          .select('personalInfo.fullName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
          .lean()
        : null

    const evaluator2User = pe.evaluator2Id?._id
      ? pe.evaluator2Id
      : pe.evaluator2Id
        ? await User.findById(pe.evaluator2Id)
          .select('personalInfo.fullName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
          .lean()
        : null

    const evaluator3User = pe.evaluator3Id?._id
      ? pe.evaluator3Id
      : pe.evaluator3Id
        ? await User.findById(pe.evaluator3Id)
          .select('personalInfo.fullName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
          .lean()
        : null

    // Assign targetUser based on normalized target
    if (normalizedTarget === 'employee') {
      targetUser = employeeUser
    } else if (normalizedTarget === 'supervisor') {
      targetUser = evaluator1User
    } else if (normalizedTarget === 'evaluator2') {
      targetUser = evaluator2User
    } else if (normalizedTarget === 'evaluator3') {
      targetUser = evaluator3User
    }

    let targetEmail =
      targetUser?.email ||
      targetUser?.contactInfo?.companyEmail ||
      targetUser?.contactInfo?.personalEmail ||
      null

    if (targetUser?._id && !targetEmail) {
      const targetUserFull = await User.findById(targetUser._id)
        .select('personalInfo.fullName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
        .lean()

      targetEmail =
        targetUserFull?.email ||
        targetUserFull?.contactInfo?.companyEmail ||
        targetUserFull?.contactInfo?.personalEmail ||
        null
    }

    if (!targetUser?._id || !targetEmail) {
      throw Object.assign(new Error(`No ${target} contact found for reminder`), { status: 400 })
    }

    const targetName = getUserDisplayName(targetUser, 'User')
    const employeeName = getUserDisplayName(employeeUser, 'Employee')

    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
    const periodLabel = getEvaluationPeriodLabel(pe)
    const deadline = normalizedTarget === 'employee'
      ? pe.slaDueSelfRating
      : normalizedTarget === 'supervisor'
        ? pe.slaDueSupervisorRating
        : normalizedTarget === 'evaluator2'
          ? pe.slaDueEvaluator2
          : pe.slaDueEvaluator3
    const deadlineLabel = deadline ? formatDateTime(deadline) : null

    let emailPayload
    if (normalizedTarget === 'employee') {
      emailPayload = {
        to: targetEmail,
        subject: `Reminder: Complete your ${evaluationTypeLabel} self-rating`,
        html: `
          <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
            <h2 style="color:#1a3a5c">Performance Evaluation Reminder</h2>
            <p style="color:#4b5563;line-height:1.6">Dear ${targetName},</p>
            <p style="color:#4b5563;line-height:1.6">
              Your <strong>${evaluationTypeLabel}</strong> evaluation is waiting for your self-rating submission.
            </p>
            <p style="color:#4b5563;line-height:1.6"><strong>Evaluation period:</strong> ${periodLabel}</p>
            ${deadlineLabel ? `<p style="color:#4b5563;line-height:1.6"><strong>Complete by:</strong> ${deadlineLabel}</p>` : ''}
            <a href="${getAbsoluteAppUrl('/employee/performance')}" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Complete self-rating</a>
            <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
          </div>
        `,
      }
    } else if (normalizedTarget === 'supervisor' || normalizedTarget === 'evaluator2' || normalizedTarget === 'evaluator3') {
      const evaluatorRoleLabel = normalizedTarget === 'evaluator2' ? 'Manager (Evaluator 2)' : (normalizedTarget === 'evaluator3' ? 'Executive (Evaluator 3)' : 'Supervisor')
      const statusLabel = normalizedTarget === 'evaluator2' ? 'Evaluator 2 review' : (normalizedTarget === 'evaluator3' ? 'Evaluator 3 review' : 'supervisor rating')
      emailPayload = {
        to: targetEmail,
        subject: `Performance Evaluation Reminder — ${evaluatorRoleLabel} Rating Pending`,
        html: `
          <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
            <h2 style="color:#1a3a5c">Performance Evaluation Reminder</h2>
            <p style="color:#4b5563;line-height:1.6">Dear ${targetName},</p>
            <p style="color:#4b5563;line-height:1.6">The <strong>${evaluationTypeLabel}</strong> evaluation for <strong>${employeeName}</strong> is waiting for your ${statusLabel}.</p>
            <p style="color:#4b5563;line-height:1.6"><strong>Evaluation period:</strong> ${periodLabel}</p>
            ${deadlineLabel ? `<p style="color:#4b5563;line-height:1.6"><strong>Complete by:</strong> ${deadlineLabel}</p>` : ''}
            <a href="${getAbsoluteAppUrl('/employee/performance')}" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Review evaluation</a>
            <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
          </div>
        `,
      }
    }

    await sendEmail(emailPayload)

    let notificationType = 'supervisor_rating_reminder'
    let notificationTitle = 'Supervisor Rating Reminder'
    let notificationMessage = `${evaluationTypeLabel} supervisor rating for ${employeeName} is pending.`

    if (normalizedTarget === 'employee') {
      notificationType = 'pe_due_soon'
      notificationTitle = 'Performance Evaluation Reminder'
      notificationMessage = `Your ${evaluationTypeLabel} self-rating is pending.`
    } else if (normalizedTarget === 'evaluator2') {
      notificationType = 'evaluator2_rating_reminder'
      notificationTitle = 'Evaluator 2 Rating Reminder'
      notificationMessage = `${evaluationTypeLabel} Evaluator 2 rating for ${employeeName} is pending.`
    } else if (normalizedTarget === 'evaluator3') {
      notificationType = 'evaluator3_rating_reminder'
      notificationTitle = 'Evaluator 3 Rating Reminder'
      notificationMessage = `${evaluationTypeLabel} Evaluator 3 rating for ${employeeName} is pending.`
    }

    await createNotificationSafe({
      userId: targetUser._id,
      type: notificationType,
      title: notificationTitle,
      message: notificationMessage,
      link: '/employee/performance',
      eventKey: buildNotificationEventKey(notificationType, pe._id),
    })

    pe.lastReminderSentAt = now
    pe[targetReminderField] = now
    await pe.save()

    logger.info(`Performance reminder sent (${normalizedTarget}) for evaluation ${evaluationId}`)
    return { sent: true, target: normalizedTarget, lastReminderSentAt: pe.lastReminderSentAt }
  } catch (error) {
    logger.error(`sendReminder error: ${error.message} | evaluationId=${evaluationId} | target=${target} | status=${error?.status || 500} | stack=${error?.stack || 'n/a'}`)
    throw error
  }
}

export const getMyPerformanceEvaluations = async (
  userId
) => {
  try {
    const evaluations = await PerformanceEvaluation
      .find({ employeeId: userId })
      .populate('evaluator1Id',
        'personalInfo.fullName email'
      )
      .sort({ createdAt: -1 })
      .lean()

    return evaluations.map((pe) => {
      pe.evaluatorId = pe.evaluatorId || pe.evaluator1Id || null
      return recalculatePEScores(pe)
    })
  } catch (error) {
    logger.error(`getMyPE error: ${error.message}`)
    throw error
  }
}

export const getPerformanceEvaluationById = async (
  peId, userId, userRole
) => {
  try {
    const pe = await PerformanceEvaluation.findById(peId)
      .populate('employeeId',
        'personalInfo email department positionTitle ' +
        'employmentType employmentStatus employmentInfo ' +
        'dateOfEmployment hireDate dateHired classification'
      )
      .populate('evaluator1Id',
          'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role positionTitle employmentInfo'
      )
      .populate('evaluator2Id',
          'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role positionTitle employmentInfo'
      )
      .populate('evaluator3Id',
          'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role positionTitle employmentInfo'
      )
      .populate('discussionScheduledBy',
          'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role positionTitle employmentInfo'
      )
      .populate('discussionDoneBy',
          'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role positionTitle employmentInfo'
      )
      .populate('deliberationDiscussionDoneBy',
          'personalInfo.fullName personalInfo.firstName personalInfo.lastName email role positionTitle employmentInfo'
      )
      .select('+slaStartSelfRating +slaStartSupervisorRating +slaStartEvaluator2 +slaStartEvaluator3 ' +
              '+slaStartAcknowledgment +slaStartDiscussion ' +
              '+slaDueSelfRating +slaDueSupervisorRating +slaDueEvaluator2 +slaDueEvaluator3 ' +
              '+slaDueAcknowledgment +slaDueDiscussion ' +
              '+slaStatusSelfRating +slaStatusSupervisorRating +slaStatusEvaluator2 +slaStatusEvaluator3 ' +
              '+slaStatusAcknowledgment +slaStatusDiscussion ' +
              '+slaReminderSentSelfRating +slaReminderSentSupervisorRating +slaReminderSentEvaluator2 +slaReminderSentEvaluator3 ' +
              '+slaReminderSentAcknowledgment +slaReminderSentDiscussion ' +
              '+slaBreachNotifiedSelfRating +slaBreachNotifiedSupervisorRating +slaBreachNotifiedEvaluator2 +slaBreachNotifiedEvaluator3 ' +
              '+slaBreachNotifiedAcknowledgment +slaBreachNotifiedDiscussion')
      .lean()

    if (!pe)
      throw Object.assign(
        new Error('PE not found'), { status: 404 }
      )

    pe.evaluatorId = pe.evaluatorId || pe.evaluator1Id || null

    const isAdmin = ['admin','super-admin','hr']
      .includes(userRole)
    const isOwner =
      pe.employeeId._id.toString() === userId
    const isAssignedEvaluator =
      (pe.evaluator1Id && pe.evaluator1Id._id?.toString() === userId) ||
      (pe.evaluator2Id && pe.evaluator2Id._id?.toString() === userId) ||
      (pe.evaluator3Id && pe.evaluator3Id._id?.toString() === userId)

    if (!isAdmin && !isOwner && !isAssignedEvaluator)
      throw Object.assign(
        new Error('Forbidden'), { status: 403 }
      )

    pe.discussionScheduledByName = getDiscussionScheduledByName(pe.discussionScheduledBy)

    // Recalculate scores to ensure they use HR override (fixes stale stored data)
    recalculatePEScores(pe)

    return pe
  } catch (error) {
    logger.error(`getPE error: ${error.message}`)
    throw error
  }
}

export const peNeedsCreate = async () => {
  try {
    const OffboardingModel = (await import('../offboarding/offboarding.model.js')).default
    const now = new Date()
    const dayMs = 24 * 60 * 60 * 1000

    const [employees, evaluations, activeOffboarding] = await Promise.all([
      User.find({
        role: 'employee',
        isActive: true,
        terminatedAt: null,
      })
        .select(
          '_id personalInfo email department positionTitle classification employmentInfo employmentStatus status dateOfEmployment hireDate createdAt'
        )
        .lean(),
      PerformanceEvaluation.find({})
        .select(
          'employeeId evaluationType status disposition periodFrom periodTo acknowledgedAt createdAt'
        )
        .sort({ createdAt: -1 })
        .lean(),
      OffboardingModel.find({
        status: { $nin: ['completed'] },
      })
        .select('employeeId')
        .lean(),
    ])

    const activeOffboardingEmployeeIds = new Set(
      activeOffboarding
        .map((record) => String(record.employeeId || ''))
        .filter(Boolean)
    )

    const evaluationsByEmployee = new Map()
    for (const evaluation of evaluations) {
      const key = String(evaluation.employeeId || '')
      if (!key) continue
      if (!evaluationsByEmployee.has(key)) evaluationsByEmployee.set(key, [])
      evaluationsByEmployee.get(key).push(evaluation)
    }

    const items = []

    for (const employee of employees) {
      const employeeId = String(employee._id)
      if (!employeeId || activeOffboardingEmployeeIds.has(employeeId)) continue

      const classification = normalizePerformanceClassification(employee)
      const flow = NEXT_PE_FLOW_BY_CLASSIFICATION[classification] ?? NEXT_PE_FLOW_BY_CLASSIFICATION.Regular
      const baseDate = resolvePEBaseDate(employee)
      const employeeEvaluations = evaluationsByEmployee.get(employeeId) ?? []
      const hasBlockingEvaluation = employeeEvaluations.some((evaluation) =>
        IN_PROGRESS_PE_STATUSES.includes(evaluation.status)
      )

      for (const evaluationType of flow) {
        const window = getNeededEvaluationWindow(evaluationType, baseDate, now)
        if (!window) break

        const existingEvaluation = findEvaluationForWindow(employeeEvaluations, evaluationType, window)
        if (existingEvaluation) continue

        if (hasBlockingEvaluation) break

        const dueBy = toValidDate(computeDueBy(evaluationType, baseDate))
        if (!dueBy) break

        const diffMs = dueBy.getTime() - now.getTime()
        const daysUntilDue = Math.ceil(diffMs / dayMs)
        const overdueDays = daysUntilDue < 0 ? Math.abs(daysUntilDue) : 0
        const urgency = overdueDays > 0
          ? 'overdue'
          : daysUntilDue <= 3
            ? 'due-soon'
            : 'upcoming'

        items.push({
          employeeId,
          employee: {
            _id: employee._id,
            personalInfo: employee.personalInfo,
            email: employee.email,
            department: employee.department ?? employee.employmentInfo?.department ?? '',
            positionTitle: employee.positionTitle ?? employee.employmentInfo?.position ?? '',
            classification,
            dateOfEmployment:
              employee.dateOfEmployment ??
              employee.hireDate ??
              employee.employmentInfo?.hireDate ??
              null,
          },
          classification,
          classificationLabel: classification,
          nextEvaluationType: evaluationType,
          nextEvaluationTypeLabel: getEvaluationTypeLabel(evaluationType),
          evaluationType,
          evaluationTypeLabel: getEvaluationTypeLabel(evaluationType),
          periodFrom: window.periodFrom,
          periodTo: window.periodTo,
          dueBy: dueBy.toISOString(),
          dueAt: dueBy,
          overdueDays,
          daysUntilDue,
          urgency,
        })
        break
      }
    }

    items.sort((left, right) => {
      const dueDiff = new Date(left.dueAt).getTime() - new Date(right.dueAt).getTime()
      if (dueDiff !== 0) return dueDiff
      const leftName = getUserDisplayName(left.employee, left.employee?.email ?? 'Employee')
      const rightName = getUserDisplayName(right.employee, right.employee?.email ?? 'Employee')
      return leftName.localeCompare(rightName)
    })

    const summary = items.reduce((acc, item) => {
      acc.byClassification[item.classification] = (acc.byClassification[item.classification] || 0) + 1
      acc.byUrgency[item.urgency] = (acc.byUrgency[item.urgency] || 0) + 1
      if (item.urgency === 'due-soon' || item.urgency === 'overdue') {
        acc.actionableTotal += 1
        acc.actionableByClassification[item.classification] = (acc.actionableByClassification[item.classification] || 0) + 1
      }
      return acc
    }, {
      total: items.length,
      actionableTotal: 0,
      byClassification: {
        Probationary: 0,
        Contractual: 0,
        'Fixed Term': 0,
        Regular: 0,
      },
      actionableByClassification: {
        Probationary: 0,
        Contractual: 0,
        'Fixed Term': 0,
        Regular: 0,
      },
      byUrgency: {
        upcoming: 0,
        'due-soon': 0,
        overdue: 0,
      },
    })

    return {
      items,
      summary,
    }
  } catch (error) {
    logger.error(`peNeedsCreate error: ${error.message}`)
    throw error
  }
}

export const getAssignedEvaluations = async (userId) => {
  try {
    if (!userId) return []

    const query = {
      status: { $in: ACTIVE_PE_STATUSES },
      $or: [
        { evaluator1Id: userId },
        { evaluator2Id: userId },
        { evaluator3Id: userId },
      ],
    }

    const rows = await PerformanceEvaluation.find(query)
      .populate('employeeId', 'personalInfo employmentInfo positionTitle email')
      .populate('evaluator1Id', 'personalInfo employmentInfo positionTitle email')
      .populate('evaluator2Id', 'personalInfo employmentInfo positionTitle email')
      .populate('evaluator3Id', 'personalInfo employmentInfo positionTitle email')
      .sort({ createdAt: -1 })
      .lean()

    return (rows || []).map((row) => {
      row.evaluatorId = row.evaluator1Id || null
      return row
    })
  } catch (error) {
    logger.error(`getAssignedEvaluations error: ${error.message}`)
    throw error
  }
}

/**
 * Save draft for Self Rating or Supervisor Rating
 * Skips all mandatory field validations - only validates basic types
 * Known Phase 1 limitation: Only detects status changes, not same-status content changes from another actor
 */
export const getAllowedDraftStatuses = (formType) => {
  switch (formType) {
    case 'self-rating':
      return ['self-rating']
    case 'supervisor-rating':
      // Allow HR to rate adherenceCRR during self-rating through evaluator3-review stages
      return ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review']
    case 'evaluator2-rating':
      return ['evaluator2-review']
    case 'evaluator3-rating':
      return ['evaluator3-review']
    case 'deliberation':
      return ['deliberation']
    default:
      return []
  }
}

export const saveDraft = async (peId, formType, data, userId, userRole) => {
  return withOptimisticRetry(async () => {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe) throw Object.assign(new Error('PE not found'), { status: 404 })

    // Draft updates may be partial (for example, a single radio selection or
    // comment typed since the previous debounce). Merge them with the stored
    // draft so a later request cannot erase fields that were already saved.
    const mergeDraft = (existing, incoming) => ({
      ...(existing?.toObject?.() || existing || {}),
      ...(incoming || {}),
    })

    logger.info(`saveDraft called: PE ID ${peId}, formType "${formType}", PE status "${pe.status}"`)

    // Concurrency check: verify PE status matches one of the allowed draft-save statuses
    const allowedStatuses = getAllowedDraftStatuses(formType)
    if (!allowedStatuses.length) {
      logger.error(`Invalid form type received: "${formType}". PE status: "${pe.status}". PE ID: ${peId}`)
      throw Object.assign(new Error('Invalid form type'), { status: 400 })
    }

    // Ownership guard: only the user who owns the form may save its draft,
    // mirroring the submit endpoints' guards. Previously the draft route
    // accepted any authenticated user, which allowed a cross-PE draft leak
    // (e.g. an evaluator's supervisor draft being flushed into another PE).
    const isHRAdmin = ['admin', 'super-admin', 'hr'].includes(userRole)
    const primaryEvaluatorId = getPrimaryEvaluatorId(pe)
    const isPrimaryEvaluator = primaryEvaluatorId && String(primaryEvaluatorId) === String(userId)
    const userIdStr = String(userId)
    const deny = (message) => {
      throw Object.assign(new Error(message), { status: 403 })
    }

    if (formType === 'self-rating') {
      // Only the employee can save their own self-rating draft.
      if (!pe.employeeId || String(pe.employeeId) !== userIdStr) {
        deny('Only the employee can save the self-rating draft')
      }
    } else if (formType === 'supervisor-rating') {
      // Evaluator 1 may save any supervisor factors. HR may save HR-only
      // factors (e.g. adherenceCRR pre-rating) even when not assigned as
      // Evaluator 1 — but never evaluator-rateable factors.
      const evaluatorRateableFactors = pe.isLeadershipRole
        ? ['kpi1', 'teamKpi', 'leadership', 'qualityOfWork', 'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations']
        : ['kpi1', 'teamKpi', 'qualityOfWork', 'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations']
      const savingEvaluatorScores = Object.keys(data.scores || {}).some((factor) =>
        evaluatorRateableFactors.includes(factor)
      )
      const canRateHROnly = isHRAdmin && !isPrimaryEvaluator && !savingEvaluatorScores
      if (!isHRAdmin && !isPrimaryEvaluator) deny('Forbidden')
      if (savingEvaluatorScores && !isPrimaryEvaluator) {
        deny('Only Evaluator 1 can save supervisor rating scores')
      }
      if (!isPrimaryEvaluator && !canRateHROnly) deny('Forbidden')
    } else if (formType === 'evaluator2-rating') {
      if (!pe.evaluator2Id || String(pe.evaluator2Id) !== userIdStr) deny('Forbidden')
    } else if (formType === 'evaluator3-rating') {
      if (!pe.evaluator3Id || String(pe.evaluator3Id) !== userIdStr) deny('Forbidden')
    } else if (formType === 'deliberation') {
      // Mirror requireAnyAssignedEvaluator: HR admin or any assigned evaluator.
      const assignedEvaluators = [pe.evaluator1Id, pe.evaluator2Id, pe.evaluator3Id]
        .filter(Boolean)
        .map(String)
      if (!isHRAdmin && !assignedEvaluators.includes(userIdStr)) deny('Forbidden')
    }

    if (!allowedStatuses.includes(pe.status)) {
      // Return success with warning instead of error (non-blocking)
      return {
        success: true,
        warning: `Draft not saved — evaluation status has changed. Please refresh.`
      }
    }

    // Basic type validation only - skip all mandatory field validations
    if (formType === 'self-rating') {
      if (data.scores) {
        Object.keys(data.scores).forEach(key => {
          const val = data.scores[key]
          // Accept numbers or string numbers, convert strings to numbers
          if (val !== null && val !== undefined) {
            if (typeof val === 'string') {
              if (val.trim() === '') {
                data.scores[key] = null
                return
              }
              const num = Number(val)
              if (Number.isNaN(num)) {
                throw Object.assign(new Error(`Invalid score type for ${key}`), { status: 400 })
              }
              data.scores[key] = num // Convert string to number
            } else if (typeof val !== 'number') {
              throw Object.assign(new Error(`Invalid score type for ${key}`), { status: 400 })
            }
          }
        })
      }
      if (data.comments) {
        Object.keys(data.comments).forEach(key => {
          const val = data.comments[key]
          if (val !== undefined && typeof val !== 'string') {
            throw Object.assign(new Error(`Invalid comment type for ${key}`), { status: 400 })
          }
        })
      }
      if (data.overallComment !== undefined && typeof data.overallComment !== 'string') {
        throw Object.assign(new Error('Invalid overall comment type'), { status: 400 })
      }

      // Save draft fields
      pe.draftSelfScores = mergeDraft(pe.draftSelfScores, data.scores)
      pe.draftSelfComments = mergeDraft(pe.draftSelfComments, data.comments)
      pe.draftSelfOverallComment = data.overallComment || ''
      pe.draftSelfSavedAt = new Date()
    } else if (formType === 'supervisor-rating') {
      if (data.scores) {
        Object.keys(data.scores).forEach(key => {
          const val = data.scores[key]
          // Accept numbers or string numbers, convert strings to numbers
          if (val !== null && val !== undefined) {
            if (typeof val === 'string') {
              if (val.trim() === '') {
                data.scores[key] = null
                return
              }
              const num = Number(val)
              if (Number.isNaN(num)) {
                throw Object.assign(new Error(`Invalid score type for ${key}`), { status: 400 })
              }
              data.scores[key] = num // Convert string to number
            } else if (typeof val !== 'number') {
              throw Object.assign(new Error(`Invalid score type for ${key}`), { status: 400 })
            }
          }
        })
      }
      if (data.factorComments) {
        Object.keys(data.factorComments).forEach(key => {
          const val = data.factorComments[key]
          if (val !== undefined && typeof val !== 'string') {
            throw Object.assign(new Error(`Invalid comment type for ${key}`), { status: 400 })
          }
        })
      }
      if (data.sections) {
        Object.keys(data.sections).forEach(key => {
          const val = data.sections[key]
          if (val !== undefined && typeof val !== 'string') {
            throw Object.assign(new Error(`Invalid section type for ${key}`), { status: 400 })
          }
        })
      }

      // Save draft fields
      pe.draftSupervisorScores = mergeDraft(pe.draftSupervisorScores, data.scores)
      pe.draftSupervisorFactorComments = mergeDraft(pe.draftSupervisorFactorComments, data.factorComments)
      pe.draftSupervisorSections = mergeDraft(pe.draftSupervisorSections, data.sections)
      pe.draftSupervisorSavedAt = new Date()
    } else if (formType === 'evaluator2-rating') {
      if (data.scores) {
        Object.keys(data.scores).forEach(key => {
          const val = data.scores[key]
          // Accept numbers or string numbers, convert strings to numbers
          if (val !== null && val !== undefined) {
            if (typeof val === 'string') {
              if (val.trim() === '') {
                data.scores[key] = null
                return
              }
              const num = Number(val)
              if (Number.isNaN(num)) {
                throw Object.assign(new Error(`Invalid score type for ${key}`), { status: 400 })
              }
              data.scores[key] = num // Convert string to number
            } else if (typeof val !== 'number') {
              throw Object.assign(new Error(`Invalid score type for ${key}`), { status: 400 })
            }
          }
        })
      }
      if (data.comments) {
        Object.keys(data.comments).forEach(key => {
          const val = data.comments[key]
          if (val !== undefined && typeof val !== 'string') {
            throw Object.assign(new Error(`Invalid comment type for ${key}`), { status: 400 })
          }
        })
      }
      if (data.overallComment !== undefined && typeof data.overallComment !== 'string') {
        throw Object.assign(new Error('Invalid overall comment type'), { status: 400 })
      }

      // Save draft fields
      pe.draftEvaluator2Scores = mergeDraft(pe.draftEvaluator2Scores, data.scores)
      pe.draftEvaluator2Comments = mergeDraft(pe.draftEvaluator2Comments, data.comments)
      pe.draftEvaluator2OverallComment = data.overallComment || ''
      pe.draftEvaluator2SavedAt = new Date()
    } else if (formType === 'evaluator3-rating') {
      if (data.scores) {
        Object.keys(data.scores).forEach(key => {
          const val = data.scores[key]
          // Accept numbers or string numbers, convert strings to numbers
          if (val !== null && val !== undefined) {
            if (typeof val === 'string') {
              if (val.trim() === '') {
                data.scores[key] = null
                return
              }
              const num = Number(val)
              if (Number.isNaN(num)) {
                throw Object.assign(new Error(`Invalid score type for ${key}`), { status: 400 })
              }
              data.scores[key] = num // Convert string to number
            } else if (typeof val !== 'number') {
              throw Object.assign(new Error(`Invalid score type for ${key}`), { status: 400 })
            }
          }
        })
      }
      if (data.comments) {
        Object.keys(data.comments).forEach(key => {
          const val = data.comments[key]
          if (val !== undefined && typeof val !== 'string') {
            throw Object.assign(new Error(`Invalid comment type for ${key}`), { status: 400 })
          }
        })
      }
      if (data.overallComment !== undefined && typeof data.overallComment !== 'string') {
        throw Object.assign(new Error('Invalid overall comment type'), { status: 400 })
      }

      // Save draft fields
      pe.draftEvaluator3Scores = mergeDraft(pe.draftEvaluator3Scores, data.scores)
      pe.draftEvaluator3Comments = mergeDraft(pe.draftEvaluator3Comments, data.comments)
      pe.draftEvaluator3OverallComment = data.overallComment || ''
      pe.draftEvaluator3SavedAt = new Date()
    } else if (formType === 'deliberation') {
      if (data.scores) {
        Object.keys(data.scores).forEach(key => {
          const val = data.scores[key]
          if (val !== null && val !== undefined) {
            if (typeof val === 'string') {
              if (val.trim() === '') {
                data.scores[key] = null
                return
              }
              const num = Number(val)
              if (Number.isNaN(num)) {
                throw Object.assign(new Error(`Invalid score type for ${key}`), { status: 400 })
              }
              data.scores[key] = num
            } else if (typeof val !== 'number') {
              throw Object.assign(new Error(`Invalid score type for ${key}`), { status: 400 })
            }
          }
        })
      }
      if (data.comments) {
        Object.keys(data.comments).forEach(key => {
          const val = data.comments[key]
          if (val !== undefined && typeof val !== 'string') {
            throw Object.assign(new Error(`Invalid comment type for ${key}`), { status: 400 })
          }
        })
      }
      if (data.overallComment !== undefined && typeof data.overallComment !== 'string') {
        throw Object.assign(new Error('Invalid overall comment type'), { status: 400 })
      }

      pe.draftDeliberationScores = data.scores || {}
      pe.draftDeliberationComments = data.comments || {}
      pe.draftDeliberationOverallComment = data.overallComment || ''
      pe.draftDeliberationSavedAt = new Date()
    }

    await pe.save()

    // Return the exact values acknowledged by MongoDB. Close handlers should
    // use this write response as their source of truth instead of issuing an
    // immediate follow-up GET that can be stale at a browser/proxy boundary.
    const toPlainObject = (value) => value?.toObject?.() || value || {}
    const persistedDrafts = {
      'self-rating': {
        scores: toPlainObject(pe.draftSelfScores),
        comments: toPlainObject(pe.draftSelfComments),
        overallComment: pe.draftSelfOverallComment || '',
        savedAt: pe.draftSelfSavedAt,
      },
      'supervisor-rating': {
        scores: toPlainObject(pe.draftSupervisorScores),
        factorComments: toPlainObject(pe.draftSupervisorFactorComments),
        sections: toPlainObject(pe.draftSupervisorSections),
        savedAt: pe.draftSupervisorSavedAt,
      },
      'evaluator2-rating': {
        scores: toPlainObject(pe.draftEvaluator2Scores),
        comments: toPlainObject(pe.draftEvaluator2Comments),
        overallComment: pe.draftEvaluator2OverallComment || '',
        savedAt: pe.draftEvaluator2SavedAt,
      },
      'evaluator3-rating': {
        scores: toPlainObject(pe.draftEvaluator3Scores),
        comments: toPlainObject(pe.draftEvaluator3Comments),
        overallComment: pe.draftEvaluator3OverallComment || '',
        savedAt: pe.draftEvaluator3SavedAt,
      },
      deliberation: {
        scores: toPlainObject(pe.draftDeliberationScores),
        comments: toPlainObject(pe.draftDeliberationComments),
        overallComment: pe.draftDeliberationOverallComment || '',
        savedAt: pe.draftDeliberationSavedAt,
      },
    }

    return { success: true, data: persistedDrafts[formType] }
  })
}

/**
 * Filters PE response fields based on user role.
 * 
 * When role is 'employee' and status is 'deliberation':
 * - Excludes deliberation-related fields: deliberationScore, deliberationConfirmedAt, deliberationConfirmedBy
 * - Excludes evaluator 2 & 3 override data: evaluator2Scores, evaluator2FactorComments, evaluator3Scores, evaluator3FactorComments
 * 
 * When status is 'completed':
 * - deliberationScore is included in all responses
 * 
 * Requirements: 4.6, 4.7
 */
export const filterPEForEmployee = (pe, userRole) => {
  if (!pe || typeof pe !== 'object') return pe

  // Only filter for employee role
  if (userRole !== 'employee') return pe

  // Administrative closure must not publish previously restricted deliberation metadata.
  const visibilityStatus = pe.status === 'administratively-closed'
    ? (pe.administrativeCloseout?.previousStatus || 'deliberation')
    : pe.status
  if (visibilityStatus === 'deliberation') {
    // Create a shallow copy to avoid mutating the original
    const filtered = { ...pe }

    // Keep deliberationScore if employee needs to acknowledge (override case)
    // Override case: deliberationScore is set AND differs from original total AND not yet acknowledged
    const needsAcknowledgment =
      pe.deliberationScore != null &&
      pe.deliberationAcknowledgedAt == null &&
      pe.deliberationScore !== pe.totalScore // totalScore is the original evaluated score

    if (!needsAcknowledgment) {
      // Hide deliberationScore if not needed for acknowledgment (e.g., agree case already completed)
      delete filtered.deliberationScore
    }

    // Always hide deliberation metadata (who confirmed, when)
    delete filtered.deliberationConfirmedAt
    delete filtered.deliberationConfirmedBy

    // Keep evaluator 2 & 3 scores and comments for resolved score calculation and comment display
    // (needed for "Final Score" column and its corresponding evaluator comment)

    return filtered
  }

  // For all other statuses (including 'completed'), return unfiltered
  // deliberationScore will be included in 'completed' responses
  return pe
}
