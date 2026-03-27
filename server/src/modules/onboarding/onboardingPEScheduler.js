import cron from 'node-cron';
import User from '../auth/user.model.js';
import { createPerformanceEvaluation } from '../performance/performance.service.js';
import { createNotification } from '../notifications/notification.service.js';
import { logger } from '../../utils/logger.js';

const PE_THRESHOLDS = [
  { monthsAfterHire: 1, peType: '1st-month' },
  { monthsAfterHire: 3, peType: '3rd-month' },
  { monthsAfterHire: 5, peType: '5th-month' },
];

/**
 * Trigger onboarding PEs for probationary employees at scheduled intervals.
* Checks each probationary employee's dateOfEmployment.
* If today >= dateOfEmployment + N months, and no PE of that type exists, create it.
 */
const scheduledOnboardingPEs = async () => {
  try {
    logger.info('Starting onboarding PE scheduler...');
    const now = new Date();

    // Find all probationary employees
    const employees = await User.find({ employmentStatus: 'probationary' })
      .select('_id dateOfEmployment classification personalInfo')
      .lean();

    let counted = 0;
    for (const emp of employees) {
      if (!emp.dateOfEmployment) continue;

      for (const threshold of PE_THRESHOLDS) {
        const dueDate = new Date(emp.dateOfEmployment);
        dueDate.setMonth(dueDate.getMonth() + threshold.monthsAfterHire);

        if (now >= dueDate) {
          try {
            // FIX 2: Compute periodFrom and periodTo so createPerformanceEvaluation
            // receives the required fields. Previously these were omitted, causing
            // silent validation failures inside the catch block.
            const periodFrom = new Date(emp.dateOfEmployment);
            periodFrom.setMonth(periodFrom.getMonth() + threshold.monthsAfterHire - 1);

            const periodTo = new Date(emp.dateOfEmployment);
            periodTo.setMonth(periodTo.getMonth() + threshold.monthsAfterHire);

            await createPerformanceEvaluation({
              employeeId: emp._id,
              evaluationType: threshold.peType,
              classification: emp.classification,
              periodFrom,
              periodTo,
            });
            counted++;
            logger.info(`PE created for ${emp._id} (${threshold.peType})`);

            // Notify HR/Admin non-blocking
            try {
              const admins = await User.find({
                role: { $in: ['admin', 'super-admin', 'hr'] },
                isActive: true,
              })
                .select('_id')
                .lean();

              await Promise.allSettled(
                admins.map(admin =>
                  createNotification(
                    admin._id,
                    'pe_triggered',
                    `Performance Evaluation Triggered: ${threshold.peType}`,
                    `${emp.personalInfo?.fullName || 'Employee'} has an upcoming ${threshold.peType} performance evaluation`,
                    '/admin/performance'
                  )
                )
              );
            } catch (notifErr) {
              logger.error(`PE notification failed: ${notifErr.message}`);
            }
          } catch (peErr) {
            if (peErr.statusCode === 409) {
              // PE already exists for this type — duplicate prevention active
              logger.debug(`PE already exists for ${emp._id} type ${threshold.peType}`);
            } else {
              logger.error(`Create PE error for ${emp._id}: ${peErr.message}`);
            }
          }
        }
      }
    }

    logger.info(`Onboarding PE scheduler complete: ${counted} PEs triggered`);
  } catch (err) {
    logger.error(`Onboarding PE scheduler error: ${err.message}`);
  }
};

/**
 * Start the onboarding PE scheduler cron job.
 * Runs daily at 8 AM.
 */
export const startOnboardingPEScheduler = () => {
  cron.schedule('0 8 * * *', () => {
    scheduledOnboardingPEs().catch((err) => {
      logger.error('Onboarding PE cron error:', err);
    });
  });

  logger.info('Onboarding PE scheduler cron job scheduled — runs daily at 8AM');
};

export { scheduledOnboardingPEs };
