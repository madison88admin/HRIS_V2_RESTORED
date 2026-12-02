/**
 * SLA Monitoring Cron Job
 *
 * Monitors Service Level Agreement (SLA) compliance for performance evaluations.
 * Checks hourly for:
 * - SLA warnings at 75% of timeframe
 * - SLA breaches when timeframe exceeded
 *
 * SLA Timeframes:
 * - Self-rating: 24 hours
 * - Supervisor rating: 72 hours
 * - Evaluator 2: 48 hours
 * - Evaluator 3: 48 hours
 * - Employee acknowledgment: 24 hours
 * - Requested discussion response: 24 hours
 *
 * Runs every hour.
 */

import cron from 'node-cron'
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js'
import User from '../modules/auth/user.model.js'
import { createNotificationSafe } from '../modules/notifications/notification.service.js'
import { sendEmail } from '../utils/email.js'
import { formatDate } from '../utils/formatDate.js'
import {
  updateAllSLAStatuses,
  shouldSendSLAWarning,
  shouldNotifySLABreach,
  markSLAWarningSent,
  markSLABreachNotified,
  getRemainingHours,
  getOverdueHours,
  getSLAHoursForStage,
  startAcknowledgmentSLA,
  startDiscussionSLA
} from '../utils/sla.js'
import { logger } from '../utils/logger.js'

const getDisplayName = (user, fallback = 'User') => {
  const firstName = user?.personalInfo?.firstName?.trim?.() || ''
  const lastName = user?.personalInfo?.lastName?.trim?.() || ''
  const composed = `${firstName} ${lastName}`.trim()
  if (composed) return composed
  return user?.personalInfo?.fullName?.trim?.() || user?.email || fallback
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
  return `${formatDate(pe.periodFrom)} — ${formatDate(pe.periodTo)}`
}

const getStageLabel = (stage) => ({
  'self-rating': 'self-rating',
  'supervisor-rating': 'supervisor rating',
  evaluator2: 'Evaluator 2 review',
  evaluator3: 'Evaluator 3 review',
  acknowledgment: 'employee acknowledgment',
  discussion: 'discussion response',
}[stage] || stage.replace('-', ' '))

const getStageActionText = (stage, breached = false) => {
  if (stage === 'acknowledgment') {
    return breached
      ? 'Please review and acknowledge the evaluation immediately.'
      : 'Please review and acknowledge the evaluation before the deadline.'
  }
  if (stage === 'discussion') {
    return breached
      ? 'Please complete the requested discussion and mark it as done immediately.'
      : 'Please complete the requested discussion and mark it as done before the deadline.'
  }
  return breached
    ? 'Please complete your evaluation immediately.'
    : 'Please complete your evaluation before the deadline to avoid SLA breach.'
}

const getStageDueDate = (pe, stage) => {
  switch (stage) {
    case 'self-rating': return pe.slaDueSelfRating
    case 'supervisor-rating': return pe.slaDueSupervisorRating
    case 'evaluator2': return pe.slaDueEvaluator2
    case 'evaluator3': return pe.slaDueEvaluator3
    case 'acknowledgment': return pe.slaDueAcknowledgment
    case 'discussion': return pe.slaDueDiscussion
    default: return null
  }
}

const isRegularClassification = (classification) => (
  classification === 'Regular' || classification === 'Rank & File'
)

const haveAllEvaluatorRatings = (pe) => {
  const evaluatorCount = Number(pe?.evaluatorCount) || [
    pe?.evaluator1Id,
    pe?.evaluator2Id,
    pe?.evaluator3Id,
  ].filter(Boolean).length || 1

  if (evaluatorCount === 1) return pe?.supervisorRatedAt != null
  if (evaluatorCount === 2) {
    return pe?.supervisorRatedAt != null && pe?.evaluator2RatedAt != null
  }
  return pe?.supervisorRatedAt != null &&
    pe?.evaluator2RatedAt != null &&
    pe?.evaluator3RatedAt != null
}

