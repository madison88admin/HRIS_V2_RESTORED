import { logger } from './logger.js';

// SLA Configuration (in hours)
const SLA_HOURS = {
  SELF_RATING: 24,
  SUPERVISOR_RATING: 72,
  EVALUATOR2: 48,
  EVALUATOR3: 48
};

// Send warning at 75% of SLA timeframe
const SLA_WARNING_PERCENTAGE = 0.75;

/**
 * Check if a date is a weekend (Saturday or Sunday)
 * @param {Date} date - Date to check
 * @returns {boolean} - True if weekend
 */
const isWeekend = (date) => {
  const dayOfWeek = date.getDay();
  return dayOfWeek === 0 || dayOfWeek === 6; // 0=Sunday, 6=Saturday
};

/**
 * Add hours to a date, skipping weekends
 * @param {Date} startDate - Start date
 * @param {number} hoursToAdd - Hours to add
 * @returns {Date} - Due date (same time, skipping weekends, minimum 9:00 AM)
 */
export const addHoursSkipWeekends = (startDate, hoursToAdd) => {
  const fullDays = Math.floor(hoursToAdd / 24);
  const remainingHours = hoursToAdd % 24;

  let current = new Date(startDate);
  const originalHour = startDate.getHours();
  const originalMinute = startDate.getMinutes();

  // If start date is on weekend, move to next business day first
  if (isWeekend(current)) {
    while (isWeekend(current)) {
      current = new Date(current);
      current.setDate(current.getDate() + 1);
      current.setHours(originalHour, originalMinute, 0, 0);
    }
  }

  // Count business days for full days
  let businessDaysCounted = 0;
  while (businessDaysCounted < fullDays) {
    current = new Date(current);
    current.setDate(current.getDate() + 1);
    current.setHours(originalHour, originalMinute, 0, 0);

    if (!isWeekend(current)) {
      businessDaysCounted++;
    }
  }

  // Add remaining hours to the last business day
  if (remainingHours > 0) {
    current = new Date(current.getTime() + remainingHours * 60 * 60 * 1000);
  }

  // Ensure due time is at least 9:00 AM
  if (current.getHours() < 9) {
    current.setHours(9, 0, 0, 0);
  }

  return current;
};

/**
 * Calculate SLA status based on start time, SLA hours, and completion time
 * @param {Date} startDate - When the SLA timer started
 * @param {number} slaHours - SLA duration in hours
 * @param {Date|null} completedDate - When the task was completed (null if not completed)
 * @returns {string} - SLA status: 'pending', 'on-track', 'warning', 'breached', 'completed'
 */
export const calculateSLAStatus = (startDate, slaHours, completedDate) => {
  if (!startDate) return 'pending';
  if (completedDate) return 'completed';

  const now = new Date();
  const dueDate = addHoursSkipWeekends(startDate, slaHours);
  const warningDate = addHoursSkipWeekends(startDate, slaHours * SLA_WARNING_PERCENTAGE);

  if (now > dueDate) return 'breached';
  if (now > warningDate) return 'warning';
  return 'on-track';
};

/**
 * Calculate due date for SLA (skipping weekends)
 * @param {Date} startDate - When the SLA timer started
 * @param {number} slaHours - SLA duration in hours
 * @returns {Date} - Due date
 */
export const calculateSLADueDate = (startDate, slaHours) => {
  if (!startDate) return null;
  return addHoursSkipWeekends(startDate, slaHours);
};

/**
 * Get remaining hours until SLA due date
 * @param {Date} dueDate - SLA due date
 * @returns {number|null} - Remaining hours (null if no due date)
 */
export const getRemainingHours = (dueDate) => {
  if (!dueDate) return null;
  const now = new Date();
  const diffMs = dueDate.getTime() - now.getTime();
  return Math.max(0, diffMs / (60 * 60 * 1000));
};

/**
 * Get overdue hours if SLA is breached
 * @param {Date} dueDate - SLA due date
 * @returns {number|null} - Overdue hours (null if not overdue)
 */
export const getOverdueHours = (dueDate) => {
  if (!dueDate) return null;
  const now = new Date();
  const diffMs = now.getTime() - dueDate.getTime();
  return diffMs > 0 ? diffMs / (60 * 60 * 1000) : null;
};

