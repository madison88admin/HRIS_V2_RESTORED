/**
 * Performance Evaluation Reminder Cron Job
 *
 * Automatically sends reminders to:
 * - Evaluator 1 for supervisor-rating phase
 * - Evaluator 2 for evaluator2-review phase
 * - Evaluator 3 for evaluator3-review phase
 *
 * Respects HR-configured reminder interval (default 48 hours, range 1–168 hours).
 * Runs daily at 9 AM and checks each PE for reminder eligibility.
 *
 * Requirement: 10.7, 10.8, 10.9
 */

import cron from 'node-cron'
import PerformanceEvaluation from '../modules/performance/performanceEvaluation.model.js'
import Settings from '../modules/settings/settings.model.js'
import { sendReminder } from '../modules/performance/performance.service.js'
import { logger } from '../utils/logger.js'

// Map PE status to reminder target and last-reminder field
const REMINDER_PHASES = {
  'supervisor-rating': {
    target: 'supervisor',
    lastReminderField: 'lastReminderSentAtSupervisor',
  },
  'evaluator2-review': {
    target: 'evaluator2',
    lastReminderField: 'lastReminderSentAtEvaluator2',
  },
  'evaluator3-review': {
    target: 'evaluator3',
    lastReminderField: 'lastReminderSentAtEvaluator3',
  },
}

/**
 * Check if a reminder should be sent based on interval and last-reminder timestamp.
 * Returns true if no reminder sent yet or interval has elapsed.
 */
const shouldSendReminder = (lastReminderTime, intervalHours) => {
  if (!lastReminderTime) return true

  const now = new Date()
  const lastReminder = new Date(lastReminderTime)
  const elapsedHours = (now - lastReminder) / (1000 * 60 * 60)

  return elapsedHours >= intervalHours
}

/**
 * Send reminders for PEs in eligible phases.
 */
const processReminders = async () => {
  try {
    // Fetch HR-configured reminder interval (default 48 hours, range 1–168)
    const settings = await Settings.findOne().lean()
    const configuredInterval = settings?.performanceReminderIntervalHours || 48
    const intervalHours = Math.max(1, Math.min(168, Number(configuredInterval) || 48))

    logger.info(`Performance reminder job starting — interval: ${intervalHours} hours`)

    const phases = Object.keys(REMINDER_PHASES)
    let totalSent = 0
    let totalErrors = 0

    for (const phase of phases) {
      const phaseConfig = REMINDER_PHASES[phase]

      try {
        // Find PEs in this phase
        const pes = await PerformanceEvaluation.find({ status: phase })
          .select(`_id ${phaseConfig.lastReminderField}`)
          .lean()

        logger.info(`Found ${pes.length} PEs in ${phase} phase`)

        for (const pe of pes) {
          try {
            const lastReminder = pe[phaseConfig.lastReminderField]
            if (shouldSendReminder(lastReminder, intervalHours)) {
              await sendReminder(pe._id, phaseConfig.target)
              totalSent += 1
              logger.info(`Reminder sent for PE ${pe._id} (${phaseConfig.target})`)
            }
          } catch (err) {
            totalErrors += 1
            logger.error(`Failed to send reminder for PE ${pe._id}: ${err.message}`)
          }
        }
      } catch (err) {
        logger.error(`Error processing ${phase} phase: ${err.message}`)
      }
    }

    logger.info(
      `Performance reminder job completed — sent: ${totalSent}, errors: ${totalErrors}`
    )
  } catch (error) {
    logger.error(`Performance reminder job error: ${error.message}`)
  }
}

/**
 * Start the performance reminder cron job.
 * Runs daily at 9 AM.
 */
export const startPerformanceReminderJob = () => {
  try {
    cron.schedule('0 9 * * *', () => {
      logger.info('Performance reminder job triggered')
      processReminders().catch((err) => {
        logger.error(`Performance reminder job error: ${err.message}`)
      })
    })

    logger.info('Performance reminder cron job scheduled — runs daily at 9AM')
  } catch (error) {
    logger.error(`Failed to schedule performance reminder cron job: ${error.message}`)
  }
}
