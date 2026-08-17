import cron from 'node-cron';
import User from '../auth/user.model.js';
import { DUE_SOON_WINDOW_DAYS } from '../../../../shared/dashboardWindows.mjs';
import PerformanceEvaluation from '../performance/performanceEvaluation.model.js';
import { createPerformanceEvaluation } from '../performance/performance.service.js';
import { createNotification } from '../notifications/notification.service.js';
import { logger } from '../../utils/logger.js';

const PE_THRESHOLDS = [
  { monthsAfterHire: 1, peType: '1st-month' },
  { monthsAfterHire: 3, peType: '3rd-month' },
  { monthsAfterHire: 5, peType: '5th-month' },
];

const getRequiredPreviousEvaluationType = (peType) => {
  if (peType === '3rd-month') return '1st-month';
  if (peType === '5th-month') return '3rd-month';
  return null;
};

const SURVEY_REMINDER_STEPS = [
  { key: 'survey-week-1', dueInDays: 7 },
  { key: 'survey-30-day', dueInDays: 30 },
  { key: 'survey-90-day', dueInDays: 90 },
  { key: 'survey-120-day', dueInDays: 120 },
];

const DAY_MS = 24 * 60 * 60 * 1000;

const toValidDate = (value) => {
  if (!value) return null;

  let normalizedValue = value;
  if (normalizedValue && typeof normalizedValue === 'object' && !(normalizedValue instanceof Date)) {
    if (Object.prototype.hasOwnProperty.call(normalizedValue, '$date')) {
      normalizedValue = normalizedValue.$date;
    } else {
      return null;
    }
  }

  const date = new Date(normalizedValue);
  return Number.isNaN(date.getTime()) ? null : date;
};

const resolveEmploymentStartDate = (employee) => {
  const canonical = employee?.employmentInfo?.hireDate ?? employee?.createdAt;
  const parsed = toValidDate(canonical);
  if (parsed) return parsed;
  return null;
};

const getPEsDueInDays = async (days, statuses = ['self-rating', 'supervisor-rating']) => {
  const now = new Date();
  const targetStart = new Date(now.getTime() + days * DAY_MS);
  targetStart.setHours(0, 0, 0, 0);
  const targetEnd = new Date(now.getTime() + days * DAY_MS);
  targetEnd.setHours(23, 59, 59, 999);

  return PerformanceEvaluation.find({
    status: { $in: statuses },
    periodTo: { $gte: targetStart, $lte: targetEnd },
  })
    .populate('employeeId', 'personalInfo email')
    .lean();
};

const checkPEDueSoon = async () => {
  try {
    logger.info('Running PE due-soon check...');

    const dueSoonPEs = await getPEsDueInDays(DUE_SOON_WINDOW_DAYS);

    for (const pe of dueSoonPEs) {
      const employee = pe.employeeId;
      if (!employee || !employee._id) continue;

      const eventKey = `pe_due_soon_${pe._id}`;

      try {
        await createNotification(
          employee._id,
          'pe_due_soon',
          'Performance Evaluation Due in 3 Days',
          `Your ${pe.evaluationType || 'performance evaluation'} is due on ${new Date(pe.periodTo).toLocaleDateString('en-PH')}. Please complete your tasks before the deadline.`,
          '/employee/performance',
          eventKey
        );
      } catch (err) {
        if (err.code === 11000) {
          logger.info(`PE due-soon notification already exists for PE ${pe._id}`);
        } else {
          logger.error(`PE due-soon notification failed for PE ${pe._id}: ${err.message}`);
        }
      }
    }

    logger.info(`PE due-soon check completed: ${dueSoonPEs.length} records processed`);
  } catch (err) {
    logger.error('PE due-soon check error:', err);
  }
};