/**
 * Start SLA timer for self-rating
 * @param {Object} pe - PerformanceEvaluation document
 */
export const startSelfRatingSLA = (pe) => {
  const now = new Date();
  pe.slaStartSelfRating = now;
  pe.slaDueSelfRating = calculateSLADueDate(now, SLA_HOURS.SELF_RATING);
  pe.slaStatusSelfRating = 'on-track';
  pe.slaReminderSentSelfRating = false;
  pe.slaBreachNotifiedSelfRating = false;
};

/**
 * Start SLA timer for supervisor rating
 * @param {Object} pe - PerformanceEvaluation document
 */
export const startSupervisorRatingSLA = (pe) => {
  const now = new Date();
  pe.slaStartSupervisorRating = now;
  pe.slaDueSupervisorRating = calculateSLADueDate(now, SLA_HOURS.SUPERVISOR_RATING);
  pe.slaStatusSupervisorRating = 'on-track';
  pe.slaReminderSentSupervisorRating = false;
  pe.slaBreachNotifiedSupervisorRating = false;
};

/**
 * Start SLA timer for evaluator 2
 * @param {Object} pe - PerformanceEvaluation document
 */
export const startEvaluator2SLA = (pe) => {
  const now = new Date();
  pe.slaStartEvaluator2 = now;
  pe.slaDueEvaluator2 = calculateSLADueDate(now, SLA_HOURS.EVALUATOR2);
  pe.slaStatusEvaluator2 = 'on-track';
  pe.slaReminderSentEvaluator2 = false;
  pe.slaBreachNotifiedEvaluator2 = false;
};

/**
 * Start SLA timer for evaluator 3
 * @param {Object} pe - PerformanceEvaluation document
 */
export const startEvaluator3SLA = (pe) => {
  const now = new Date();
  pe.slaStartEvaluator3 = now;
  pe.slaDueEvaluator3 = calculateSLADueDate(now, SLA_HOURS.EVALUATOR3);
  pe.slaStatusEvaluator3 = 'on-track';
  pe.slaReminderSentEvaluator3 = false;
  pe.slaBreachNotifiedEvaluator3 = false;
};

/**
 * Mark SLA as completed for a specific rating stage
 * @param {Object} pe - PerformanceEvaluation document
 * @param {string} stage - 'self-rating', 'supervisor-rating', 'evaluator2', 'evaluator3'
 */
export const completeSLA = (pe, stage) => {
  switch (stage) {
    case 'self-rating':
      pe.slaStatusSelfRating = 'completed';
      break;
    case 'supervisor-rating':
      pe.slaStatusSupervisorRating = 'completed';
      break;
    case 'evaluator2':
      pe.slaStatusEvaluator2 = 'completed';
      break;
    case 'evaluator3':
      pe.slaStatusEvaluator3 = 'completed';
      break;
    default:
      logger.warn(`Unknown SLA stage: ${stage}`);
  }
};

/**
 * Update SLA status for all active stages
 * @param {Object} pe - PerformanceEvaluation document
 */
export const updateAllSLAStatuses = (pe) => {
  pe.slaStatusSelfRating = calculateSLAStatus(
    pe.slaStartSelfRating,
    SLA_HOURS.SELF_RATING,
    pe.selfRatedAt
  );
  pe.slaStatusSupervisorRating = calculateSLAStatus(
    pe.slaStartSupervisorRating,
    SLA_HOURS.SUPERVISOR_RATING,
    pe.supervisorRatedAt
  );
  pe.slaStatusEvaluator2 = calculateSLAStatus(
    pe.slaStartEvaluator2,
    SLA_HOURS.EVALUATOR2,
    pe.evaluator2RatedAt
  );
  pe.slaStatusEvaluator3 = calculateSLAStatus(
    pe.slaStartEvaluator3,
    SLA_HOURS.EVALUATOR3,
    pe.evaluator3RatedAt
  );
};

/**
 * Get SLA field names for a given stage
 * @param {string} stage - 'self-rating', 'supervisor-rating', 'evaluator2', 'evaluator3'
 * @returns {Object} - Object with status, reminder, and breach field names
 */
