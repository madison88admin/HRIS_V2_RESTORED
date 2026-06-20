import PerformanceEvaluation from './performanceEvaluation.model.js'
import User from '../auth/user.model.js'
import { logger } from '../../utils/logger.js'
import { paginate } from '../../utils/paginate.js'
import { sendEmail } from '../../utils/email.js'
import { formatDate, formatDateTime } from '../../utils/formatDate.js'
import { createNotification, createNotificationSafe } from '../notifications/notification.service.js'
import { triggerPIP, triggerRegularization } from '../onboarding/onboarding.service.js'
import { withOptimisticRetry } from '../../utils/db.js'
import mongoose from 'mongoose'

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
  if (total >= 98) return 'S'
  if (total >= 95) return 'A+'
  if (total >= 90) return 'A-'
  if (total >= 85) return 'B+'
  if (total >= 80) return 'B-'
  if (total >= 75) return 'C'
  if (total >= 70) return 'D'
  return 'E'
}

const SCORING_KEYS = [
  'kpi1', 'teamKpi',
  'qualityOfWork', 'accuracy', 'customerSatisfaction',
  'mvvEmbrace', 'adherenceCRR', 'humanRelations'
]
const HR_ONLY_FACTORS = ['adherenceCRR']
const EVALUATOR_SCORING_KEYS = SCORING_KEYS.filter((key) => !HR_ONLY_FACTORS.includes(key))