const checkOnboardingSurveyReminders = async () => {
  try {
    logger.info('Running onboarding survey reminder check...');

    const employees = await User.find({ role: 'employee', isActive: true })
      .select('onboardingChecklist employmentInfo.hireDate createdAt')
      .lean();

    const now = new Date();

    for (const employee of employees) {
      const startDate = resolveEmploymentStartDate(employee);
      if (!startDate || Number.isNaN(startDate.getTime())) continue;

      const checklist = Array.isArray(employee.onboardingChecklist) ? employee.onboardingChecklist : [];

      for (const survey of SURVEY_REMINDER_STEPS) {
        const step = checklist.find((item) => item.key === survey.key);
        if (!step || step.status === 'completed') continue;

        const dueDate = new Date(startDate.getTime() + survey.dueInDays * DAY_MS);
        const dueInDays = Math.ceil((dueDate.getTime() - now.getTime()) / DAY_MS);

        if (dueInDays === DUE_SOON_WINDOW_DAYS) {
          const eventKey = `survey_due_soon_${employee._id}_${survey.key}`;

          try {
            await createNotification(
              employee._id,
              'survey_due_soon',
              `Survey Due in ${DUE_SOON_WINDOW_DAYS} Days`,
              `Your ${survey.key.replace(/-/g, ' ')} is due in ${DUE_SOON_WINDOW_DAYS} days. Please complete it to stay on track.`,
              '/employee/onboarding',
              eventKey
            );
          } catch (err) {
            if (err.code === 11000) {
              logger.info(`Survey due-soon notification duplicate skipped: ${eventKey}`);
            } else {
              logger.error(`Survey due-soon notification failed for user ${employee._id}, step ${survey.key}: ${err.message}`);
            }
          }
        }
      }
    }

    logger.info('Onboarding survey reminder check complete.');
  } catch (err) {
    logger.error('Onboarding survey reminder error:', err);
  }
};

const scheduledOnboardingPEs = async () => {
  try {
    logger.info('Starting onboarding PE scheduler...');
    const now = new Date();

    const employees = await User.find({ employmentStatus: 'probationary' })
      .select('_id employmentInfo.hireDate createdAt classification personalInfo')
      .lean();

    let counted = 0;
    for (const emp of employees) {
      const startDate = resolveEmploymentStartDate(emp);
      if (!startDate) continue;

      const existingEvaluations = await PerformanceEvaluation.find({
        employeeId: emp._id,
      })
        .select('evaluationType status disposition createdAt')
        .sort({ createdAt: -1 })
        .lean();

      const latestByType = new Map();
      for (const evaluation of existingEvaluations) {
        if (!latestByType.has(evaluation.evaluationType)) {
          latestByType.set(evaluation.evaluationType, evaluation);
        }
      }

      for (const threshold of PE_THRESHOLDS) {
        const dueDate = new Date(startDate);
        dueDate.setMonth(dueDate.getMonth() + threshold.monthsAfterHire);

        if (now >= dueDate) {
          const requiredPreviousType =
            getRequiredPreviousEvaluationType(threshold.peType);

          if (requiredPreviousType) {
            const previousEvaluation = latestByType.get(requiredPreviousType);
            if (!previousEvaluation || previousEvaluation.status !== 'acknowledged') {
              logger.info(
                `Skipping ${threshold.peType} PE for ${emp._id}: ${requiredPreviousType} is not acknowledged yet`
              );
              continue;
            }
          }

          const hasBlockingEvaluation = existingEvaluations.some((evaluation) =>
            ['self-rating', 'supervisor-rating', 'under-review', 'completed'].includes(evaluation.status)
          );

          if (hasBlockingEvaluation) {
            logger.info(
              `Skipping ${threshold.peType} PE for ${emp._id}: active PE is still in progress`
            );
            continue;
          }

          try {
            const periodFrom = new Date(startDate);
            periodFrom.setMonth(periodFrom.getMonth() + threshold.monthsAfterHire - 1);

            const periodTo = new Date(startDate);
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

            try {
              const admins = await User.find({
                role: { $in: ['admin', 'super-admin', 'hr'] },
                isActive: true,
              })
                .select('_id')
                .lean();

              await Promise.allSettled(
                admins.map((admin) =>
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
            if (peErr.status === 409 || peErr.statusCode === 409) {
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

export const startOnboardingPEScheduler = () => {
  cron.schedule('0 7 * * *', async () => {
    await Promise.allSettled([scheduledOnboardingPEs(), checkPEDueSoon(), checkOnboardingSurveyReminders()])
      .catch((err) => {
        logger.error('Onboarding PE cron error:', err);
      });
  });

  logger.info('Onboarding PE scheduler cron job scheduled — runs daily at 7AM');
};

export { scheduledOnboardingPEs, checkPEDueSoon, checkOnboardingSurveyReminders };
