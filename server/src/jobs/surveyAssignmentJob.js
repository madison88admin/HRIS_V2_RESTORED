import cron from 'node-cron';
import User from '../modules/auth/user.model.js';
import {
  autoAssignHiredEmployeeSurveys,
} from '../modules/onboardingSurveys/onboardingSurveys.service.js';
import { clearCache } from '../utils/cache.js';
import { logger } from '../utils/logger.js';

/**
 * Survey Assignment Cron Job
 *
 * Runs daily at 6:30 AM and creates the five onboarding survey assignments
 * (pre-joining, week-1, 30-day, 90-day, 120-day) for employees hired since
 * the previous run, so the admin dashboard's "Surveys Overdue / Due Soon"
 * counts reflect real windows without manual entry.
 *
 * The scan window is 72 hours (not 24) so a hire is caught even if the server
 * was down or the cron missed a day. The batch creator is idempotent (skips
 * assignments that already exist, with the unique {employeeId, surveyType}
 * index as the backstop), so re-running over the same hires is a no-op. Once
 * a hire ages out of the window, deleted assignments are never resurrected —
 * that respects an admin deliberately removing a survey.
 */

const HIRE_SCAN_WINDOW_MS = 3 * 24 * 60 * 60 * 1000; // 72h

/**
 * Scan for employees hired within the window and auto-assign their surveys.
 * Exported for direct invocation/testing.
 */
export const runSurveyAssignmentJob = async () => {
  try {
    logger.info('Running survey assignment for newly hired employees...');

    const cutoff = new Date(Date.now() - HIRE_SCAN_WINDOW_MS);
    const employees = await User.find({
      role: 'employee',
      isActive: true,
      dateOfEmployment: { $gte: cutoff },
    })
      .select('_id')
      .lean();

    let created = 0;
    for (const employee of employees) {
      const result = await autoAssignHiredEmployeeSurveys(employee._id);
      created += result.created;
    }

    // New assignments change the cached onboarding summary counts, so
    // invalidate the dashboard cache immediately instead of letting the 60s
    // TTL serve stale numbers after the morning run.
    if (created > 0) {
      clearCache();
    }

    logger.info(
      `Survey assignment complete: ${employees.length} hires scanned, ${created} assignments created`
    );

    return { scanned: employees.length, created };
  } catch (error) {
    logger.error(`Survey assignment job error: ${error.message}`);
    throw error;
  }
};

export const startSurveyAssignmentJob = () => {
  cron.schedule('30 6 * * *', () => {
    runSurveyAssignmentJob().catch((error) => {
      logger.error(`Survey assignment cron error: ${error.message}`);
    });
  });

  logger.info('Survey assignment cron job scheduled — runs daily at 6:30AM');
};