const employeeAcknowledgmentReady = (pe) => (
  !isRegularClassification(pe?.classification) &&
  haveAllEvaluatorRatings(pe) &&
  pe?.scores?.adherenceCRR?.hr != null
)

/**
 * Send SLA warning notification (in-app + email)
 */
const sendSLAWarning = async (pe, stage, userId, evaluationTypeLabel) => {
  try {
    const user = await User.findById(userId).select('personalInfo email contactInfo').lean()
    if (!user) {
      logger.warn(`User not found for SLA warning: ${userId}`)
      return
    }

    const userName = getDisplayName(user, 'User')
    const userEmail = user.email || user.contactInfo?.companyEmail || user.contactInfo?.personalEmail
    const employee = await User.findById(pe.employeeId?._id || pe.employeeId)
      .select('personalInfo email')
      .lean()
    const employeeName = getDisplayName(employee, 'Employee')
    const periodLabel = getEvaluationPeriodLabel(pe)
    const slaHours = getSLAHoursForStage(stage)
    const stageLabel = getStageLabel(stage)
    const remainingHours = getRemainingHours(getStageDueDate(pe, stage))

    const notificationType = `pe_sla_warning_${stage.replace('-', '_')}`
    const title = `SLA Warning: ${stageLabel} due soon`
    const message = `The ${stageLabel} for ${employeeName}'s ${evaluationTypeLabel} evaluation (${periodLabel}) is due in ${Math.round(remainingHours)} hours. ${getStageActionText(stage)}`
    const link = '/employee/performance'

    // In-app notification
    await createNotificationSafe({
      userId,
      type: notificationType,
      title,
      message,
      link,
      eventKey: `${notificationType}_${pe._id}`
    })

    // Email notification
    if (userEmail) await sendEmail({
      to: userEmail,
      subject: `SLA warning: ${employeeName} — ${evaluationTypeLabel} ${stageLabel} due soon`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
          <h2 style="color:#f59e0b">SLA Warning: Deadline Approaching</h2>
          <p style="color:#4b5563;line-height:1.6">Hi ${userName},</p>
          <p style="color:#4b5563;line-height:1.6">The <strong>${stageLabel}</strong> for <strong>${employeeName}</strong>'s <strong>${evaluationTypeLabel}</strong> performance evaluation (<strong>${periodLabel}</strong>) is due in <strong>${Math.round(remainingHours)} hours</strong>.</p>
          <p style="color:#4b5563;line-height:1.6">${getStageActionText(stage)}</p>
          <a href="${getAbsoluteAppUrl('/employee/performance')}" style="display:inline-block;background:#f59e0b;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Performance Module</a>
          <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
        </div>
      `
    }).catch(err => logger.error(`SLA warning email error: ${err.message}`))

    logger.info(`SLA warning sent for PE ${pe._id} (${stage}) to user ${userId}`)
  } catch (err) {
    logger.error(`Failed to send SLA warning for PE ${pe._id} (${stage}): ${err.message}`)
  }
}

/**
 * Send SLA breach notification (in-app + email)
 */
const sendSLABreach = async (pe, stage, userId, evaluationTypeLabel) => {
  try {
    const user = await User.findById(userId).select('personalInfo email contactInfo').lean()
    if (!user) {
      logger.warn(`User not found for SLA breach: ${userId}`)
      return
    }

    const userName = getDisplayName(user, 'User')
    const userEmail = user.email || user.contactInfo?.companyEmail || user.contactInfo?.personalEmail
    const employee = await User.findById(pe.employeeId?._id || pe.employeeId)
      .select('personalInfo email')
      .lean()
    const employeeName = getDisplayName(employee, 'Employee')
    const periodLabel = getEvaluationPeriodLabel(pe)
    const stageLabel = getStageLabel(stage)
    const overdueHours = getOverdueHours(getStageDueDate(pe, stage))

    const notificationType = `pe_sla_breach_${stage.replace('-', '_')}`
    const title = `SLA Breached: ${stageLabel} overdue`
    const message = `The ${stageLabel} for ${employeeName}'s ${evaluationTypeLabel} evaluation (${periodLabel}) is overdue by ${Math.round(overdueHours)} hours. ${getStageActionText(stage, true)}`
    const link = '/employee/performance'

    // In-app notification
    await createNotificationSafe({
      userId,
      type: notificationType,
      title,
      message,
      link,
      eventKey: `${notificationType}_${pe._id}`
    })

    // Email notification
    if (userEmail) await sendEmail({
      to: userEmail,
      subject: `URGENT: ${employeeName} — ${evaluationTypeLabel} ${stageLabel} SLA breached`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
          <h2 style="color:#dc2626">SLA Breached: Deadline Exceeded</h2>
          <p style="color:#4b5563;line-height:1.6">Hi ${userName},</p>
          <p style="color:#4b5563;line-height:1.6">The <strong>${stageLabel}</strong> for <strong>${employeeName}</strong>'s <strong>${evaluationTypeLabel}</strong> performance evaluation (<strong>${periodLabel}</strong>) is <strong>overdue by ${Math.round(overdueHours)} hours</strong>.</p>
          <p style="color:#4b5563;line-height:1.6">${getStageActionText(stage, true)}</p>
          <a href="${getAbsoluteAppUrl('/employee/performance')}" style="display:inline-block;background:#dc2626;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Performance Module</a>
          <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
        </div>
      `
    }).catch(err => logger.error(`SLA breach email error: ${err.message}`))

    logger.info(`SLA breach notification sent for PE ${pe._id} (${stage}) to user ${userId}`)
  } catch (err) {
    logger.error(`Failed to send SLA breach for PE ${pe._id} (${stage}): ${err.message}`)
  }
}

/**
 * Get evaluation type label
 */
const getEvaluationTypeLabel = (evaluationType) => {
  const labels = {
    '1st-month': '1st Month',
    '2nd-month': '2nd Month',
    '3rd-month': '3rd Month',
    '4th-month': '4th Month',
    '5th-month': '5th Month',
    'annual': 'Annual',
    '1st-half': '1st Half',
    '2nd-half': '2nd Half',
  }
  return labels[evaluationType] || evaluationType
}

/**
 * Process SLA monitoring for all active PEs
 */
const processSLAMonitoring = async () => {
  try {
    logger.info('SLA monitoring job starting')

    // Find all PEs in active rating phases plus employee-facing
    // acknowledgment/discussion states. Deliberation and HR/Admin work are
    // intentionally excluded from this SLA job.
    const activeStatuses = [
      'self-rating',
      'supervisor-rating',
      'evaluator2-review',
      'evaluator3-review',
      'under-review',
      'acknowledged',
    ]
    const pes = await PerformanceEvaluation.find({ status: { $in: activeStatuses } })
      .select('_id employeeId evaluator1Id evaluator2Id evaluator3Id status evaluationType periodFrom periodTo ' +
              'classification evaluatorCount supervisorRatedAt evaluator2RatedAt evaluator3RatedAt ' +
              'underReviewAt updatedAt acknowledgedAt discussionRequestedAt discussionDoneAt ' +
              'scores.adherenceCRR ' +
              'slaStartSelfRating slaDueSelfRating slaStatusSelfRating slaReminderSentSelfRating slaBreachNotifiedSelfRating ' +
              'slaStartSupervisorRating slaDueSupervisorRating slaStatusSupervisorRating slaReminderSentSupervisorRating slaBreachNotifiedSupervisorRating ' +
              'slaStartEvaluator2 slaDueEvaluator2 slaStatusEvaluator2 slaReminderSentEvaluator2 slaBreachNotifiedEvaluator2 ' +
              'slaStartEvaluator3 slaDueEvaluator3 slaStatusEvaluator3 slaReminderSentEvaluator3 slaBreachNotifiedEvaluator3 ' +
              'slaStartAcknowledgment slaDueAcknowledgment slaStatusAcknowledgment slaReminderSentAcknowledgment slaBreachNotifiedAcknowledgment ' +
              'slaStartDiscussion slaDueDiscussion slaStatusDiscussion slaReminderSentDiscussion slaBreachNotifiedDiscussion')
      .lean()

    logger.info(`Found ${pes.length} active PEs for SLA monitoring`)

    let warningsSent = 0
    let breachesSent = 0
    let errors = 0

    for (const pe of pes) {
      try {
        const initialization = {}

        // Backfill the employee acknowledgment timer for legacy PEs that are
        // already eligible but predate these SLA fields. This does not notify
        // HR/Admin or change the PE status.
        if (employeeAcknowledgmentReady(pe) && !pe.slaStartAcknowledgment && !pe.acknowledgedAt) {
          const readyAt = pe.underReviewAt || pe.updatedAt || new Date()
          startAcknowledgmentSLA(pe, readyAt)
          initialization.slaStartAcknowledgment = pe.slaStartAcknowledgment
          initialization.slaDueAcknowledgment = pe.slaDueAcknowledgment
          initialization.slaStatusAcknowledgment = pe.slaStatusAcknowledgment
          initialization.slaReminderSentAcknowledgment = pe.slaReminderSentAcknowledgment
          initialization.slaBreachNotifiedAcknowledgment = pe.slaBreachNotifiedAcknowledgment
        }

        // Start/backfill the Evaluator 1 response timer when the employee has
        // requested a discussion. A pending discussion pauses acknowledgment.
        if (pe.discussionRequestedAt && !pe.discussionDoneAt && !pe.slaStartDiscussion) {
          startDiscussionSLA(pe, pe.discussionRequestedAt)
          initialization.slaStartDiscussion = pe.slaStartDiscussion
          initialization.slaDueDiscussion = pe.slaDueDiscussion
          initialization.slaStatusDiscussion = pe.slaStatusDiscussion
          initialization.slaReminderSentDiscussion = pe.slaReminderSentDiscussion
          initialization.slaBreachNotifiedDiscussion = pe.slaBreachNotifiedDiscussion
        }

        // Update all SLA statuses
        updateAllSLAStatuses(pe)

        if (pe.discussionRequestedAt && !pe.discussionDoneAt) {
          initialization.slaStatusAcknowledgment = 'paused'
        }

        if (Object.keys(initialization).length > 0) {
          initialization.slaStatusAcknowledgment = pe.slaStatusAcknowledgment
          initialization.slaStatusDiscussion = pe.slaStatusDiscussion
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, initialization)
        }

        const evaluationTypeLabel = getEvaluationTypeLabel(pe.evaluationType)

        // Check self-rating SLA
        if (pe.status === 'self-rating' && shouldSendSLAWarning(pe, 'self-rating')) {
          await sendSLAWarning(pe, 'self-rating', pe.employeeId, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaReminderSentSelfRating: true,
            slaStatusSelfRating: 'warning'
          })
          warningsSent++
        } else if (pe.status === 'self-rating' && shouldNotifySLABreach(pe, 'self-rating')) {
          await sendSLABreach(pe, 'self-rating', pe.employeeId, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaBreachNotifiedSelfRating: true,
            slaStatusSelfRating: 'breached'
          })
          breachesSent++
        }

        // Check supervisor-rating SLA
        if (pe.status === 'supervisor-rating' && shouldSendSLAWarning(pe, 'supervisor-rating')) {
          await sendSLAWarning(pe, 'supervisor-rating', pe.evaluator1Id, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaReminderSentSupervisorRating: true,
            slaStatusSupervisorRating: 'warning'
          })
          warningsSent++
        } else if (pe.status === 'supervisor-rating' && shouldNotifySLABreach(pe, 'supervisor-rating')) {
          await sendSLABreach(pe, 'supervisor-rating', pe.evaluator1Id, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaBreachNotifiedSupervisorRating: true,
            slaStatusSupervisorRating: 'breached'
          })
          breachesSent++
        }

        // Check evaluator2 SLA
        if (pe.status === 'evaluator2-review' && shouldSendSLAWarning(pe, 'evaluator2')) {
          await sendSLAWarning(pe, 'evaluator2', pe.evaluator2Id, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaReminderSentEvaluator2: true,
            slaStatusEvaluator2: 'warning'
          })
          warningsSent++
        } else if (pe.status === 'evaluator2-review' && shouldNotifySLABreach(pe, 'evaluator2')) {
          await sendSLABreach(pe, 'evaluator2', pe.evaluator2Id, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaBreachNotifiedEvaluator2: true,
            slaStatusEvaluator2: 'breached'
          })
          breachesSent++
        }

        // Check evaluator3 SLA
        if (pe.status === 'evaluator3-review' && shouldSendSLAWarning(pe, 'evaluator3')) {
          await sendSLAWarning(pe, 'evaluator3', pe.evaluator3Id, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaReminderSentEvaluator3: true,
            slaStatusEvaluator3: 'warning'
          })
          warningsSent++
        } else if (pe.status === 'evaluator3-review' && shouldNotifySLABreach(pe, 'evaluator3')) {
          await sendSLABreach(pe, 'evaluator3', pe.evaluator3Id, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaBreachNotifiedEvaluator3: true,
            slaStatusEvaluator3: 'breached'
          })
          breachesSent++
        }

        // Employee acknowledgment SLA. This is intentionally limited to
        // non-Regular employees who are actually eligible to acknowledge.
        if (employeeAcknowledgmentReady(pe) &&
            (pe.status === 'under-review' || pe.status === 'acknowledged') &&
            shouldSendSLAWarning(pe, 'acknowledgment')) {
          await sendSLAWarning(pe, 'acknowledgment', pe.employeeId, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaReminderSentAcknowledgment: true,
            slaStatusAcknowledgment: 'warning'
          })
          warningsSent++
        } else if (employeeAcknowledgmentReady(pe) &&
                   (pe.status === 'under-review' || pe.status === 'acknowledged') &&
                   shouldNotifySLABreach(pe, 'acknowledgment')) {
          await sendSLABreach(pe, 'acknowledgment', pe.employeeId, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaBreachNotifiedAcknowledgment: true,
            slaStatusAcknowledgment: 'breached'
          })
          breachesSent++
        }

        // Discussion-response SLA. The only recipient is Evaluator 1.
        if (pe.discussionRequestedAt && !pe.discussionDoneAt && pe.evaluator1Id &&
            shouldSendSLAWarning(pe, 'discussion')) {
          await sendSLAWarning(pe, 'discussion', pe.evaluator1Id, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaReminderSentDiscussion: true,
            slaStatusDiscussion: 'warning'
          })
          warningsSent++
        } else if (pe.discussionRequestedAt && !pe.discussionDoneAt && pe.evaluator1Id &&
                   shouldNotifySLABreach(pe, 'discussion')) {
          await sendSLABreach(pe, 'discussion', pe.evaluator1Id, evaluationTypeLabel)
          await PerformanceEvaluation.findByIdAndUpdate(pe._id, {
            slaBreachNotifiedDiscussion: true,
            slaStatusDiscussion: 'breached'
          })
          breachesSent++
        }
      } catch (err) {
        errors++
        logger.error(`Failed to process SLA monitoring for PE ${pe._id}: ${err.message}`)
      }
    }

    logger.info(
      `SLA monitoring job completed — warnings: ${warningsSent}, breaches: ${breachesSent}, errors: ${errors}`
    )
  } catch (error) {
    logger.error(`SLA monitoring job error: ${error.message}`)
  }
}

/**
 * Start the SLA monitoring cron job.
 * Runs every hour.
 */
export const startSLAMonitoringJob = () => {
  try {
    cron.schedule('0 * * * *', () => {
      logger.info('SLA monitoring job triggered')
      processSLAMonitoring().catch((err) => {
        logger.error(`SLA monitoring job error: ${err.message}`)
      })
    })

    logger.info('SLA monitoring cron job scheduled — runs every hour')
  } catch (error) {
    logger.error(`Failed to schedule SLA monitoring cron job: ${error.message}`)
  }
}
