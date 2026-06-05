import PerformanceEvaluation from './performanceEvaluation.model.js'
import User from '../auth/user.model.js'
import { logger } from '../../utils/logger.js'
import { paginate } from '../../utils/paginate.js'
import { sendEmail } from '../../utils/email.js'
import { createNotification, createNotificationSafe } from '../notifications/notification.service.js'
import { triggerPIP, triggerRegularization } from '../onboarding/onboarding.service.js'
import mongoose from 'mongoose'

const buildNotificationEventKey = (type, recordId, suffix = '') => {
  const base = `${type}_${recordId}`
  return suffix ? `${base}_${suffix}` : base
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

// Recalculate totalScore and overallRating from raw scores using HR override
const recalculatePEScores = (pe) => {
  if (!pe?.scores) return pe
  const factors = [
    'kpi1', 'teamKpi',
    'qualityOfWork', 'accuracy', 'customerSatisfaction',
    'mvvEmbrace', 'adherenceCRR', 'humanRelations'
  ]
  const total = factors.reduce((sum, factor) => {
    return sum + (Number(pe.scores[factor]?.hr ?? pe.scores[factor]?.supervisor ?? 0))
  }, 0)
  pe.totalScore = total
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

const ACTIVE_PE_STATUSES = ['self-rating', 'supervisor-rating', 'under-review', 'completed', 'acknowledged']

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
      employeeId, evaluatorId, evaluationType,
      periodFrom, periodTo, adminId,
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

      if (previousEvaluation.status !== 'acknowledged') {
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
      status: { $in: ['self-rating', 'supervisor-rating', 'under-review', 'completed'] },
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
      const baseDate = new Date(
        rawDate && typeof rawDate === 'object' && rawDate['$date']
          ? rawDate['$date']
          : rawDate
      );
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
      evaluatorId,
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

    // Notify assigned evaluator (if set) — fire-and-forget
    if (evaluatorId) {
      User.findById(evaluatorId)
        .select('personalInfo email contactInfo role')
        .lean()
        .then((evaluator) => {
          if (!evaluator) return

          const evaluatorEmail = getUserEmail(evaluator)
          const evaluatorName = getUserDisplayName(evaluator, 'Supervisor')

          if (evaluatorEmail) {
            sendEmail({
              to: evaluatorEmail,
              subject: 'Performance Evaluation Assignment — Action Required',
              html: buildSimpleEmailHtml({
                title: 'Performance Evaluation Assigned',
                message: `Hi ${evaluatorName},<br/><br/>You have been assigned as the evaluator for <strong>${empName}</strong>'s <strong>${evaluationTypeLabel}</strong> performance evaluation. Please log in to complete the supervisor rating once the employee has submitted their self-rating.`,
                buttonLabel: 'Open Performance Module',
                buttonLink: `${process.env.FRONTEND_URL}/employee/performance`,
              }),
            }).catch((err) =>
              logger.error(`PE assigned evaluator email error: ${err.message}`)
            )
          }

          createNotification(
            evaluatorId,
            'pe_assigned',
            'Performance Evaluation Assigned',
            `You have been assigned to evaluate ${empName}'s ${evaluationTypeLabel} performance evaluation.`,
            '/employee/performance',
            `pe_assigned_${pe._id}_${evaluatorId}`
          ).catch((err) =>
            logger.error(`PE assigned evaluator notif error: ${err.message}`)
          )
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
  try {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe)
      throw Object.assign(
        new Error('PE not found'), { status: 404 }
      )
    if (pe.employeeId.toString() !== userId)
      throw Object.assign(
        new Error('Forbidden'), { status: 403 }
      )
    if (pe.status !== 'self-rating')
      throw Object.assign(
        new Error('Self-rating is not open for this PE'),
        { status: 400 }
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

    // Non-blocking email to assigned evaluator
    try {
      if (pe.evaluatorId) {
        const [employee, evaluator] = await Promise.all([
          User.findById(pe.employeeId)
            .select('personalInfo email')
            .lean(),
          User.findById(pe.evaluatorId)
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

    // Notify supervisor/evaluator that employee submitted self-rating
    if (pe.evaluatorId) {
      createNotification(
        pe.evaluatorId,
        'pe_self_rated',
        'Employee Self-Rating Submitted',
        `Employee has submitted self-rating for ${pe.evaluationType} evaluation. Please complete the supervisor rating.`,
        '/employee/performance',
        buildNotificationEventKey('pe_self_rated', pe._id, `evaluator_${pe.evaluatorId}`)
      ).catch(err =>
        logger.error(`PE self-rated notif error: ${err.message}`)
      )
    }

    // Notify creator HR + super-admins (in-app only, no email)
    getAdminRecipients(pe)
      .then(admins =>
        Promise.allSettled(
          admins
            .filter(a => !pe.evaluatorId || String(a._id) !== String(pe.evaluatorId))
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
  } catch (error) {
    logger.error(`submitSelfRating error: ${error.message}`)
    throw error
  }
}

// HR-only factors that can only be rated by HR/super-admin (not by supervisor/evaluator)
const HR_ONLY_FACTORS = ['adherenceCRR']

export const submitSupervisorRating = async (
  peId, supervisorScores, sections, supervisorFactorComments, userId, userRole
) => {
  try {
    const pe = await PerformanceEvaluation.findById(peId)
    if (!pe)
      throw Object.assign(
        new Error('PE not found'), { status: 404 }
      )
    const isHRAdmin = ['admin', 'super-admin', 'hr'].includes(userRole)
    const isAssignedEvaluator = String(pe.evaluatorId) === String(userId)
    const canRateHROnly = isHRAdmin && !isAssignedEvaluator
    if (!isHRAdmin && !isAssignedEvaluator) {
      throw Object.assign(new Error('Forbidden'), { status: 403 })
    }
    if (!['supervisor-rating', 'under-review'].includes(pe.status))
      throw Object.assign(
        new Error('Supervisor rating not open for this PE'),
        { status: 400 }
      )
    if (pe.scoresLockedAt) {
      throw Object.assign(
        new Error('Scores are locked for this evaluation'),
        { status: 400 }
      )
    }

    // For assigned evaluators, exclude HR-only factors; HR/admin can still rate them when not acting as the assigned evaluator
    const allowedFactors = isAssignedEvaluator
      ? ['kpi1', 'teamKpi', 'qualityOfWork', 'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations']
      : ['adherenceCRR']

    // Validate comments only for allowed factors
    const missingSupervisorComment = allowedFactors.find(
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
        new Error('Adherence to Employee Handbook / CR&R can only be rated by HR'),
        { status: 403 }
      )
    }

    // If the caller is an HR/admin acting NOT as the assigned evaluator, save their
    // inputs separately under an HR namespace so they do not overwrite the assigned
    // supervisor's scores. For assigned evaluators, write to the supervisor fields
    // and proceed with the normal under-review flow.
    if (canRateHROnly) {
      // Save HR inputs under `pe.scores[f].hr` and keep PE status/totals unchanged
      Object.keys(supervisorScores || {}).forEach(f => {
        if (supervisorScores[f] === '' || supervisorScores[f] == null) return
        if (!pe.scores[f]) pe.scores[f] = {}
        pe.scores[f].hr = supervisorScores[f]
      })

      // Save HR comments separately so they don't replace supervisor comments
      pe.hrFactorComments = pe.hrFactorComments || {}
      Object.keys(supervisorFactorComments || {}).forEach(f => {
        pe.hrFactorComments[f] = supervisorFactorComments[f]
      })

      pe.hrReviewedAt = new Date()
      pe.hrReviewedBy = userId

      // Persist HR-only inputs but do not change totals, overall rating or status
      await pe.save()
      logger.info(`HR-only review saved for PE ${peId} by ${userId}`)

      return pe
    }

    // Only set scores for allowed factors (assigned evaluator path)
    allowedFactors.forEach(f => {
      if (supervisorScores[f] !== undefined && supervisorScores[f] !== null && supervisorScores[f] !== '') {
        pe.scores[f].supervisor = supervisorScores[f]
      }
    })

    // Calculate total using active factors with HR override for HR-only CR&R.
    const scoringFactors = ['kpi1', 'teamKpi', 'qualityOfWork', 'accuracy', 'customerSatisfaction', 'mvvEmbrace', 'humanRelations', 'adherenceCRR']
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

    pe.underReviewAt = new Date()
    pe.status = 'under-review'
    await pe.save()

    const employee = await User.findById(pe.employeeId)
      .select('personalInfo email contactInfo role')
      .lean()

    const employeeName = getUserDisplayName(employee, 'Employee')
    const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)

    try {
      const admins = await getAdminRecipients(pe)

      notifyUsersWithEmail({
        users: admins,
        notificationType: 'pe_under_review',
        title: 'Supervisor Rating Submitted',
        message: `Supervisor rating submitted for ${employeeName} — ready for review`,
        link: '/admin/performance',
        eventKeyPrefix: buildNotificationEventKey('pe_under_review', pe._id),
        emailSubject: 'Performance Evaluation Ready for Review',
        emailHtml: () => buildSimpleEmailHtml({
          title: 'Supervisor Rating Submitted',
          message: `${employeeName}'s ${evaluationTypeLabel} performance evaluation is ready for review.`,
          buttonLabel: 'Open Performance Module',
          buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
        }),
      }).catch((emailErr) => {
        logger.error(
          `PE under-review notification error for ${peId}: ${emailErr.message}`
        )
      })
      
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
    } catch (emailErr) {
      logger.error(
        `PE under-review recipient lookup error for ${peId}: ${emailErr.message}`
      )
    }

    logger.info(
      `Supervisor rating submitted for PE ${peId}. Score: ${total} Rating: ${pe.overallRating} -> under-review`
    )
    return pe
  } catch (error) {
    logger.error(
      `submitSupervisorRating error: ${error.message}`
    )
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
    if (pe.employeeId.toString() !== userId)
      throw Object.assign(
        new Error('Forbidden'), { status: 403 }
      )
    if (pe.status !== 'completed')
      throw Object.assign(
        new Error('PE must be completed before acknowledging'),
        { status: 400 }
      )
    if (!String(pe.remarks ?? '').trim())
      throw Object.assign(
        new Error('HR remarks are required before employee acknowledgment'),
        { status: 400 }
      )

    pe.status         = 'acknowledged'
    pe.acknowledgedAt = new Date()
    pe.acknowledgedBy = userId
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

    // Non-blocking email to evaluator and admin/HR recipients on acknowledgement
    try {
      const employee = await User.findById(pe.employeeId)
        .select('personalInfo email contactInfo')
        .lean()
      const evaluator = await User.findById(pe.evaluatorId)
        .select('personalInfo email contactInfo')
        .lean()

      const employeeName = getUserDisplayName(employee, 'Employee')

      const adminRecipients = await getAdminRecipients(pe)

      const recipients = [evaluator, ...adminRecipients]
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
      const evaluator = await User.findById(pe.evaluatorId)
        .select('personalInfo email contactInfo')
        .lean()

      const recipients = [employee, evaluator].filter(Boolean).filter((recipient, index, array) => (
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
    const pe = await PerformanceEvaluation.findById(peId)
      .populate('employeeId', 'personalInfo email contactInfo')
      .populate('evaluatorId', 'personalInfo email contactInfo')
      .lean(false)

    if (!pe) {
      throw Object.assign(new Error('Performance evaluation not found'), { status: 404 })
    }

    if (pe.status !== 'under-review') {
      throw Object.assign(new Error('Discussion can only be scheduled while under review'), { status: 400 })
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

    const discussionDate = new Date(scheduledAt)
    if (Number.isNaN(discussionDate.getTime())) {
      throw Object.assign(new Error('Invalid discussion date'), { status: 400 })
    }

    const normalizedLocation = typeof location === 'string' ? location.trim() : ''
    if (!normalizedLocation) {
      throw Object.assign(new Error('Discussion location is required'), { status: 400 })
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
    const evaluatorName = getUserDisplayName(pe.evaluatorId, 'Supervisor')
    const schedulerName = getUserDisplayName(scheduler, 'HR')
    const formattedDate = discussionDate.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
    const formattedTime = discussionDate.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    })

    const adminRecipients = await getAdminRecipients(pe)

    // Fetch employee and evaluator user objects for targeted notifications
    const employeeUser = await User.findById(pe.employeeId).select('_id email personalInfo contactInfo role').lean()
    const evaluatorUser = await User.findById(pe.evaluatorId).select('_id email personalInfo contactInfo role').lean()

    // Notify admins (admin-facing link)
    notifyUsersWithEmail({
      users: adminRecipients,
      notificationType: 'pe_discussion_scheduled',
      title: 'Performance Evaluation Discussion Scheduled',
      message: `PE discussion scheduled by ${schedulerName} for ${employeeName} on ${formattedDate} at ${normalizedLocation}`,
      link: '/admin/performance',
      eventKeyPrefix: buildNotificationEventKey('pe_discussion_scheduled', pe._id),
      emailSubject: 'Performance Evaluation Discussion Scheduled',
      emailHtml: () => buildSimpleEmailHtml({
        title: 'Performance Evaluation Discussion Scheduled',
        message: `PE discussion scheduled by <strong>${schedulerName}</strong> for <strong>${employeeName}</strong> on <strong>${formattedDate}</strong> at <strong>${formattedTime}</strong>.<br/><br/><strong>Location:</strong> ${normalizedLocation}<br/><strong>Supervisor:</strong> ${evaluatorName}`,
        buttonLabel: 'Open Performance Module',
        buttonLink: `${process.env.FRONTEND_URL}/admin/performance`,
      }),
    }).catch((notifyErr) => {
      logger.error(`PE discussion scheduled notification error for ${peId}: ${notifyErr.message}`)
    })

    // Notify employee and evaluator with employee-facing link
    try {
      const personalRecipients = [employeeUser, evaluatorUser].filter(Boolean)
      // Only include recipients who are active employees or evaluators with roles present
      const personalRecipientsFiltered = personalRecipients.filter((u) => u && u._id)
      if (personalRecipientsFiltered.length > 0) {
        notifyUsersWithEmail({
          users: personalRecipientsFiltered,
          notificationType: 'pe_discussion_scheduled',
          title: 'Performance Evaluation Discussion Scheduled',
          message: `PE discussion scheduled by ${schedulerName} for ${employeeName} on ${formattedDate} at ${normalizedLocation}`,
          link: '/employee/performance',
          eventKeyPrefix: buildNotificationEventKey('pe_discussion_scheduled', pe._id),
          emailSubject: 'Performance Evaluation Discussion Scheduled',
          emailHtml: () => buildSimpleEmailHtml({
            title: 'Performance Evaluation Discussion Scheduled',
            message: `PE discussion scheduled by <strong>${schedulerName}</strong> for <strong>${employeeName}</strong> on <strong>${formattedDate}</strong> at <strong>${formattedTime}</strong>.<br/><br/><strong>Location:</strong> ${normalizedLocation}<br/><strong>Supervisor:</strong> ${evaluatorName}`,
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
      .populate('evaluatorId', 'personalInfo email contactInfo')
      .lean(false)

    if (!pe) {
      throw Object.assign(new Error('Performance evaluation not found'), { status: 404 })
    }

    if (!pe.discussionScheduledAt) {
      throw Object.assign(new Error('Discussion must be scheduled before it can be marked done'), { status: 400 })
    }

    const now = new Date()
    pe.discussionDoneAt = now
    pe.discussionDoneBy = doneBy
    pe.scoresLockedAt = now
    pe.status = 'completed'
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
          'employeeId evaluatorId evaluationType status dueDate lastReminderSentAt ' +
          'scores totalScore overallRating disposition strengths progress mistakes corrections overallComment ' +
          'remarks developmentNotes employeeComment factorComments supervisorFactorComments ' +
          'underReviewAt discussionScheduledAt discussionScheduledBy discussionLocation discussionNotes ' +
          'discussionDoneAt discussionDoneBy scoresLockedAt selfRatedAt supervisorRatedAt acknowledgedAt acknowledgedBy'
        )
        .populate('employeeId',
          'personalInfo.fullName personalInfo.givenName personalInfo.firstName ' +
          'personalInfo.lastName email department ' +
          'positionTitle employmentInfo.hireDate dateOfEmployment'
        )
        .populate('evaluatorId',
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

    if (!['employee', 'supervisor'].includes(normalizedTarget)) {
      throw Object.assign(new Error('target must be employee or supervisor'), { status: 400 })
    }

    const pe = await PerformanceEvaluation.findById(evaluationId)
      .populate('employeeId', 'personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email')
      .populate('evaluatorId', 'personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email')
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

    const now = new Date()
    const twentyFourHoursAgo = new Date(now.getTime() - (24 * 60 * 60 * 1000))
    const targetReminderField = normalizedTarget === 'employee'
      ? 'lastReminderSentAtEmployee'
      : 'lastReminderSentAtSupervisor'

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

    const evaluatorUser = pe.evaluatorId?._id
      ? pe.evaluatorId
      : pe.evaluatorId
        ? await User.findById(pe.evaluatorId)
          .select('personalInfo.fullName personalInfo.givenName personalInfo.firstName personalInfo.lastName email contactInfo.companyEmail contactInfo.personalEmail')
          .lean()
        : null

    const targetUser = normalizedTarget === 'employee' ? employeeUser : evaluatorUser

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

    const emailPayload = normalizedTarget === 'employee'
      ? {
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
      : {
        to: targetEmail,
        subject: 'Performance Evaluation Reminder — Supervisor Rating Pending',
        html: `
          <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
            <h2 style="color:#1a3a5c">Performance Evaluation Reminder</h2>
            <p style="color:#4b5563;line-height:1.6">Dear ${targetName},</p>
            <p style="color:#4b5563;line-height:1.6">The <strong>${evaluationTypeLabel}</strong> evaluation for <strong>${employeeName}</strong> is waiting for your supervisor rating.</p>
            <a href="${process.env.FRONTEND_URL}/admin/performance" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Performance Module</a>
            <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
          </div>
        `,
      }

    await sendEmail(emailPayload)

    await createNotificationSafe({
      userId: targetUser._id,
      type: isAcknowledgementReminder ? 'pe_acknowledgement_reminder' : (normalizedTarget === 'employee' ? 'pe_due_soon' : 'supervisor_rating_reminder'),
      title: normalizedTarget === 'employee'
        ? isAcknowledgementReminder
          ? 'Performance Evaluation Acknowledgment Reminder'
          : 'Performance Evaluation Reminder'
        : 'Supervisor Rating Reminder',
      message: normalizedTarget === 'employee'
        ? isAcknowledgementReminder
          ? `Your ${evaluationTypeLabel} evaluation is ready for acknowledgment.`
          : `Your ${evaluationTypeLabel} self-rating is pending.`
        : `${evaluationTypeLabel} supervisor rating for ${employeeName} is pending.`,
      link: normalizedTarget === 'employee' ? '/employee/performance' : '/admin/performance',
      eventKey: buildNotificationEventKey(
        isAcknowledgementReminder ? 'pe_acknowledgement_reminder' : 'pe_due_soon',
        pe._id,
        `${normalizedTarget}_${String(targetUser._id)}_${pe.status}`
      ),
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
      .populate('evaluatorId',
        'personalInfo.fullName email'
      )
      .sort({ createdAt: -1 })
      .lean()

      return evaluations.map(pe => recalculatePEScores(pe))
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
      .populate('evaluatorId',
          'personalInfo.fullName personalInfo.givenName personalInfo.lastName email role positionTitle'
      )
      .populate('discussionScheduledBy',
          'personalInfo.fullName personalInfo.givenName personalInfo.lastName email role positionTitle'
      )
      .lean()

    if (!pe)
      throw Object.assign(
        new Error('PE not found'), { status: 404 }
      )

    const isAdmin = ['admin','super-admin','hr']
      .includes(userRole)
    const isOwner =
      pe.employeeId._id.toString() === userId
    const isAssignedEvaluator =
      pe.evaluatorId && pe.evaluatorId._id?.toString() === userId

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
      evaluatorId: userId,
      status: { $in: ACTIVE_PE_STATUSES },
    }

    const rows = await PerformanceEvaluation.find(query)
      .populate('employeeId', 'personalInfo employmentInfo positionTitle email')
      .populate('evaluatorId', 'personalInfo employmentInfo positionTitle email')
      .sort({ createdAt: -1 })
      .lean()

    return rows || []
  } catch (error) {
    logger.error(`getAssignedEvaluations error: ${error.message}`)
    throw error
  }
}
