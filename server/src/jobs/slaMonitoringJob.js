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
 * - Evaluator 2: 42 hours
 * - Evaluator 3: 42 hours
 *
 * Runs every hour.
 */

import cron from 'node-cron'
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js'
import User from '../modules/auth/user.model.js'
import { createNotificationSafe } from '../modules/notifications/notification.service.js'
import { sendEmail } from '../utils/email.js'
import {
  updateAllSLAStatuses,
  shouldSendSLAWarning,
  shouldNotifySLABreach,
  markSLAWarningSent,
  markSLABreachNotified,
  getRemainingHours,
  getOverdueHours,
  getSLAHoursForStage
} from '../utils/sla.js'
import { logger } from '../utils/logger.js'

/**
 * Send SLA warning notification (in-app + email)
 */
const sendSLAWarning = async (pe, stage, userId, evaluationTypeLabel) => {
  try {
    const user = await User.findById(userId).select('personalInfo email').lean()
    if (!user) {
      logger.warn(`User not found for SLA warning: ${userId}`)
      return
    }

    const userName = user.personalInfo?.fullName || user.email || 'User'
    const slaHours = getSLAHoursForStage(stage)
    const remainingHours = getRemainingHours(
      stage === 'self-rating' ? pe.slaDueSelfRating :
      stage === 'supervisor-rating' ? pe.slaDueSupervisorRating :
      stage === 'evaluator2' ? pe.slaDueEvaluator2 :
      pe.slaDueEvaluator3
    )

    const notificationType = `pe_sla_warning_${stage.replace('-', '_')}`
    const title = `SLA Warning: ${stage.replace('-', ' ')} due soon`
    const message = `Your ${stage.replace('-', ' ')} for ${evaluationTypeLabel} evaluation is due in ${Math.round(remainingHours)} hours. Please complete it before the deadline.`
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
    await sendEmail({
      to: user.email,
      subject: `SLA Warning: ${stage.replace('-', ' ')} due in ${Math.round(remainingHours)} hours`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
          <h2 style="color:#f59e0b">SLA Warning: Deadline Approaching</h2>
          <p style="color:#4b5563;line-height:1.6">Hi ${userName},</p>
          <p style="color:#4b5563;line-height:1.6">Your <strong>${stage.replace('-', ' ')}</strong> for the <strong>${evaluationTypeLabel}</strong> performance evaluation is due in <strong>${Math.round(remainingHours)} hours</strong>.</p>
          <p style="color:#4b5563;line-height:1.6">Please complete your evaluation before the deadline to avoid SLA breach.</p>
          <a href="${process.env.FRONTEND_URL}/employee/performance" style="display:inline-block;background:#f59e0b;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Performance Module</a>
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
    const user = await User.findById(userId).select('personalInfo email').lean()
    if (!user) {
      logger.warn(`User not found for SLA breach: ${userId}`)
      return
    }

    const userName = user.personalInfo?.fullName || user.email || 'User'
    const overdueHours = getOverdueHours(
      stage === 'self-rating' ? pe.slaDueSelfRating :
      stage === 'supervisor-rating' ? pe.slaDueSupervisorRating :
      stage === 'evaluator2' ? pe.slaDueEvaluator2 :
      pe.slaDueEvaluator3
    )

    const notificationType = `pe_sla_breach_${stage.replace('-', '_')}`
    const title = `SLA Breached: ${stage.replace('-', ' ')} overdue`
    const message = `Your ${stage.replace('-', ' ')} for ${evaluationTypeLabel} evaluation is overdue by ${Math.round(overdueHours)} hours. Please complete it immediately.`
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
    await sendEmail({
      to: user.email,
      subject: `URGENT: SLA Breached - ${stage.replace('-', ' ')} overdue by ${Math.round(overdueHours)} hours`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
          <h2 style="color:#dc2626">SLA Breached: Deadline Exceeded</h2>
          <p style="color:#4b5563;line-height:1.6">Hi ${userName},</p>
          <p style="color:#4b5563;line-height:1.6">Your <strong>${stage.replace('-', ' ')}</strong> for the <strong>${evaluationTypeLabel}</strong> performance evaluation is <strong>overdue by ${Math.round(overdueHours)} hours</strong>.</p>
          <p style="color:#4b5563;line-height:1.6">Please complete your evaluation immediately to minimize impact on the evaluation timeline.</p>
          <a href="${process.env.FRONTEND_URL}/employee/performance" style="display:inline-block;background:#dc2626;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Performance Module</a>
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

    // Find all PEs that are in active rating phases
    const activeStatuses = ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review']
    const pes = await PerformanceEvaluation.find({ status: { $in: activeStatuses } })
      .select('_id employeeId evaluator1Id evaluator2Id evaluator3Id status evaluationType ' +
              'slaStartSelfRating slaDueSelfRating slaStatusSelfRating slaReminderSentSelfRating slaBreachNotifiedSelfRating ' +
              'slaStartSupervisorRating slaDueSupervisorRating slaStatusSupervisorRating slaReminderSentSupervisorRating slaBreachNotifiedSupervisorRating ' +
              'slaStartEvaluator2 slaDueEvaluator2 slaStatusEvaluator2 slaReminderSentEvaluator2 slaBreachNotifiedEvaluator2 ' +
              'slaStartEvaluator3 slaDueEvaluator3 slaStatusEvaluator3 slaReminderSentEvaluator3 slaBreachNotifiedEvaluator3')
      .lean()

    logger.info(`Found ${pes.length} active PEs for SLA monitoring`)

    let warningsSent = 0
    let breachesSent = 0
    let errors = 0

    for (const pe of pes) {
      try {
        // Update all SLA statuses
        updateAllSLAStatuses(pe)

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