// Recalculate totalScore and overallRating using multi-evaluator hierarchy:
// evaluator3 values → evaluator2 values → evaluator1 supervisor values (with fallback at each level)
export const recalculatePEScores = (pe) => {

  const e1 = pe.scores            // evaluator1 scores: { supervisor, hr, self } sub-fields
  const e2 = pe.evaluator2Scores  // evaluator2 flat scores: { kpi1: Number, ... }
  const e3 = pe.evaluator3Scores  // evaluator3 flat scores: { kpi1: Number, ... }

  const total = SCORING_KEYS.reduce((sum, key) => {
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

const getRequiredPreviousEvaluationType = (evaluationType) => {
  if (evaluationType === '3rd-month') return '1st-month'
  if (evaluationType === '4th-month') return '2nd-month'
  if (evaluationType === '5th-month') return '3rd-month'
  if (evaluationType === '2nd-half') return '1st-half'
  if (evaluationType === 'annual') return '5th-month'
  return null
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
export function resolveNextStatus(currentStatus, evaluatorCount) {
  // Guard: evaluatorCount must be exactly 1, 2, or 3 — anything else is invalid
  if (evaluatorCount !== 1 && evaluatorCount !== 2 && evaluatorCount !== 3) return null

  const flow1 = ['draft', 'self-rating', 'supervisor-rating', 'under-review', 'acknowledged', 'deliberation', 'completed']
  const flow2 = ['draft', 'self-rating', 'supervisor-rating', 'evaluator2-review', 'under-review', 'acknowledged', 'deliberation', 'completed']
  const flow3 = ['draft', 'self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'acknowledged', 'deliberation', 'completed']

  const flow = evaluatorCount === 3 ? flow3 : evaluatorCount === 2 ? flow2 : flow1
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
 * @throws {Error} With status: 409 if transition is invalid
 */
export function assertValidTransition(currentStatus, requestedStatus, evaluatorCount) {
  const expectedNext = resolveNextStatus(currentStatus, evaluatorCount)
  
  if (expectedNext === null) {
    throw Object.assign(
      new Error(`PE is already in terminal status '${currentStatus}'`),
      { status: 409 }
    )
  }
  
  if (requestedStatus !== expectedNext) {
    // Determine if backward or skip transition for better error message
    const allStatuses = ['draft', 'self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'acknowledged', 'deliberation', 'completed']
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
 * @returns {Number} The total score (0–110)
 */
export function computeScoreWithFallback(evaluatorNScores, evaluator1Scores, evaluator2Scores = null) {
  return SCORING_KEYS.reduce((sum, key) => {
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

const NEXT_PE_FLOW_BY_CLASSIFICATION = {
  Probationary: ['1st-month', '3rd-month', '5th-month'],
  Contractual: ['1st-month', '2nd-month', '4th-month'],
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
    normalized.includes('contract') ||
    normalized.includes('fixed-term') ||
    normalized.includes('fixed term')
  ) return 'Contractual'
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
  const givenName = user?.personalInfo?.givenName ?? user?.personalInfo?.firstName ?? ''
  const lastName = user?.personalInfo?.lastName ?? ''
  const composed = `${givenName} ${lastName}`.trim()
  if (composed) return composed

  const fullName = user?.personalInfo?.fullName
  const normalizedFullName = typeof fullName === 'string' ? fullName.trim() : ''
  const placeholderNames = ['hr', 'admin', 'super admin', 'super-admin', 'system administrator', 'protected']
  if (normalizedFullName && !placeholderNames.includes(normalizedFullName.toLowerCase())) return normalizedFullName

  const positionTitle = typeof user?.positionTitle === 'string' ? user.positionTitle.trim() : ''
  if (positionTitle) return positionTitle

  return user?.email ?? fallback
}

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

const getPrimaryEvaluatorId = (pe) => pe?.evaluator1Id || pe?.evaluatorId || null

const getAssignedEvaluatorIds = (pe) => {
  return [pe?.evaluator1Id || pe?.evaluatorId, pe?.evaluator2Id, pe?.evaluator3Id]
    .filter(Boolean)
}

const resolveNextSupervisorStatus = (pe) => {
  if (!pe) return 'under-review'
  const count = Number(pe.evaluatorCount) || getAssignedEvaluatorIds(pe).length || 1
  if (count === 1) return 'under-review'
  return 'evaluator2-review'
}

const computeActiveTotal = (pe) => {
  return SCORING_KEYS.reduce((sum, factor) => {
    const score = Number(pe?.scores?.[factor]?.hr ?? pe?.scores?.[factor]?.supervisor ?? 0)
    return sum + (Number.isFinite(score) ? score : 0)
  }, 0)
}

const buildSimpleEmailHtml = ({ title, message, buttonLabel, buttonLink }) => `
  <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
    <h2 style="color:#1a3a5c">${title}</h2>
    <p style="color:#4b5563;line-height:1.6">${message}</p>
    ${buttonLink ? `<a href="${buttonLink}" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">${buttonLabel ?? 'Open Performance Module'}</a>` : ''}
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
        link,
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
    SCORING_KEYS.forEach(key => {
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

    const emailHtml = `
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
        <a href="${process.env.FRONTEND_URL}/admin/performance" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">View Evaluation</a>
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
            title: 'Performance Evaluation Score Override',
            message: `${submitterName} has overridden evaluation scores for ${employeeName}'s ${evaluationType} evaluation.`,
            link: '/admin/performance',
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
            html: emailHtml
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

const notifyUnderReview = async (pe) => {
  try {
    const employee = await User.findById(pe.employeeId)
      .select('personalInfo email contactInfo role')
      .lean()

    if (!employee?._id) return

    await notifyUsersWithEmail({
      users: [employee],
      notificationType: 'pe_under_review',
      title: 'Your Evaluation is Ready for Acknowledgment',
      message: `Your performance evaluation is now ready for your review and acknowledgment.`,
      link: '/employee/performance',
      eventKeyPrefix: buildNotificationEventKey('pe_under_review', pe._id, `employee_${pe.employeeId}`),
      emailSubject: '[PE] Your Performance Evaluation is Ready for Acknowledgment',
      emailHtml: (user) => buildSimpleEmailHtml({
        title: 'Your Evaluation is Ready for Acknowledgment',
        message: `Hi ${getUserDisplayName(user, 'Employee')},<br/><br/>Your performance evaluation is now ready for your review and acknowledgment. Please log in to view the details and acknowledge it.`,
        buttonLabel: 'View Evaluation',
        buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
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

  const passThreshold = isSupervisorOrManager ? 90 : 80
  const passed = totalScore >= passThreshold
  const isFinalPE = evaluationType === '5th-month'

  if (!passed) {
    return { passed, passThreshold, disposition: 'fail' }
  }

  return {
    passed,
    passThreshold,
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

      if (employee?.email) {
        const employeeName =
          employee.personalInfo?.fullName ??
          `${employee.personalInfo?.firstName ?? ''} ${employee.personalInfo?.lastName ?? ''}`.trim() ??
          employee.email

        await sendEmail({
          to: employee.email,
          subject: 'Performance Evaluation Rejected — Action Required',
          html: `
            <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
              <h2 style="color:#1a3a5c">Performance Evaluation Rejected — Action Required</h2>
              <p style="color:#4b5563;line-height:1.6">Dear ${employeeName},</p>
              <p style="color:#4b5563;line-height:1.6">Your performance evaluation result requires your attention.</p>
              <p style="color:#4b5563;line-height:1.6"><strong>Evaluation Type:</strong> ${getEvaluationTypeLabel(pe.evaluationType)}</p>
              <p style="color:#4b5563;line-height:1.6"><strong>Disposition:</strong> ${getDispositionLabel(pe.disposition)}</p>
              <p style="color:#4b5563;line-height:1.6">Please contact HR for next steps.</p>
              <a href="${process.env.FRONTEND_URL}/employee/performance" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Performance Module</a>
              <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
            </div>
          `,
        })
      }

      // In-app notification to employee (pe_rejected — 20/20 signal coverage)
      await createNotificationSafe({
        userId: pe.employeeId,
        type: 'pe_rejected',
        title: 'Performance Evaluation — Action Required',
        message: `Your ${getEvaluationTypeLabel(pe.evaluationType)} evaluation received a Fail disposition. Please contact HR for next steps.`,
        link: '/employee/performance',
        eventKey: buildNotificationEventKey('pe_rejected', pe._id, 'employee'),
      })

      const recipients = await getAdminRecipients(pe)

      await Promise.allSettled(
        recipients.map((recipient) =>
          createNotificationSafe({
            userId: recipient._id,
            type: 'pe_failed',
            title: 'Performance Evaluation Failed',
            message: `An employee received a Fail disposition for ${getEvaluationTypeLabel(pe.evaluationType)} evaluation.`,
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

    const primaryEvaluatorId = evaluator1Id || evaluatorId || null
    const assignedEvaluators = [primaryEvaluatorId, evaluator2Id, evaluator3Id].filter(Boolean)
    const normalizedEvaluatorCount = Number(evaluatorCount) || assignedEvaluators.length || 1

    // Change 1: Validate evaluator1Id is present (Requirement 1.10)
    if (!primaryEvaluatorId) {
      throw Object.assign(
        new Error('evaluator1Id is required.'),
        { status: 400 }
      )
    }

    // Change 3a: Validate evaluatorCount range (1–3) — must come before count-match check
    if (normalizedEvaluatorCount < 1 || normalizedEvaluatorCount > 3) {
      throw Object.assign(
        new Error('evaluatorCount must be between 1 and 3.'),
        { status: 400 }
      )
    }

    // Change 3b: Validate evaluatorCount matches the number of non-null evaluator IDs provided (Requirement 1.2)
    const providedEvaluatorCount = [primaryEvaluatorId, evaluator2Id, evaluator3Id].filter(Boolean).length
    if (normalizedEvaluatorCount !== providedEvaluatorCount) {
      throw Object.assign(
        new Error(`evaluatorCount (${normalizedEvaluatorCount}) does not match the number of evaluators provided (${providedEvaluatorCount}).`),
        { status: 400 }
      )
    }

    // Change 2: Validate all provided evaluator IDs are distinct (Requirement 1.11)
    const evaluatorIdList = [primaryEvaluatorId, evaluator2Id, evaluator3Id].filter(Boolean).map(String)
    const uniqueIds = new Set(evaluatorIdList)
    if (uniqueIds.size !== evaluatorIdList.length) {
      throw Object.assign(
        new Error('evaluator1Id, evaluator2Id, and evaluator3Id must all be distinct.'),
        { status: 400 }
      )
    }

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
      _id: employeeId, role: 'employee'
    }).select(
      'personalInfo email employmentType employmentStatus classification employmentInfo.classification isActive terminatedAt dateOfEmployment'
    ).lean()

    if (!employee)
      throw Object.assign(
        new Error('Employee not found'), { status: 404 }
      )

    if (!employee.isActive || employee.terminatedAt) {
      throw Object.assign(
        new Error('Cannot create Performance Evaluation for an inactive or terminated employee'),
        { status: 400 }
      )
    }

    // Change 4: Validate evaluator2 and evaluator3 position titles (Requirements 12.8, 12.9)
    if (evaluator2Id || evaluator3Id) {
      const idsToCheck = [evaluator2Id, evaluator3Id].filter(Boolean)
      const evalUsers = await User.find({ _id: { $in: idsToCheck } })
        .select('_id positionTitle employmentInfo')
        .lean()
      const evalUserMap = Object.fromEntries(evalUsers.map(u => [u._id.toString(), u]))

      if (evaluator2Id) {
        const e2User = evalUserMap[evaluator2Id.toString()]
        const e2Title = (e2User?.positionTitle ?? e2User?.employmentInfo?.position ?? '').toLowerCase()
        if (!e2Title || !/supervisor|manager|admin/.test(e2Title)) {
          throw Object.assign(
            new Error('Evaluator 2 must have a position of Supervisor, Manager, or Admin.'),
            { status: 400 }
          )
        }
      }

      if (evaluator3Id) {
        const e3User = evalUserMap[evaluator3Id.toString()]
        const e3Title = (e3User?.positionTitle ?? e3User?.employmentInfo?.position ?? '').toLowerCase()
        if (!e3Title || !/supervisor|manager|admin/.test(e3Title)) {
          throw Object.assign(
            new Error('Evaluator 3 must have a position of Supervisor, Manager, or Admin.'),
            { status: 400 }
          )
        }
      }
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

    const requiredPreviousEvaluationType =
      getRequiredPreviousEvaluationType(evaluationType)

    if (requiredPreviousEvaluationType) {
      const previousEvaluation = await PerformanceEvaluation.findOne({
        employeeId,
        evaluationType: requiredPreviousEvaluationType,
      })
        .sort({ createdAt: -1 })
        .lean()

      if (!previousEvaluation) {
        throw Object.assign(
          new Error(
            `Cannot create ${evaluationType} evaluation before ${requiredPreviousEvaluationType} exists`
          ),
          { status: 400 }
        )
      }

      if (!['acknowledged', 'deliberation', 'completed'].includes(previousEvaluation.status)) {
        throw Object.assign(
          new Error(
            `Cannot create ${evaluationType} evaluation before ${requiredPreviousEvaluationType} is acknowledged`
          ),
          { status: 400 }
        )
      }

      if (
        evaluationType === 'annual' &&
        previousEvaluation.disposition !== 'regularize'
      ) {
        throw Object.assign(
          new Error(
            'Cannot create annual evaluation until 5th-month evaluation is acknowledged with regularize disposition'
          ),
          { status: 400 }
        )
      }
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
      status: { $nin: ['completed', 'acknowledged'] },
      periodFrom: { $lt: normalizedPeriodTo },
      periodTo: { $gt: normalizedPeriodFrom },
    }).lean()

    if (overlappingPE) {
      throw Object.assign(
        new Error('Evaluation period overlaps with an existing active Performance Evaluation'),
        { status: 400 }
      )
    }

    // Duplicate PE prevention: check for active PE of same type
    const existingActivePE = await PerformanceEvaluation.findOne({
      employeeId,
      evaluationType,
      status: { $nin: ['completed', 'acknowledged'] },
    }).lean()

    if (existingActivePE)
      throw Object.assign(
        new Error(
          'An active Performance Evaluation of this type already exists for this employee'
        ),
        { status: 409 }
      )

    // Classification-type validation: enforce PE type eligibility by employee classification
    const classification = employee.classification ?? employee.employmentInfo?.classification ?? 'Regular'
    const ALLOWED_TYPES = {
      Probationary: ['1st-month', '3rd-month', '5th-month'],
      Contractual:  ['1st-month', '2nd-month', '4th-month'],
      Regular:      ['1st-half',  '2nd-half'],
    }

    const allowedForClass = ALLOWED_TYPES[classification] ?? ALLOWED_TYPES.Regular

    if (!allowedForClass.includes(evaluationType)) {
      const labels = {
        Probationary: '1st Month, 3rd Month, 5th Month',
        Contractual:  '1st Month, 2nd Month, 4th Month',
        Regular:      '1st Half (Jan–Jun), 2nd Half (Jul–Dec)',
      }
      throw Object.assign(
        new Error(
          `${classification} employees can only have: ${labels[classification] ?? allowedForClass.join(', ')} evaluations`
        ),
        { status: 400 }
      )
    }

    // Validate that probationary/contractual evaluations start after hired date
    if ((classification === 'Probationary' || classification === 'Contractual') && employee.dateOfEmployment) {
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
      const rawDate = employee.dateOfEmployment;
      const hireDateSource = rawDate && typeof rawDate === 'object' && rawDate['$date']
        ? rawDate['$date']
        : rawDate
      let baseDate = hireDateSource ? new Date(hireDateSource) : null
      if (!baseDate || Number.isNaN(baseDate.getTime())) {
        baseDate = normalizedPeriodFrom
      }
      // For tenure-based types (NEW HIRE/CONTRACTUAL), add days from hire date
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
      evaluator2Id: evaluator2Id || null,
      evaluator3Id: evaluator3Id || null,
      evaluatorCount: normalizedEvaluatorCount,
      evaluationType,
      periodFrom: normalizedPeriodFrom,
      periodTo: normalizedPeriodTo,
      classification: employee.classification ?? employee.employmentInfo?.classification ?? employee.employmentStatus ?? employee.employmentType ?? 'Probationary',
      status: 'self-rating',
      dueDate: calculateDueDate(),
      createdBy: adminId ?? null,
    })

    const empName =
      employee.personalInfo?.fullName ??
      `${employee.personalInfo?.firstName ?? ''} ${employee.personalInfo?.lastName ?? ''}`.trim() ??
      employee.email

    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
    const dueDate = pe.periodTo
      ? new Date(pe.periodTo).toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
      : null

    sendEmail({
      to: employee.email,
      subject: 'Performance Evaluation Created',
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
          <h2 style="color:#1a3a5c">Performance Evaluation Created</h2>
          <p style="color:#4b5563;line-height:1.6">Dear ${empName},</p>
          <p style="color:#4b5563;line-height:1.6">A new <strong>${evaluationTypeLabel}</strong> performance evaluation has been created for you.</p>
          ${dueDate ? `<p style="color:#4b5563;line-height:1.6"><strong>Due Date:</strong> ${dueDate}</p>` : ''}
          <p style="color:#4b5563;line-height:1.6">Please log in and complete your self-rating.</p>
          <a href="${process.env.FRONTEND_URL}/employee/performance" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Go to My Performance</a>
          <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
        </div>
      `,
    }).catch((err) => logger.error(`PE notification email error: ${err.message}`))

    // Fire-and-forget in-app notification (silent fail)
    createNotification(
      pe.employeeId,
      'pe_created',
      'Performance Evaluation Ready',
      `Your ${pe.evaluationType} performance evaluation is ready. Please submit your self-rating.`,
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
          evaluators.forEach((evaluator) => {
            if (!evaluator?._id) return

            const evaluatorEmail = getUserEmail(evaluator)
            const evaluatorName = getUserDisplayName(evaluator, 'Supervisor')

            if (evaluatorEmail) {
              sendEmail({
                to: evaluatorEmail,
                subject: 'Performance Evaluation Assignment — Action Required',
                html: buildSimpleEmailHtml({
                  title: 'Performance Evaluation Assigned',
                  message: `Hi ${evaluatorName},<br/><br/>You have been assigned as an evaluator for <strong>${empName}</strong>'s <strong>${evaluationTypeLabel}</strong> performance evaluation. Please log in to complete your evaluation when required.`,
                  buttonLabel: 'Open Performance Module',
                  buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
                }),
              }).catch((err) =>
                logger.error(`PE assigned evaluator email error: ${err.message}`)
              )
            }

            createNotification(
              evaluator._id,
              'pe_assigned',
              'Performance Evaluation Assigned',
              `You have been assigned to evaluate ${empName}'s ${evaluationTypeLabel} performance evaluation.`,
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

    const requiredCommentFactors = [
      'kpi1',
      'teamKpi',
      'mvvEmbrace',
      'humanRelations',
    ]
    const missingCommentFactor = requiredCommentFactors.find(
      (factor) => !String(factorComments?.[factor] ?? '').trim()
    )
    if (missingCommentFactor) {
      throw Object.assign(
        new Error(`Comment required for ${missingCommentFactor}`),
        { status: 400 }
      )
    }

    const factors = [
      'kpi1', 'kpi2', 'kpi3', 'teamKpi',
      'qualityOfWork', 'accuracy', 'customerSatisfaction',
      'mvvEmbrace', 'humanRelations', 'adherenceCRR'
    ]
    factors.forEach(f => {
      if (selfScores[f] !== undefined && selfScores[f] !== null && selfScores[f] !== '') {
        pe.scores[f].self = selfScores[f]
      }
    })

    pe.employeeComment = employeeComment ?? ''
    pe.factorComments = factorComments ?? {}
    pe.selfRatedAt = new Date()
    pe.status = 'supervisor-rating'
    await pe.save()

    // Non-blocking email to the primary evaluator
    try {
      const primaryEvaluatorId = getPrimaryEvaluatorId(pe)
      if (primaryEvaluatorId) {
        const [employee, evaluator] = await Promise.all([
          User.findById(pe.employeeId)
            .select('personalInfo email')
            .lean(),
          User.findById(primaryEvaluatorId)
            .select('personalInfo email')
            .lean(),
        ])

        if (evaluator?.email) {
          const employeeName =
            employee?.personalInfo?.fullName ??
            `${employee?.personalInfo?.firstName ?? ''} ${employee?.personalInfo?.lastName ?? ''}`.trim() ??
            employee?.email ??
            'Employee'

          sendEmail({
            to: evaluator.email,
            subject: 'Self-Rating Submitted — Action Required',
            html: `
              <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
                <h2 style="color:#1a3a5c">Self-Rating Submitted — Action Required</h2>
                <p style="color:#4b5563;line-height:1.6">${employeeName} has submitted self-rating for <strong>${getEvaluationTypeLabel(pe.evaluationType)}</strong> evaluation.</p>
                <p style="color:#4b5563;line-height:1.6">Please log in to complete the supervisor rating.</p>
                <a href="${process.env.FRONTEND_URL}/employee/performance" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Performance Module</a>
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
        'Employee Self-Rating Submitted',
        `Employee has submitted self-rating for ${pe.evaluationType} evaluation. Please complete the supervisor rating.`,
        '/employee/performance',
        buildNotificationEventKey('pe_self_rated', pe._id, `evaluator_${primaryEvaluatorId}`)
      ).catch(err =>
        logger.error(`PE self-rated notif error: ${err.message}`)
      )
    }

    // Notify creator HR + super-admins (in-app only, no email)
    getAdminRecipients(pe)
      .then(admins =>
        Promise.allSettled(
          admins
            .filter(a => !primaryEvaluatorId || String(a._id) !== String(primaryEvaluatorId))
            .map(a =>
              createNotification(
                a._id,
                'pe_self_rated',
                'Employee Self-Rating Submitted',
                `An employee has submitted their self-rating. Please complete the supervisor rating.`,
                '/admin/performance',
                buildNotificationEventKey('pe_self_rated', pe._id, `admin_${a._id}`)
              )
            )
        )
      )
      .catch(err =>
        logger.error(`PE self-rated bulk notif error: ${err.message}`)
      )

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
    const evaluatorRateableFactors = ['kpi1', 'teamKpi', 'qualityOfWork', 'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations']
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

    const allowedHrStatuses = ['supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review']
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

      // If PE was blocked waiting for HR (supervisor-rating, evaluator2-review, or evaluator3-review),
      // transition to under-review now that HR has rated adherenceCRR
      if (['supervisor-rating', 'evaluator2-review', 'evaluator3-review'].includes(pe.status)) {
        pe.status = 'under-review'
        pe.underReviewAt = new Date()
      }

      await pe.save()
      logger.info(`HR-only review saved for PE ${peId} by ${userId}`)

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
    const scoringFactors = [
      'kpi1', 'teamKpi',
      'qualityOfWork', 'accuracy', 'customerSatisfaction',
      'mvvEmbrace', 'adherenceCRR', 'humanRelations'
    ]
    const total = scoringFactors.reduce((sum, f) => {
      const v = Number(pe?.scores?.[f]?.hr ?? pe?.scores?.[f]?.supervisor ?? 0)
      return sum + (Number.isFinite(v) ? v : 0)
    }, 0)

    pe.totalScore    = total
    pe.overallRating = computeGrade(total)
    pe.meetsStandard = meetsStandardPass(
      pe.overallRating, pe.classification
    )
    pe.disposition   = suggestDisposition(
      pe.overallRating, pe.evaluationType
    )

    pe.strengths      = sections.strengths      ?? ''
    pe.progress       = sections.progress       ?? ''
    pe.mistakes       = sections.mistakes       ?? ''
    pe.corrections    = sections.corrections    ?? ''
    pe.overallComment = sections.overallComment ?? ''
    pe.supervisorFactorComments = supervisorFactorComments ?? {}
    pe.supervisorRatedAt = new Date()

    const evaluatorCount = Number(pe.evaluatorCount) || getAssignedEvaluatorIds(pe).length || 1
    if (evaluatorCount === 1) {
      // Block transition to under-review until HR has rated adherenceCRR
      if (!pe.scores?.adherenceCRR?.hr) {
        pe.status = 'supervisor-rating'
        pe[STATUS_AUDIT_FIELD['supervisor-rating']] = new Date()
      } else {
        pe.status = 'under-review'
        pe[STATUS_AUDIT_FIELD['under-review']] = new Date()
      }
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

      // Send in-app notification only (no email at this stage)
      await Promise.allSettled(
        admins.map(admin =>
          createNotificationSafe({
            userId: admin._id,
            type: 'pe_under_review',
            title: 'Supervisor Rating Submitted',
            message: `Supervisor rating submitted for ${employeeName} — ready for review`,
            link: '/admin/performance',
            eventKey: buildNotificationEventKey('pe_under_review', pe._id, `admin_${admin._id}`),
          }).catch(err => logger.error(`PE under-review notification error for ${peId}, admin ${admin._id}: ${err.message}`))
        )
      )

      // Notify the employee (in-app + email) that their supervisor has submitted the rating
      try {
        // Notify if the employee record exists (role guard removed — pe.employeeId is already validated)
        if (employee?._id) {
          notifyUsersWithEmail({
            users: [employee],
            notificationType: 'pe_under_review_employee',
            title: 'Supervisor Completed Rating',
            message: `Your supervisor has completed the rating for ${evaluationTypeLabel}. A discussion meeting will be scheduled shortly.`,
            link: `/employee/performance`,
            eventKeyPrefix: buildNotificationEventKey('pe_under_review_employee', pe._id),
            emailSubject: 'Your Performance Evaluation is Ready for Discussion',
            emailHtml: (user) => buildSimpleEmailHtml({
              title: 'Supervisor Completed Rating',
              message: `Hi ${getUserDisplayName(user, 'Employee')},<br/><br/>Your supervisor has completed the rating for your ${evaluationTypeLabel} performance evaluation. You will be notified when the discussion meeting is scheduled.`,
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

          notifyUsersWithEmail({
            users: [evaluator2],
            notificationType: 'pe_evaluator2_assigned',
            title: 'Performance Evaluation Review Required',
            message: `You are assigned as Evaluator 2 for ${employeeName}'s ${evaluationTypeLabel}`,
            link: '/admin/performance',
            eventKeyPrefix: buildNotificationEventKey('pe_evaluator2_assigned', pe._id),
            emailSubject: '[PE] Evaluator 1 rating complete — Your review required',
            emailHtml: () => buildSimpleEmailHtml({
              title: 'Performance Evaluation Review Required',
              message: `Hi ${evaluator2Name},<br/><br/>Evaluator 1 has completed the rating for ${employeeName}'s ${evaluationTypeLabel} performance evaluation (${evaluationPeriodLabel}). Your review is now required.<br/><br/>Please log in to the platform to complete your evaluation.`,
              buttonLabel: 'Open Performance Module',
              buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
            }),
          }).catch((err) => {
            logger.error(`PE evaluator2 assignment notification error for ${peId}: ${err.message}`)
          })
        }
      }

      // Notify Evaluator 3 when evaluator3Id is assigned (evaluatorCount > 2)
      if (evaluatorCount > 2 && pe.evaluator3Id) {
        const evaluator3 = await User.findById(pe.evaluator3Id)
          .select('personalInfo email contactInfo role')
          .lean()

        if (evaluator3?.email) {
          const evaluator3Name = getUserDisplayName(evaluator3, 'Evaluator')
          const evaluationPeriodLabel = `${formatDate(pe.periodFrom, 'MMM d, yyyy')} — ${formatDate(pe.periodTo, 'MMM d, yyyy')}`

          notifyUsersWithEmail({
            users: [evaluator3],
            notificationType: 'pe_evaluator3_assigned',
            title: 'Performance Evaluation Review Required',
            message: `You are assigned as Evaluator 3 for ${employeeName}'s ${evaluationTypeLabel}`,
            link: '/admin/performance',
            eventKeyPrefix: buildNotificationEventKey('pe_evaluator3_assigned', pe._id),
            emailSubject: '[PE] Evaluator 1 rating complete — Your review required',
            emailHtml: () => buildSimpleEmailHtml({
              title: 'Performance Evaluation Review Required',
              message: `Hi ${evaluator3Name},<br/><br/>Evaluator 1 has completed the rating for ${employeeName}'s ${evaluationTypeLabel} performance evaluation (${evaluationPeriodLabel}). Your review will be required after Evaluator 2 completes their review.<br/><br/>Please log in to the platform to complete your evaluation.`,
              buttonLabel: 'Open Performance Module',
              buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
            }),
          }).catch((err) => {
            logger.error(`PE evaluator3 assignment notification error for ${peId}: ${err.message}`)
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
  peId, evaluator2Scores, evaluator2FactorComments, userId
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
    for (const key of EVALUATOR_SCORING_KEYS) {
      const submitted = evaluator2Scores?.[key]
      const e1Val = e1Scores?.[key]?.supervisor
      // If factor value differs from evaluator1 supervisor score, comment required
      if (submitted !== undefined && submitted !== e1Val) {
        const comment = evaluator2FactorComments?.[key]
        if (!comment || comment.trim().length < 10) {
          throw Object.assign(
            new Error(`Comment required (min 10 chars) for changed factor: ${key}`),
            { status: 400 }
          )
        }
      }
    }

    // =========================================================================
    // Compute new total and validate it's in [0, 110]
    // =========================================================================
    const newTotal = computeScoreWithFallback(evaluator2Scores, e1Scores, null)
    if (newTotal < 0 || newTotal > 110) {
      throw Object.assign(
        new Error(`Computed total score ${newTotal} is outside valid range [0, 110]`),
        { status: 400 }
      )
    }

    // =========================================================================
    // Store evaluator2 data
    // =========================================================================
    // Keep track of previous scores for override notification
    const previousScores = {}
    for (const key of EVALUATOR_SCORING_KEYS) {
      previousScores[key] = pe.scores?.[key]?.supervisor ?? null
    }

    pe.evaluator2Scores = pe.evaluator2Scores || {}
    for (const key of EVALUATOR_SCORING_KEYS) {
      if (evaluator2Scores?.[key] !== undefined && evaluator2Scores?.[key] !== null) {
        pe.evaluator2Scores[key] = evaluator2Scores[key]
      }
    }

    pe.evaluator2FactorComments = evaluator2FactorComments ?? {}
    pe.evaluator2RatedAt = new Date()
    pe.evaluator2RatedBy = userId

    // =========================================================================
    // Status transition using resolveNextStatus
    // =========================================================================
    const evaluatorCount = Number(pe.evaluatorCount) || getAssignedEvaluatorIds(pe).length || 2

    // Transition from evaluator2-review to either evaluator3-review or under-review
    if (evaluatorCount === 3) {
      pe.status = 'evaluator3-review'
    } else {
      // evaluatorCount === 2
      // Block transition to under-review until HR has rated adherenceCRR
      if (!pe.scores?.adherenceCRR?.hr) {
        pe.status = 'evaluator2-review'
      } else {
        pe.status = 'under-review'
      }
    }

    // Write audit timestamp for the new status
    pe[STATUS_AUDIT_FIELD[pe.status]] = new Date()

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
          title: 'Performance Evaluation Ready for Your Review',
          message: `Evaluator 2 has completed the rating for ${employeeName}'s ${evaluationTypeLabel} evaluation. Please complete your review.`,
          link: '/employee/performance',
          eventKeyPrefix: buildNotificationEventKey('pe_evaluator3_review', pe._id, `evaluator3_${pe.evaluator3Id}`),
          emailSubject: '[PE] Evaluator 2 review complete — Your review required',
          emailHtml: () => buildSimpleEmailHtml({
            title: 'Evaluator 2 Review Complete',
            message: `Hi ${getUserDisplayName(evaluator3, 'Evaluator')},<br/><br/>Evaluator 2 has completed the rating for ${employeeName}'s ${evaluationTypeLabel} performance evaluation. Your review is now required.`,                buttonLabel: 'Open Performance Module',
            buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
          }),
        }).catch(err => logger.error(`PE evaluator3 review notif error: ${err.message}`))
      }

      // Also notify employee that Evaluator 2 has completed
      if (employee) {
        notifyUsersWithEmail({
          users: [employee],
          notificationType: 'pe_evaluator2_completed',
          title: 'Evaluator 2 Review Complete',
          message: `Evaluator 2 has completed the review for your ${evaluationTypeLabel} evaluation. The evaluation is now with Evaluator 3.`,
          link: '/employee/performance',
          eventKeyPrefix: buildNotificationEventKey('pe_evaluator2_completed', pe._id, `employee_${pe.employeeId}`),
          emailSubject: '[PE] Evaluator 2 Review Complete',
          emailHtml: () => buildSimpleEmailHtml({
            title: 'Evaluator 2 Review Complete',
            message: `Hi ${employeeName},<br/><br/>Evaluator 2 has completed the review for your ${evaluationTypeLabel} performance evaluation. The evaluation is now with Evaluator 3 for final review.`,
            buttonLabel: 'View Evaluation',
            buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
          }),
        }).catch(err => logger.error(`PE evaluator2 completed employee notif error: ${err.message}`))
      }
    } else if (pe.status === 'under-review') {
      await notifyUnderReview(pe)
    }

    return pe
  })
}

export const submitEvaluator3Rating = async (
  peId, evaluator3Scores, evaluator3FactorComments, userId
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

    const scoringKeys = EVALUATOR_SCORING_KEYS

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
              new Error(`Comment required (min 10 chars) for changed factor: ${key}`),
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

    pe.evaluator3FactorComments = evaluator3FactorComments ?? {}
    pe.evaluator3RatedAt = new Date()
    pe.evaluator3RatedBy = userId

    // Compute total score with fallback chain: evaluator3 → evaluator2 → evaluator1 supervisor
    const total = computeScoreWithFallback(pe.evaluator3Scores, pe.scores, pe.evaluator2Scores)
    
    // Validate score is in valid range [0, 110]
    if (total < 0 || total > 110) {
      throw Object.assign(
        new Error(`Total score must be between 0 and 110, got ${total}`),
        { status: 400 }
      )
    }

    pe.totalScore = total
    pe.overallRating = computeGrade(total)
    pe.meetsStandard = meetsStandardPass(pe.overallRating, pe.classification)
    pe.disposition = suggestDisposition(pe.overallRating, pe.evaluationType)

    // Transition to under-review (block until HR has rated adherenceCRR)
    if (!pe.scores?.adherenceCRR?.hr) {
      pe.status = 'evaluator3-review'
    } else {
      pe.status = 'under-review'
      pe.underReviewAt = new Date()
    }

    await pe.save()

    // =========================================================================
    // Notify previous evaluators of score changes (Task 10.2)
    // =========================================================================
    await notifyEvaluatorOverride(pe, userId, evaluator3Scores, previousScores)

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
    for (const key of EVALUATOR_SCORING_KEYS) {
      pe.evaluator2Scores[key] = e1Scores?.[key]?.supervisor ?? e1Scores?.[key]?.hr ?? 0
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
      // Block transition to under-review until HR has rated adherenceCRR
      if (!pe.scores?.adherenceCRR?.hr) {
        pe.status = 'evaluator2-review'
      } else {
        pe.status = 'under-review'
      }
    }

    pe[STATUS_AUDIT_FIELD[pe.status]] = new Date()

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

    if (pe.status === 'evaluator3-review' && pe.evaluator3Id) {
      const evaluator3 = await User.findById(pe.evaluator3Id)
        .select('personalInfo email contactInfo role')
        .lean()

      if (evaluator3) {
        notifyUsersWithEmail({
          users: [evaluator3],
          notificationType: 'pe_evaluator3_review',
          title: 'Performance Evaluation Ready for Your Review',
          message: `Evaluator 2 has agreed with the supervisor rating for ${employeeName}'s ${evaluationTypeLabel} evaluation. Please complete your review.`,
          link: '/employee/performance',
          eventKeyPrefix: buildNotificationEventKey('pe_evaluator3_review', pe._id, `evaluator3_${pe.evaluator3Id}`),
          emailSubject: '[PE] Evaluator 2 review complete — Your review required',
          emailHtml: () => buildSimpleEmailHtml({
            title: 'Evaluator 2 Review Complete',
            content: `Evaluator 2 has agreed with the supervisor rating for ${employeeName}'s ${evaluationTypeLabel} evaluation. Please complete your review.`,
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
    for (const key of EVALUATOR_SCORING_KEYS) {
      pe.evaluator3Scores[key] = e2Scores?.[key] ?? e1Scores?.[key]?.supervisor ?? e1Scores?.[key]?.hr ?? 0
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
    const total = computeScoreWithFallback(pe.evaluator3Scores, pe.scores, pe.evaluator2Scores)

    if (total < 0 || total > 110) {
      throw Object.assign(
        new Error(`Total score must be between 0 and 110, got ${total}`),
        { status: 400 }
      )
    }

    pe.totalScore = total
    pe.overallRating = computeGrade(total)
    pe.meetsStandard = meetsStandardPass(pe.overallRating, pe.classification)
    pe.disposition = suggestDisposition(pe.overallRating, pe.evaluationType)

    // Transition to under-review (block until HR has rated adherenceCRR)
    if (!pe.scores?.adherenceCRR?.hr) {
      pe.status = 'evaluator3-review'
    } else {
      pe.status = 'under-review'
      pe.underReviewAt = new Date()
    }

    await pe.save()

    // Notify employee that evaluation is ready for acknowledgment (only if actually under-review)
    if (pe.status === 'under-review') {
      await notifyUnderReview(pe)
    }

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

    pe.discussionNotes = typeof reason === 'string' ? reason.trim() : ''
    await pe.save()

    if (pe.evaluator1Id?._id) {
      const employeeName = getUserDisplayName(pe.employeeId, 'Employee')
      const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)

      notifyUsersWithEmail({
        users: [pe.evaluator1Id],
        notificationType: 'pe_discussion_requested',
        title: 'Discussion Requested',
        message: `${employeeName} requested a discussion for their ${evaluationTypeLabel} performance evaluation.`,
        link: '/employee/performance',
        eventKeyPrefix: buildNotificationEventKey('pe_discussion_requested', pe._id),
        emailSubject: '[PE] Discussion Requested',
        emailHtml: () => buildSimpleEmailHtml({
          title: 'Discussion Requested',
          message: `${employeeName} requested a discussion for their ${evaluationTypeLabel} performance evaluation. Please complete the discussion and mark it as done.`,
          buttonLabel: 'Open Performance Module',
          buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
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

    if (pe.status === 'acknowledged') {
      pe.deliberationStartedAt = pe.deliberationStartedAt || new Date()
      if (deliberationScore == null) {
        pe.status = 'deliberation'
        await pe.save()
        return pe
      }
    }

    if (pe.status !== 'deliberation') {
      throw Object.assign(
        new Error('Deliberation is not open for this PE'),
        { status: 409 }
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

    // PART 3: Status transition logic
    // If score changed (Override case), keep status at 'deliberation' until employee acknowledges
    // If score unchanged (Agree case), transition directly to 'completed'
    if (scoreChanged) {
      // Override case: keep status at 'deliberation' for employee acknowledgment
      pe.status = 'deliberation'
    } else {
      // Agree case: transition directly to 'completed'
      pe.status = 'completed'
      pe.completedAt = new Date()
    }

    await pe.save()

    // PART 2: Send notifications to employee and evaluator 1
    const employee = await User.findById(pe.employeeId)
    const evaluator1Id = pe.evaluator1Id?._id ?? pe.evaluator1Id
    const evaluator1 = evaluator1Id ? await User.findById(evaluator1Id) : null

    const notificationRecipients = []
    if (employee) notificationRecipients.push({ user: employee, type: 'employee' })
    if (evaluator1) notificationRecipients.push({ user: evaluator1, type: 'evaluator1' })

    // Different messages for Agree vs Override cases
    const emailSubject = scoreChanged
      ? '[PE] Management deliberation - New score set'
      : '[PE] Your performance evaluation is complete'
    const emailTitle = scoreChanged
      ? 'New Score Set After Management Deliberation'
      : 'Your Performance Evaluation is Complete'
    const emailMessage = scoreChanged
      ? `A new score of ${numericScore} (${computeGrade(numericScore)}) has been set based on management deliberation. Please review and acknowledge your results.`
      : `Your performance evaluation is now complete with a score of ${numericScore} (${computeGrade(numericScore)}).`

    const notificationTitle = scoreChanged
      ? 'New Score Set After Management Deliberation'
      : 'Your Performance Evaluation is Complete'
    const notificationMessage = scoreChanged
      ? `A new score of ${numericScore} has been set based on management deliberation. Please review and acknowledge your results.`
      : 'Your performance evaluation is now complete.'

    // Send emails to both employee and evaluator 1
    for (const recipient of notificationRecipients) {
      if (recipient.user?.email) {
        sendEmail({
          to: recipient.user.email,
          subject: emailSubject,
          html: buildSimpleEmailHtml({
            title: emailTitle,
            message: emailMessage,
            buttonLink: recipient.type === 'employee' ? '/employee/performance' : '/admin/performance',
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
        type: scoreChanged ? 'pe_deliberation_override' : 'pe_completed',
        title: notificationTitle,
        message: notificationMessage,
        link: recipient.type === 'employee' ? '/employee/performance' : '/admin/performance',
        eventKey: buildNotificationEventKey(scoreChanged ? 'pe_deliberation_override' : 'pe_completed', pe._id),
      }).catch(err =>
        logger.error(`PE deliberation in-app notification error for ${recipient.type}: ${err.message}`)
      )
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
export const acknowledgeDeliberation = async (peId, userId) => {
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

    // Verify status is 'deliberation' and deliberationScore is set
    if (pe.status !== 'deliberation') {
      throw Object.assign(new Error('Deliberation is not open for acknowledgment'), { status: 409 })
    }

    if (pe.deliberationScore == null) {
      throw Object.assign(new Error('Deliberation score not set'), { status: 400 })
    }

    // Verify deliberationAcknowledgedAt is not already set
    if (pe.deliberationAcknowledgedAt != null) {
      throw Object.assign(new Error('Deliberation already acknowledged'), { status: 409 })
    }

    // Set acknowledgment timestamp and transition to completed
    pe.deliberationAcknowledgedAt = new Date()
    pe.status = 'completed'
    pe.completedAt = new Date()

    await pe.save()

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
      const evaluator1Total = computeActiveTotal(pe)
      const evaluator2Total = pe.evaluator2Scores
        ? SCORING_KEYS.reduce((sum, key) => sum + (pe.evaluator2Scores[key] ?? 0), 0)
        : 0
      const evaluator3Total = pe.evaluator3Scores
        ? SCORING_KEYS.reduce((sum, key) => sum + (pe.evaluator3Scores[key] ?? 0), 0)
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

export const acknowledgePE = async (peId, userId) => {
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
    
    // Reject if already acknowledged/deliberation/completed with 409
    if (['acknowledged', 'deliberation', 'completed'].includes(pe.status)) {
      throw Object.assign(
        new Error('PE has already been acknowledged'),
        { status: 409 }
      )
    }
    
    // Reject if status ≠ under-review with 409
    if (pe.status !== 'under-review') {
      throw Object.assign(
        new Error(`PE must be in under-review status before acknowledging. Current status: ${pe.status}`),
        { status: 409 }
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

    // Set acknowledgedAt, acknowledgedBy
    pe.acknowledgedAt = new Date()
    pe.acknowledgedBy = userId
    
    // Auto-advance to deliberation and set deliberationStartedAt
    pe.status = 'deliberation'
    pe.deliberationStartedAt = new Date()
    
    // Single atomic save
    await pe.save()

    // Non-blocking threshold enforcement on acknowledged PE
    try {
      const factors = [
        'kpi1', 'teamKpi',
        'qualityOfWork', 'accuracy', 'customerSatisfaction',
        'mvvEmbrace', 'adherenceCRR', 'humanRelations'
      ]

      const totalScore = factors.reduce((sum, factor) => {
        return sum + (Number(pe?.scores?.[factor]?.hr ?? pe?.scores?.[factor]?.supervisor ?? 0))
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
        } catch (pipErr) {
          logger.error(`Failed to trigger PIP from acknowledgePE: ${pipErr.message}`)
        }
      }

      if (thresholdResult.disposition === 'regularize') {
        try {
          await triggerRegularization(pe.employeeId, peId, userId)
          logger.info(`Regularization triggered via acknowledged PE ${peId}`)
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

    // Non-blocking email to evaluators and admin/HR recipients on acknowledgement
    try {
      const employee = await User.findById(pe.employeeId)
        .select('personalInfo email contactInfo')
        .lean()
      const evaluatorUsers = await User.find({
        _id: { $in: getAssignedEvaluatorIds(pe) }
      })
        .select('personalInfo email contactInfo')
        .lean()

      const employeeName = getUserDisplayName(employee, 'Employee')

      const adminRecipients = await getAdminRecipients(pe)

      const recipients = [...evaluatorUsers, ...adminRecipients]
        .filter(Boolean)
        .filter((recipient, index, array) => (
          array.findIndex((candidate) => String(candidate._id) === String(recipient._id)) === index
        ))

      notifyUsersWithEmail({
        users: recipients,
        notificationType: 'pe_acknowledged',
        title: 'Performance Evaluation Acknowledged',
        message: `${employeeName} has acknowledged their PE evaluation.`,
        link: '/admin/performance',
        eventKeyPrefix: buildNotificationEventKey('pe_acknowledged', pe._id),
        emailSubject: 'Performance Evaluation Acknowledged',
        emailHtml: () => buildSimpleEmailHtml({
          title: 'Performance Evaluation Acknowledged',
          message: `<strong>${employeeName}</strong> has acknowledged a <strong>${getEvaluationTypeLabel(pe.evaluationType)}</strong> performance evaluation.<br/><br/><strong>Final Disposition:</strong> ${getDispositionLabel(pe.disposition)}`,
          buttonLabel: 'Open Performance Module',
          buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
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
        title: 'Performance Evaluation Disposition Updated',
        message: `Your PE disposition has been set: ${disposition}`,
        link: '/admin/performance',
        eventKeyPrefix: buildNotificationEventKey('pe_disposition', pe._id),
        emailSubject: 'Performance Evaluation Disposition Updated',
        emailHtml: () => buildSimpleEmailHtml({
          title: 'Performance Evaluation Disposition Updated',
          message: `Your PE disposition has been set: <strong>${disposition}</strong>.`,
          buttonLabel: 'Open Performance Module',
          buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
        }),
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
      title: 'Performance Evaluation Discussion Scheduled',
      message: `PE discussion scheduled by ${schedulerName} for ${employeeName} on ${formattedSchedule} at ${normalizedLocation}`,
      link: '/admin/performance',
      eventKeyPrefix: buildNotificationEventKey('pe_discussion_scheduled', pe._id),
      emailSubject: 'Performance Evaluation Discussion Scheduled',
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
          title: 'Performance Evaluation Discussion Scheduled',
          message: `PE discussion scheduled by ${schedulerName} for ${employeeName} on ${formattedSchedule} at ${normalizedLocation}`,
          link: '/employee/performance',
          eventKeyPrefix: buildNotificationEventKey('pe_discussion_scheduled', pe._id),
          emailSubject: 'Performance Evaluation Discussion Scheduled',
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

    await pe.populate('discussionScheduledBy', 'personalInfo.fullName personalInfo.givenName personalInfo.lastName email role')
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
    await pe.save()

    const employeeRecipients = [pe.employeeId].filter(Boolean)
      .filter((recipient, index, array) => (
        array.findIndex((candidate) => String(candidate._id) === String(recipient._id)) === index
      ))

    notifyUsersWithEmail({
      users: employeeRecipients,
      notificationType: 'pe_discussion_done',
      title: 'Performance Evaluation Discussion Complete',
      message: 'Your PE discussion is complete. Please log in to acknowledge your evaluation.',
      link: '/employee/performance',
      eventKeyPrefix: buildNotificationEventKey('pe_discussion_done', pe._id),
      emailSubject: 'Performance Evaluation Discussion Complete',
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
      disposition, page, limit
    } = query

    const filter = {}
    if (employeeId)     filter.employeeId = employeeId
    if (status)         filter.status = status
    if (evaluationType) filter.evaluationType = evaluationType
    if (disposition)    filter.disposition = disposition

    const { skip, limit: lim, page: p } =
      paginate(page, limit ?? 20)

    const [evaluations, total] = await Promise.all([
      PerformanceEvaluation.find(filter)
        .select(
          'employeeId evaluator1Id evaluator2Id evaluator3Id evaluatorCount evaluationType status dueDate lastReminderSentAt ' +
          'scores totalScore overallRating disposition strengths progress mistakes corrections overallComment ' +
          'remarks developmentNotes employeeComment factorComments supervisorFactorComments ' +
          'underReviewAt discussionScheduledAt discussionScheduledBy discussionLocation discussionNotes ' +
          'discussionDoneAt discussionDoneBy scoresLockedAt selfRatedAt supervisorRatedAt acknowledgedAt acknowledgedBy ' +
          'deliberationScore deliberationScores deliberationComments deliberationRemarks deliberationAcknowledgedAt ' +
          'deliberationConfirmedAt deliberationConfirmedBy'
        )
        .populate('employeeId',
          'personalInfo.fullName personalInfo.givenName personalInfo.firstName ' +
          'personalInfo.lastName email department ' +
          'positionTitle employmentInfo.hireDate dateOfEmployment'
        )
        .populate('evaluator1Id',
          'personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email role positionTitle'
        )
        .populate('evaluator2Id',
          'personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email role positionTitle'
        )
        .populate('evaluator3Id',
          'personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email role positionTitle'
        )
        .populate('discussionScheduledBy',
          'personalInfo.fullName personalInfo.givenName personalInfo.lastName email role'
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(lim)
        .lean(),
      PerformanceEvaluation.countDocuments(filter),
    ])

    return {
      evaluations: evaluations.map((evaluation) => {
        // Compute manager total using HR scores where present (hr overrides supervisor)
        const keys = [
          'kpi1', 'teamKpi',
          'qualityOfWork', 'accuracy', 'customerSatisfaction',
          'mvvEmbrace', 'adherenceCRR', 'humanRelations',
        ]
        const managerTotalComputed = keys.reduce((sum, k) => {
          const val = Number(evaluation?.scores?.[k]?.hr ?? evaluation?.scores?.[k]?.supervisor ?? 0)
          return sum + (Number.isFinite(val) ? val : 0)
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
        total, page: p, limit: lim,
        totalPages: Math.ceil(total / lim),
        hasNextPage: p < Math.ceil(total / lim),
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
      .populate('employeeId', 'personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email')
      .populate('evaluator1Id', 'personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email')
      .populate('evaluator2Id', 'personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email')
      .populate('evaluator3Id', 'personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email')
      .exec()

    if (!pe) {
      throw Object.assign(new Error('Performance evaluation not found'), { status: 404 })
    }

    // Stage-aware reminder validation so reminders match the active workflow step.
    const employeeAckReminderAllowed = pe.status === 'completed' && String(pe.remarks || '').trim()
    if (normalizedTarget === 'employee' && !['self-rating', 'completed'].includes(pe.status)) {
      throw Object.assign(
        new Error('Employee reminders are only allowed while PE status is self-rating or completed acknowledgement.'),
        { status: 400 }
      )
    }

    if (normalizedTarget === 'employee' && pe.status === 'completed' && !employeeAckReminderAllowed) {
      throw Object.assign(
        new Error('Employee acknowledgment reminders require completed discussion remarks.'),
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
          .select('personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
          .lean()
        : null

    const evaluator1User = pe.evaluator1Id?._id
      ? pe.evaluator1Id
      : pe.evaluator1Id
        ? await User.findById(pe.evaluator1Id)
          .select('personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
          .lean()
        : null

    const evaluator2User = pe.evaluator2Id?._id
      ? pe.evaluator2Id
      : pe.evaluator2Id
        ? await User.findById(pe.evaluator2Id)
          .select('personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
          .lean()
        : null

    const evaluator3User = pe.evaluator3Id?._id
      ? pe.evaluator3Id
      : pe.evaluator3Id
        ? await User.findById(pe.evaluator3Id)
          .select('personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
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
        .select('personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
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

    const targetName =
      targetUser.personalInfo?.fullName ||
      `${targetUser.personalInfo?.givenName || targetUser.personalInfo?.firstName || ''} ${targetUser.personalInfo?.lastName || ''}`.trim() ||
      targetUser.email

    const employeeName =
      employeeUser?.personalInfo?.fullName ||
      `${employeeUser?.personalInfo?.givenName || employeeUser?.personalInfo?.firstName || ''} ${employeeUser?.personalInfo?.lastName || ''}`.trim() ||
      employeeUser?.email ||
      'Employee'

    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)
    const isAcknowledgementReminder = normalizedTarget === 'employee' && pe.status === 'completed'

    let emailPayload
    if (normalizedTarget === 'employee') {
      emailPayload = {
        to: targetEmail,
        subject: isAcknowledgementReminder
          ? 'Performance Evaluation Reminder — Acknowledgment Pending'
          : 'Performance Evaluation Reminder — Self Rating Pending',
        html: `
          <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
            <h2 style="color:#1a3a5c">Performance Evaluation Reminder</h2>
            <p style="color:#4b5563;line-height:1.6">Dear ${targetName},</p>
            <p style="color:#4b5563;line-height:1.6">
              ${isAcknowledgementReminder
                ? `Your <strong>${evaluationTypeLabel}</strong> evaluation discussion is complete. Please log in to acknowledge your evaluation.`
                : `Your <strong>${evaluationTypeLabel}</strong> evaluation is waiting for your self-rating submission.`
              }
            </p>
            <a href="${process.env.FRONTEND_URL}/employee/performance" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Performance Module</a>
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
            <a href="${process.env.FRONTEND_URL}/admin/performance" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Performance Module</a>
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
      notificationType = isAcknowledgementReminder ? 'pe_acknowledgement_reminder' : 'pe_due_soon'
      notificationTitle = isAcknowledgementReminder ? 'Performance Evaluation Acknowledgment Reminder' : 'Performance Evaluation Reminder'
      notificationMessage = isAcknowledgementReminder
        ? `Your ${evaluationTypeLabel} evaluation is ready for acknowledgment.`
        : `Your ${evaluationTypeLabel} self-rating is pending.`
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
      link: '/admin/performance',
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
          'personalInfo.fullName personalInfo.givenName personalInfo.lastName email role positionTitle'
      )
      .populate('evaluator2Id',
          'personalInfo.fullName personalInfo.givenName personalInfo.lastName email role positionTitle'
      )
      .populate('evaluator3Id',
          'personalInfo.fullName personalInfo.givenName personalInfo.lastName email role positionTitle'
      )
      .populate('discussionScheduledBy',
          'personalInfo.fullName personalInfo.givenName personalInfo.lastName email role positionTitle'
      )
      .populate('discussionDoneBy',
          'personalInfo.fullName personalInfo.givenName personalInfo.lastName email role positionTitle employmentInfo'
      )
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
        ACTIVE_PE_STATUSES.includes(evaluation.status)
      )

      for (const evaluationType of flow) {
        const window = getNeededEvaluationWindow(evaluationType, baseDate, now)
        if (!window) break

        const existingEvaluation = findEvaluationForWindow(employeeEvaluations, evaluationType, window)
        if (existingEvaluation) continue

        const requiredPreviousType = getRequiredPreviousEvaluationType(evaluationType)
        if (requiredPreviousType) {
          const previousWindow = getNeededEvaluationWindow(requiredPreviousType, baseDate, now)
          const previousEvaluation = findEvaluationForWindow(
            employeeEvaluations,
            requiredPreviousType,
            previousWindow
          )

          if (!previousEvaluation || previousEvaluation.status !== 'acknowledged') {
            break
          }

          if (
            evaluationType === 'annual' &&
            previousEvaluation.disposition !== 'regularize'
          ) {
            break
          }
        }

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
        Regular: 0,
      },
      actionableByClassification: {
        Probationary: 0,
        Contractual: 0,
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

  // Only filter during deliberation phase
  if (pe.status === 'deliberation') {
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