const getSLAFieldNames = (stage) => {
  switch (stage) {
    case 'self-rating':
      return {
        status: 'slaStatusSelfRating',
        reminder: 'slaReminderSentSelfRating',
        breach: 'slaBreachNotifiedSelfRating'
      };
    case 'supervisor-rating':
      return {
        status: 'slaStatusSupervisorRating',
        reminder: 'slaReminderSentSupervisorRating',
        breach: 'slaBreachNotifiedSupervisorRating'
      };
    case 'evaluator2':
      return {
        status: 'slaStatusEvaluator2',
        reminder: 'slaReminderSentEvaluator2',
        breach: 'slaBreachNotifiedEvaluator2'
      };
    case 'evaluator3':
      return {
        status: 'slaStatusEvaluator3',
        reminder: 'slaReminderSentEvaluator3',
        breach: 'slaBreachNotifiedEvaluator3'
      };
    default:
      logger.warn(`Unknown SLA stage: ${stage}`);
      return null;
  }
};

/**
 * Check if SLA warning should be sent
 * @param {Object} pe - PerformanceEvaluation document
 * @param {string} stage - 'self-rating', 'supervisor-rating', 'evaluator2', 'evaluator3'
 * @returns {boolean} - Whether warning should be sent
 */
export const shouldSendSLAWarning = (pe, stage) => {
  const fields = getSLAFieldNames(stage);
  if (!fields) return false;
  
  const status = pe[fields.status];
  const reminderSent = pe[fields.reminder];
  
  return status === 'warning' && !reminderSent;
};

/**
 * Check if SLA breach should be notified
 * @param {Object} pe - PerformanceEvaluation document
 * @param {string} stage - 'self-rating', 'supervisor-rating', 'evaluator2', 'evaluator3'
 * @returns {boolean} - Whether breach should be notified
 */
export const shouldNotifySLABreach = (pe, stage) => {
  const fields = getSLAFieldNames(stage);
  if (!fields) return false;
  
  const status = pe[fields.status];
  const breachNotified = pe[fields.breach];
  
  return status === 'breached' && !breachNotified;
};

/**
 * Mark SLA warning as sent
 * @param {Object} pe - PerformanceEvaluation document
 * @param {string} stage - 'self-rating', 'supervisor-rating', 'evaluator2', 'evaluator3'
 */
export const markSLAWarningSent = (pe, stage) => {
  const fields = getSLAFieldNames(stage);
  if (fields) {
    pe[fields.reminder] = true;
  }
};

/**
 * Mark SLA breach as notified
 * @param {Object} pe - PerformanceEvaluation document
 * @param {string} stage - 'self-rating', 'supervisor-rating', 'evaluator2', 'evaluator3'
 */
export const markSLABreachNotified = (pe, stage) => {
  const fields = getSLAFieldNames(stage);
  if (fields) {
    pe[fields.breach] = true;
  }
};

/**
 * Get SLA configuration for a stage
 * @param {string} stage - 'self-rating', 'supervisor-rating', 'evaluator2', 'evaluator3'
 * @returns {number} - SLA hours for the stage
 */
export const getSLAHoursForStage = (stage) => {
  switch (stage) {
    case 'self-rating':
      return SLA_HOURS.SELF_RATING;
    case 'supervisor-rating':
      return SLA_HOURS.SUPERVISOR_RATING;
    case 'evaluator2':
      return SLA_HOURS.EVALUATOR2;
    case 'evaluator3':
      return SLA_HOURS.EVALUATOR3;
    default:
      logger.warn(`Unknown SLA stage: ${stage}`);
      return 24;
  }
};

export default {
  SLA_HOURS,
  SLA_WARNING_PERCENTAGE,
  calculateSLAStatus,
  calculateSLADueDate,
  getRemainingHours,
  getOverdueHours,
  startSelfRatingSLA,
  startSupervisorRatingSLA,
  startEvaluator2SLA,
  startEvaluator3SLA,
  completeSLA,
  updateAllSLAStatuses,
  shouldSendSLAWarning,
  shouldNotifySLABreach,
  markSLAWarningSent,
  markSLABreachNotified,
  getSLAHoursForStage
};
