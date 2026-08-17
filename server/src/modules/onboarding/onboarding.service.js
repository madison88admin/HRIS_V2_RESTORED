/**
 * Fetch all onboarding surveys (admin/HR view)
 * Supports optional filters: employeeId, surveyType
 */
const SURVEY_DUE_OFFSETS = {
  'pre-joining': -1,
  'week-1': 7,
  '30-day': 30,
  '90-day': 90,
  '120-day': 120,
};

const getEmployeeHireDate = (employee) =>
  employee?.employmentInfo?.hireDate
  ?? employee?.hireDate
  ?? employee?.dateOfEmployment
  ?? employee?.employmentInfo?.dateOfEmployment
  ?? employee?.employmentInfo?.startDate
  ?? employee?.createdAt
  ?? null;

export const deriveSurveyDueDate = (surveyType, employee) => {
  const hireDate = getEmployeeHireDate(employee);
  const offset = SURVEY_DUE_OFFSETS[surveyType];
  if (!hireDate || !Number.isFinite(offset)) return null;
  const baseDate = new Date(hireDate);
  if (Number.isNaN(baseDate.getTime())) return null;
  baseDate.setDate(baseDate.getDate() + offset);
  return baseDate;
};

const getSurveyStatus = (survey) => survey?.status || (survey?.submittedAt ? 'submitted' : 'pending');

const normalizeSurveyRecord = (surveyDoc) => {
  const survey = typeof surveyDoc?.toObject === 'function' ? surveyDoc.toObject() : surveyDoc;
  const status = getSurveyStatus(survey);
  const derivedDueDate = survey?.dueDate || deriveSurveyDueDate(survey?.surveyType, survey?.employeeId);
  return {
    ...survey,
    status,
    dueDate: derivedDueDate || null,
    isDerivedDueDate: !survey?.dueDate && Boolean(derivedDueDate),
  };
};

export async function getOnboardingSurveys({ employeeId, surveyType, page = 1, limit = 50 } = {}) {
  const query = {};
  if (employeeId) query.employeeId = employeeId;
  if (surveyType) query.surveyType = surveyType;
  const skip = (Number(page) - 1) * Number(limit);
  const [surveys, total] = await Promise.all([
    OnboardingSurvey.find(query)
      .populate('employeeId', 'personalInfo firstName lastName email employmentInfo department positionTitle hireDate dateOfEmployment createdAt onboardingPhase onboardingStatus')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit)),
    OnboardingSurvey.countDocuments(query),
  ]);
  const normalizedSurveys = surveys.map(normalizeSurveyRecord);

  return {
    data: normalizedSurveys,
    total,
    page: Number(page),
    totalPages: Math.ceil(total / Number(limit)),
  };
}

export async function getMyOnboardingSurveys(employeeId) {
  const employee = await User.findById(employeeId)
    .select('personalInfo email employmentInfo department positionTitle hireDate dateOfEmployment createdAt')
    .lean();

  if (!employee) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }

  const surveys = await OnboardingSurvey.find({ employeeId })
    .sort({ dueDate: 1, createdAt: 1 })
    .lean();

  return {
    employee,
    surveys: surveys.map(normalizeSurveyRecord),
  };
}

export async function notifyOnboardingSurveyAssigned(surveyId) {
  const survey = await OnboardingSurvey.findById(surveyId)
    .populate('employeeId', 'personalInfo email')
    .lean();

  if (!survey?.employeeId?._id || !survey.employeeId.email) {
    return { notified: false, emailed: false };
  }

  const employee = survey.employeeId;
  const employeeName = getEmployeeSurveyDisplayName(employee);
  const surveyLabel = SURVEY_LABELS[survey.surveyType] || survey.surveyType;
  const eventKey = buildNotificationEventKey('survey_assigned', survey._id);

  let notified = false;
  let emailed = false;

  try {
    await createNotification(
      employee._id,
      'general',
      'Onboarding Survey Assigned',
      `A ${surveyLabel} onboarding survey has been assigned to you.`,
      ONBOARDING_SURVEYS_LINK,
      eventKey
    );
    notified = true;
  } catch (error) {
    if (error?.code !== 11000) {
      logger.error(`notifyOnboardingSurveyAssigned notification error: ${error.message}`);
    }
  }

  try {
    await sendEmail({
      to: employee.email,
      subject: `New ${surveyLabel} onboarding survey assigned`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
          <h2 style="color:#1a3a5c;margin-bottom:8px">A new onboarding survey is ready</h2>
          <p style="color:#4b5563;line-height:1.6;margin-bottom:16px">
            Hi ${employeeName},
          </p>
          <p style="color:#4b5563;line-height:1.6;margin-bottom:16px">
            Your <strong>${surveyLabel}</strong> onboarding survey has been assigned.
          </p>
          <p style="color:#4b5563;line-height:1.6;margin-bottom:24px">
            Please log in to the HRIS portal and complete it on time.
          </p>
          <a href="${process.env.FRONTEND_URL}${ONBOARDING_SURVEYS_LINK}"
            style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px">
            Open My Surveys
          </a>
          <p style="color:#9ca3af;font-size:12px;margin-top:24px">
            Madison 88 HR Team
          </p>
        </div>
      `,
    });
    emailed = true;
  } catch (error) {
    logger.error(`notifyOnboardingSurveyAssigned email error: ${error.message}`);
  }

  return { notified, emailed };
}

export async function sendOnboardingSurveyReminder({ surveyId }) {
  const survey = await OnboardingSurvey.findById(surveyId)
    .populate('employeeId', 'personalInfo email')
    .exec();

  if (!survey) {
    const err = new Error('Survey not found');
    err.status = 404;
    throw err;
  }

  if (!survey.employeeId?._id || !survey.employeeId?.email) {
    const err = new Error('Employee contact details not found for this survey');
    err.status = 400;
    throw err;
  }

  if (getSurveyStatus(survey) === 'submitted') {
    const err = new Error('Cannot send a reminder for a submitted survey');
    err.status = 400;
    throw err;
  }

  if (survey.lastReminderSentAt && isSameCalendarDay(survey.lastReminderSentAt)) {
    const err = new Error('A reminder was already sent today. Please try again tomorrow.');
    err.status = 400;
    throw err;
  }

  const employee = survey.employeeId;
  const employeeName = getEmployeeSurveyDisplayName(employee);
  const surveyLabel = SURVEY_LABELS[survey.surveyType] || survey.surveyType;
  const now = new Date();

  try {
    await createNotification(
      employee._id,
      'general',
      'Onboarding Survey Reminder',
      `Reminder: your ${surveyLabel} onboarding survey is still pending.`,
      ONBOARDING_SURVEYS_LINK,
      buildNotificationEventKey('survey_reminder', survey._id, now.toISOString().slice(0, 10))
    );
  } catch (error) {
    if (error?.code !== 11000) {
      logger.error(`sendOnboardingSurveyReminder notification error: ${error.message}`);
    }
  }

  await sendEmail({
    to: employee.email,
    subject: `Reminder: complete your ${surveyLabel} onboarding survey`,
    html: `
      <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
        <h2 style="color:#1a3a5c;margin-bottom:8px">Onboarding survey reminder</h2>
        <p style="color:#4b5563;line-height:1.6;margin-bottom:16px">
          Hi ${employeeName},
        </p>
        <p style="color:#4b5563;line-height:1.6;margin-bottom:16px">
          This is a reminder that your <strong>${surveyLabel}</strong> onboarding survey is still pending.
        </p>
        <p style="color:#4b5563;line-height:1.6;margin-bottom:24px">
          Please complete it in the employee portal as soon as you can.
        </p>
        <a href="${process.env.FRONTEND_URL}${ONBOARDING_SURVEYS_LINK}"
          style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600;font-size:14px">
          Open My Surveys
        </a>
        <p style="color:#9ca3af;font-size:12px;margin-top:24px">
          Madison 88 HR Team
        </p>
      </div>
    `,
  });

  survey.lastReminderSentAt = now;
  await survey.save();

  return normalizeSurveyRecord(survey);
}
import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';
import { paginate } from '../../utils/paginate.js';
import { DUE_SOON_WINDOW_MS } from '../../../../shared/dashboardWindows.mjs';
import {
  buildDefaultOnboardingChecklist,
  getOnboardingStatusFromChecklist,
} from './onboardingTemplate.js';
import OnboardingSurvey from '../onboardingSurveys/onboardingSurveys.model.js';
import OnboardingCheckin from './onboardingCheckin.model.js';
import { createTraining } from '../training/training.service.js';
import { createNotification } from '../notifications/notification.service.js';
import { logActivity } from '../../middleware/activityLogger.js';
import PerformanceEvaluation from '../performance/performanceEvaluation.model.js';
import PreEmployment from '../preEmployment/preEmployment.model.js';
import { sendEmail } from '../../utils/email.js';

const buildNotificationEventKey = (type, recordId, suffix = '') => {
  const base = `${type}_${recordId}`;
  return suffix ? `${base}_${suffix}` : base;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const ONBOARDING_SURVEYS_LINK = '/employee/onboarding-surveys';
const SURVEY_LABELS = {
  'pre-joining': 'Pre-Joining',
  'week-1': 'Week 1',
  '30-day': '30-Day',
  '90-day': '90-Day',
  '120-day': '120-Day',
};

const toUtcDateOnlyTimestamp = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};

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

const isSameCalendarDay = (left, right = new Date()) => {
  const first = toValidDate(left);
  const second = toValidDate(right);
  if (!first || !second) return false;
  return first.getFullYear() === second.getFullYear()
    && first.getMonth() === second.getMonth()
    && first.getDate() === second.getDate();
};

const getEmployeeSurveyDisplayName = (employee) => (
  employee?.personalInfo?.fullName
  || `${employee?.personalInfo?.firstName || ''} ${employee?.personalInfo?.lastName || ''}`.trim()
  || employee?.email
  || 'Employee'
);

const OBJECT_ID_HEX_24 = /^[a-f\d]{24}$/i;

const normalizeActorId = (actor) => {
  const candidate = actor?.id || actor?._id || null;
  if (!candidate) return null;
  const candidateStr = String(candidate);
  return OBJECT_ID_HEX_24.test(candidateStr) ? candidateStr : null;
};

const CHECKLIST_PE_TYPE_MAP = {
  'pe-1st-month': '1st-month',
  'pe-3rd-month': '3rd-month',
  'pe-5th-month': '5th-month',
};

const TENURE_GATED_STEP_DAYS = {
  'survey-30-day': 30,
  'survey-90-day': 90,
  'survey-120-day': 120,
  'pe-1st-month': 30,
  'pe-3rd-month': 90,
  'pe-5th-month': 150,
};


const resolveEmploymentStartDate = (employee) => {
  const canonical = getEmployeeHireDate(employee);
  const parsed = toValidDate(canonical);
  if (parsed) return parsed;
  return null;
};



const getTenureGateStatus = (employee, stepKey) => {
  const requiredDays = TENURE_GATED_STEP_DAYS[stepKey];
  if (!requiredDays) {
    return {
      requiredDays: null,
      daysSinceStart: null,
      daysRemaining: null,
      isBlocked: false,
    };
  }

  const startDate = resolveEmploymentStartDate(employee);
  if (!startDate || Number.isNaN(startDate.getTime())) {
    return {
      requiredDays,
      daysSinceStart: 0,
      daysRemaining: requiredDays,
      isBlocked: true,
    };
  }

  const now = new Date();
  const daysSinceStart = Math.floor((now.getTime() - startDate.getTime()) / DAY_MS);
  const daysRemaining = Math.max(0, requiredDays - daysSinceStart);

  return {
    requiredDays,
    daysSinceStart,
    daysRemaining,
    isBlocked: daysSinceStart < requiredDays,
  };
};

const assertChecklistCompletionAllowed = async ({ employeeId, stepKey, employee = null }) => {
  const user = employee || await User.findById(employeeId)
    .select('dateOfEmployment hireDate employmentInfo.dateOfEmployment employmentInfo.hireDate employmentInfo.dateHired employmentInfo.startDate createdAt onboardingChecklist')
    .lean();
  if (!user) {
    const err = new Error('Employee not found');
    err.status = 404;
    throw err;
  }

  // Survey checklist items can only be completed after the matching survey has been submitted.
  const surveyKeyToType = {
    'pre-joining-feedback': 'pre-joining',
    'survey-week-1': 'week-1',
    'survey-30-day': '30-day',
    'survey-90-day': '90-day',
    'survey-120-day': '120-day',
  };
  const requiredSurveyType = surveyKeyToType[stepKey];
  if (requiredSurveyType) {
    const submittedSurvey = await OnboardingSurvey.findOne({
      employeeId,
      surveyType: requiredSurveyType,
      status: 'submitted',
    }).select('_id').lean();

    if (!submittedSurvey) {
      const err = new Error(
        `Cannot complete '${stepKey}' until the employee has submitted the '${requiredSurveyType}' survey.`
      );
      err.status = 400;
      throw err;
    }
  }

  const checklist = Array.isArray(user.onboardingChecklist) ? user.onboardingChecklist : [];
  const step = checklist.find((entry) => entry.key === stepKey);
  const currentPhase = deriveCurrentPhase(checklist);

  if (step?.phase && currentPhase !== 'complete' && step.phase !== currentPhase) {
    const err = new Error(
      `Cannot complete '${stepKey}' yet. Current phase is '${currentPhase}', but this step belongs to '${step.phase}'.`
    );
    err.status = 400;
    throw err;
  }

  if (stepKey === 'document-requirements') {
    const preEmployment = await PreEmployment.findOne({ userId: employeeId })
      .select('overallStatus')
      .lean();

    if (!preEmployment || preEmployment.overallStatus !== 'approved') {
      const currentStatus = preEmployment?.overallStatus || 'not-started';
      const err = new Error(
        `Cannot complete 'document-requirements' until pre-employment is approved. Current status: '${currentStatus}'.`
      );
      err.status = 400;
      throw err;
    }
  }

  const tenureGate = getTenureGateStatus(user, stepKey);
  if (tenureGate.isBlocked) {
    const err = new Error(
      `Cannot complete '${stepKey}' yet. Available after day ${tenureGate.requiredDays} from employment start.`
    );
    err.status = 400;
    throw err;
  }

  const requiredEvaluationType = CHECKLIST_PE_TYPE_MAP[stepKey];
  if (!requiredEvaluationType) return;

  const acknowledgedPE = await PerformanceEvaluation.findOne({
    employeeId,
    evaluationType: requiredEvaluationType,
    status: 'acknowledged',
  }).select('_id').lean();

  if (!acknowledgedPE) {
    const err = new Error(
      `Cannot complete '${stepKey}' checklist item until ${requiredEvaluationType} PE is acknowledged.`
    );
    err.status = 400;
    throw err;
  }
};

/**
 * Derives current onboarding phase from checklist completion.
 * Returns first incomplete phase, or 'complete' if all done.
 * @param {Array} checklist - onboardingChecklist array from user
 * @returns {String} phase name: 'pre-onboarding' | 'onboarding' | 'post-onboarding' | 'complete'
 */
export function deriveCurrentPhase(checklist) {
  const phases = ['pre-onboarding', 'onboarding', 'post-onboarding'];
  for (const phase of phases) {
    const phaseSteps = checklist.filter(s => s.phase === phase);
    if (phaseSteps.length === 0) continue;
    const allDone = phaseSteps.every(s => s.status === 'completed');
    if (!allDone) return phase;
  }
  return 'complete';
}

const attachDueMetaToChecklist = (checklist = [], employee = {}) => {
  const startDate = resolveEmploymentStartDate(employee);
  const todayUtc = toUtcDateOnlyTimestamp(new Date());

  return (Array.isArray(checklist) ? checklist : []).map((item) => {
    const dueInDays = Number.isFinite(item?.dueInDays) ? item.dueInDays : null;
    let dueDate = toValidDate(item?.dueDate);

    if (!dueDate && startDate && Number.isFinite(dueInDays)) {
      dueDate = new Date(startDate);
      dueDate.setDate(dueDate.getDate() + dueInDays);
    }

    const dueDateTimestamp = dueDate ? toUtcDateOnlyTimestamp(dueDate) : null;
    const dueInDaysRemaining = dueDateTimestamp !== null && todayUtc !== null
      ? Math.floor((dueDateTimestamp - todayUtc) / DAY_MS)
      : null;
    const tenureGate = getTenureGateStatus(employee, item?.key);

    let dueLabel = item?.dueLabel || null;
    if (item?.status === 'completed') {
      dueLabel = 'Completed';
    } else if (dueInDaysRemaining !== null) {
      if (dueInDaysRemaining > 0) {
        dueLabel = `Due in ${dueInDaysRemaining} day(s)`;
      } else if (dueInDaysRemaining === 0) {
        dueLabel = 'Due today';
      } else {
        dueLabel = `${Math.abs(dueInDaysRemaining)} day(s) overdue`;
      }
    } else if (dueInDays !== null) {
      dueLabel = `Due in ${dueInDays} day(s)`;
    }

    return {
      ...item,
      dueDate: dueDate ? dueDate.toISOString() : item?.dueDate || null,
      dueInDaysRemaining,
      dueLabel,
      tenureRequiredDays: tenureGate.requiredDays,
      isTenureBlocked: tenureGate.isBlocked,
      tenureDaysRemaining: tenureGate.daysRemaining,
    };
  });
};

export const getMyOnboarding = async (employeeId) => {
  try {
    const user = await User.findById(employeeId)
      .select('onboardingChecklist onboardingStatus onboardingPhase dateOfEmployment hireDate employmentInfo.dateOfEmployment employmentInfo.hireDate employmentInfo.dateHired employmentInfo.startDate createdAt')
      .lean();

    if (!user) {
      const err = new Error('User not found');
      err.status = 404;
      throw err;
    }

    const onboardingChecklist = mergeChecklistWithTemplate(Array.isArray(user.onboardingChecklist) ? user.onboardingChecklist : []);
    const onboardingChecklistWithMeta = attachDueMetaToChecklist(onboardingChecklist, user);
    const onboardingStatus = user.onboardingStatus || getOnboardingStatusFromChecklist(onboardingChecklist);

    return {
      onboardingChecklist: onboardingChecklistWithMeta,
      onboardingStatus,
      onboardingPhase: user.onboardingPhase || deriveCurrentPhase(onboardingChecklist),
      dateOfEmployment: user?.employmentInfo?.hireDate ?? user?.createdAt ?? null,
      createdAt: user?.createdAt ?? null,
    };
  } catch (error) {
    logger.error(`getMyOnboarding error: ${error.message}`);
    throw error;
  }
};

export const getMyNopa = async (employeeId) => {
  try {
    const user = await User.findById(employeeId)
      .select('nopa employmentStatus')
      .lean();

    if (!user) {
      const err = new Error('User not found');
      err.status = 404;
      throw err;
    }

    return {
      employmentStatus: user.status || 'probationary',
      issuedAt: user.nopa?.issuedAt || null,
      peId: user.nopa?.peId || null,
      regularizationDate: user.nopa?.regularizationDate || null,
    };
  } catch (error) {
    logger.error(`getMyNopa error: ${error.message}`);
    throw error;
  }
};

/**
 * Updates cached onboardingPhase on user after any step completes.
 * Compares derived phase to current cached value; only updates if different.
 * @param {String} userId
 */
export async function updateOnboardingPhase(userId) {
  try {
    const user = await User.findById(userId).select('onboardingChecklist onboardingPhase');
    if (!user) return;
    const newPhase = deriveCurrentPhase(user.onboardingChecklist || []);
    if (newPhase !== user.onboardingPhase) {
      await User.findByIdAndUpdate(userId, { onboardingPhase: newPhase });
      logger.info(`Onboarding phase advanced to '${newPhase}' for user ${userId}`);
    }
  } catch (err) {
    logger.error(`updateOnboardingPhase error: ${err.message}`);
  }
}


/**
 * Mark a single onboarding step as complete.
 * Updates checklist status, completedAt, completedBy, then refreshes phase cache.
 * Idempotent: calling twice on same step returns without error.
 * @param {String} employeeId
 * @param {String} stepKey - checklist step key
 * @param {String} completedBy - userId who marked complete
 * @param {Object} options - internal completion options
 * @returns {Object} updated checklist
 */
export async function markStepComplete(employeeId, stepKey, completedBy, options = {}) {
  const { allowSurveyAutoComplete = false } = options;
  try {
    const user = await User.findById(employeeId)
      .select('onboardingChecklist onboardingStatus dateOfEmployment hireDate employmentInfo.dateOfEmployment employmentInfo.hireDate employmentInfo.dateHired employmentInfo.startDate createdAt');
    if (!user) throw new Error('Employee not found');

    const step = user.onboardingChecklist?.find(s => s.key === stepKey);
    if (!step) throw new Error(`Step key '${stepKey}' not found`);
    if (step.status === 'completed') return user.onboardingChecklist; // idempotent

    await assertChecklistCompletionAllowed({ employeeId, stepKey, employee: user });

    step.status = 'completed';
      const completedAt = new Date();
      const actorEmail = completedBy?.email || '';
      const actorLabel = actorEmail || completedBy?.name || completedBy?.id || 'Unknown user';
      const completionNote = `Completed by ${actorLabel} on ${completedAt.toLocaleDateString('en-US')} at ${completedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
      step.completedAt = completedAt;
      step.completedBy = completedBy?.id || null;
      step.completionNote = completionNote;

    user.onboardingChecklist = mergeChecklistWithTemplate(user.onboardingChecklist);
    const completedCount = user.onboardingChecklist.filter((entry) => entry.status === 'completed').length;
    if (completedCount === 0) {
      user.onboardingStatus = 'pending';
    } else if (completedCount === user.onboardingChecklist.length) {
      user.onboardingStatus = 'completed';
    } else {
      user.onboardingStatus = 'in-progress';
    }

    await user.save();
    await updateOnboardingPhase(employeeId); // refresh cache

    logger.info(`Onboarding step '${stepKey}' completed for ${employeeId}`);
    return user.onboardingChecklist;
  } catch (err) {
    logger.error(`markStepComplete error: ${err.message}`);
    throw err;
  }
}


export async function submitSurvey({ employeeId, surveyType, rating, responses = {} }) {
  try {
    // Check if survey submission is allowed (due date must have passed or not set)
    const survey = await OnboardingSurvey.findOne({ employeeId, surveyType }).lean();
    if (survey && survey.dueDate && new Date() < survey.dueDate) {
      const err = new Error(
        `Survey '${surveyType}' is not yet available. Available on ${survey.dueDate.toLocaleDateString('en-PH')}`
      );
      err.status = 400;
      throw err;
    }

    
    const result = await OnboardingSurvey.findOneAndUpdate(
      { employeeId, surveyType },
      {
        $set: {
          status: 'submitted',
          rating,
          responses,
          submittedAt: new Date(),
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );
    
    logger.info(`submitSurvey: After save - result._id=${result._id}, status=${result.status}, submittedAt=${result.submittedAt}`);
    logger.info(`Survey '${surveyType}' submitted with status='${result.status}' at ${result.submittedAt} for employee ${employeeId}`);
    return result;
  } catch (error) {
    logger.error(`submitSurvey error: ${error.message}`);
    throw error;
  }
}

export async function submitPreJoiningSurvey({ employeeId, rating, responses = {} }) {
  try {
    // Submit survey first
    const survey = await submitSurvey({ employeeId, surveyType: 'pre-joining', rating, responses });
    
    logger.info(`Survey 'pre-joining' submitted for employee ${employeeId}`);
    
    // Non-blocking: trigger checklist auto-complete without awaiting
    // This ensures survey is saved before checklist update happens
    setImmediate(async () => {
      try {
        await markStepComplete(employeeId, 'pre-joining-feedback', employeeId, { allowSurveyAutoComplete: true });
        logger.info(`Onboarding checklist 'pre-joining-feedback' auto-completed for employee ${employeeId}`);
      } catch (err) {
        logger.error(`Failed to auto-complete pre-joining-feedback: ${err.message}`);
      }
    });
    
    return survey;
  } catch (error) {
    logger.error(`submitPreJoiningSurvey error: ${error.message}`);
    throw error;
  }
}

export async function submitWeek1Survey({ employeeId, rating, responses = {} }) {
  try {
    // Submit survey first
    const survey = await submitSurvey({ employeeId, surveyType: 'week-1', rating, responses });
    
    logger.info(`Survey 'week-1' submitted for employee ${employeeId}`);
    
    // Non-blocking: trigger checklist auto-complete without awaiting
    // This ensures survey is saved before checklist update happens
    setImmediate(async () => {
      try {
        await markStepComplete(employeeId, 'survey-week-1', employeeId, { allowSurveyAutoComplete: true });
        logger.info(`Onboarding checklist 'survey-week-1' auto-completed for employee ${employeeId}`);
      } catch (err) {
        logger.error(`Failed to auto-complete survey-week-1: ${err.message}`);
      }
    });
    
    return survey;
  } catch (error) {
    logger.error(`submitWeek1Survey error: ${error.message}`);
    throw error;
  }
}

export async function recordWeeklyCheckin({ employeeId, week, notes = '', recordedBy }) {
  try {
    const safeWeek = Number(week);
    if (!Number.isInteger(safeWeek) || safeWeek < 1 || safeWeek > 4) {
      const err = new Error('week must be an integer from 1 to 4');
      err.status = 400;
      throw err;
    }

    const checkin = await OnboardingCheckin.findOneAndUpdate(
      { employeeId, week: safeWeek },
      {
        $set: {
          notes,
          recordedBy,
          recordedAt: new Date(),
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    return checkin;
  } catch (error) {
    logger.error(`recordWeeklyCheckin error: ${error.message}`);
    throw error;
  }
}

export async function createDepartmentalTraining({ employeeId, courseName, provider, completedBy }) {
  try {
    const record = await createTraining({
      employeeId,
      courseName,
      provider: provider || 'Madison 88 Internal',
      completedAt: new Date(),
      status: 'completed',
    });

    await markStepComplete(employeeId, 'dept-training-tracking', completedBy);
    return record;
  } catch (error) {
    logger.error(`createDepartmentalTraining error: ${error.message}`);
    throw error;
  }
}

export async function recordAtmApplication({ employeeId, completedBy }) {
  try {
    await User.findByIdAndUpdate(employeeId, { atmApplicationSubmittedAt: new Date() });
    await markStepComplete(employeeId, 'atm-application', completedBy);
  } catch (error) {
    logger.error(`recordAtmApplication error: ${error.message}`);
    throw error;
  }
}

export async function completeHROrientationSubItem({ employeeId, item, completedBy }) {
  try {
    const allowedItems = ['businessIntroduction', 'employeeHandbook', 'officeSystems'];
    if (!allowedItems.includes(item)) {
      const err = new Error(`item must be one of: ${allowedItems.join(', ')}`);
      err.status = 400;
      throw err;
    }

    if (item === 'businessIntroduction') {
      await markStepComplete(employeeId, 'business-introduction', completedBy);
    }
    if (item === 'employeeHandbook') {
      await markStepComplete(employeeId, 'employee-handbook', completedBy);
    }

    const user = await User.findById(employeeId).select('onboardingChecklist');
    if (!user) {
      const err = new Error('Employee not found');
      err.status = 404;
      throw err;
    }

    const businessDone = user.onboardingChecklist?.find((s) => s.key === 'business-introduction')?.status === 'completed';
    const handbookDone = user.onboardingChecklist?.find((s) => s.key === 'employee-handbook')?.status === 'completed';
    const officeDone = item === 'officeSystems';

    // Office systems is handled as a controller-level sub-item signal and is not a persisted checklist step.
    // Auto-complete HR orientation once the two persisted prerequisites are complete, regardless of call order.
    if (businessDone && handbookDone) {
      await markStepComplete(employeeId, 'hr-orientation', completedBy);
    }

    return { businessDone, handbookDone, officeDone };
  } catch (error) {
    logger.error(`completeHROrientationSubItem error: ${error.message}`);
    throw error;
  }
}
const buildOnboardingFilter = ({ status = '', department = '', search = '' } = {}) => {
  const filter = { role: 'employee' };

  if (status) {
    filter.onboardingStatus = status;
  }

  if (department && department !== 'All Departments') {
    filter.department = department;
  }

  if (search && String(search).trim()) {
    const searchTerm = String(search).trim();
    filter.$or = [
      { 'personalInfo.firstName': { $regex: searchTerm, $options: 'i' } },
      { 'personalInfo.lastName': { $regex: searchTerm, $options: 'i' } },
      { 'personalInfo.fullName': { $regex: searchTerm, $options: 'i' } },
      { email: { $regex: searchTerm, $options: 'i' } },
      { department: { $regex: searchTerm, $options: 'i' } },
      { positionTitle: { $regex: searchTerm, $options: 'i' } },
    ];
  }

  return filter;
};

export const getOnboardingOverview = async (query = {}) => {
  try {
    const {
      status = '',
      department = '',
      search = '',
      page = 1,
      limit = 20,
    } = query;

    const filter = buildOnboardingFilter({ status, department, search });
    const { skip, limit: pageLimit, page: currentPage } = paginate(page, limit);

    const [aggregateRows, total] = await Promise.all([
      User.aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: pageLimit },
        {
          $lookup: {
            from: 'preemployments',
            localField: '_id',
            foreignField: 'userId',
            as: 'preEmp',
            pipeline: [{ $project: { overallStatus: 1 } }],
          },
        },
        {
          $addFields: {
            preEmploymentStatus: {
              $ifNull: [{ $arrayElemAt: ['$preEmp.overallStatus', 0] }, 'not-started'],
            },
            checklistTotal: { $size: { $ifNull: ['$onboardingChecklist', []] } },
            checklistCompleted: {
              $size: {
                $filter: {
                  input: { $ifNull: ['$onboardingChecklist', []] },
                  as: 'item',
                  cond: { $eq: ['$$item.status', 'completed'] },
                },
              },
            },
          },
        },
        {
          $project: {
            _id: 1,
            'personalInfo.firstName': 1,
            'personalInfo.lastName': 1,
            'personalInfo.fullName': 1,
            email: 1,
            department: 1,
            positionTitle: 1,
            onboardingStatus: 1,
            onboardingPhase: 1,
            dateOfEmployment: 1,
            hireDate: 1,
            'employmentInfo.dateOfEmployment': 1,
            'employmentInfo.hireDate': 1,
            'employmentInfo.dateHired': 1,
            'employmentInfo.startDate': 1,
            createdAt: 1,
            onboardingChecklist: 1,
            pip: 1,
            preEmploymentStatus: 1,
            checklistTotal: 1,
            checklistCompleted: 1,
          },
        },
      ]),
      User.countDocuments(filter),
    ]);

    const rows = aggregateRows;

    const employees = rows.map((row) => {
      const preEmploymentStatus = row.preEmploymentStatus || 'not-started';
      const preEmploymentApproved = preEmploymentStatus === 'approved';
      const checklist = mergeChecklistWithTemplate(Array.isArray(row.onboardingChecklist) ? row.onboardingChecklist : []);
      const startDate = resolveEmploymentStartDate(row);
      const todayUtcDateOnly = toUtcDateOnlyTimestamp(new Date());
      const checklistWithDueMeta = attachDueMetaToChecklist(checklist, row);

      const currentPhase = deriveCurrentPhase(checklist);
      const totalChecklistItems = row.checklistTotal ?? checklist.length;
      const completedChecklistItems = row.checklistCompleted ?? checklist.filter((item) => item.status === 'completed').length;
      const completionPercent = totalChecklistItems > 0
        ? Math.round((completedChecklistItems / totalChecklistItems) * 100)
        : 0;

      const phaseChecklist = currentPhase === 'complete'
        ? checklist
        : checklist.filter((item) => item.phase === currentPhase);
      const phaseChecklistTotal = phaseChecklist.length;
      const phaseChecklistCompleted = phaseChecklist.filter((item) => item.status === 'completed').length;
      const phaseCompletionPercent = phaseChecklistTotal > 0
        ? Math.round((phaseChecklistCompleted / phaseChecklistTotal) * 100)
        : 0;

      return {
        _id: row._id,
        fullName: row?.personalInfo?.fullName
          || `${row?.personalInfo?.firstName || ''} ${row?.personalInfo?.lastName || ''}`.trim()
          || row.email,
        email: row.email,
        department: row.department || '',
        position: row.employmentInfo?.position || '',
        pip: row.pip ?? null,
        currentPhase,
        onboardingStatus: row.onboardingStatus || getOnboardingStatusFromChecklist(checklist),
        preEmploymentStatus,
        preEmploymentApproved,
        checklist: checklistWithDueMeta,
        checklistTotal: totalChecklistItems,
        checklistCompleted: completedChecklistItems,
        completionPercent,
        phaseChecklistTotal,
        phaseChecklistCompleted,
        phaseCompletionPercent,
      };
    });

    const totalPages = Math.ceil(total / pageLimit) || 1;

    return {
      employees,
      total,
      page: currentPage,
      totalPages,
    };
  } catch (error) {
    logger.error(`getOnboardingOverview error: ${error.message}`);
    throw error;
  }
};

export const getOnboardingSummary = async (query = {}) => {
  try {
    const {
      department = '',
      search = '',
    } = query;

    const filter = buildOnboardingFilter({ department, search });

    // Real survey windows only: pending assignments in the OnboardingSurveys
    // collection. Never fabricate obligations for employees who have no survey
    // assignment (the old approach assumed all 5 windows for everyone).
    const matchingUserIds = await User.find(filter).distinct('_id');
    const surveyAssignments = await OnboardingSurvey.find({
      status: 'pending',
      employeeId: { $in: matchingUserIds },
    })
      .select('employeeId surveyType dueDate status')
      .populate('employeeId', [
        'employmentInfo.hireDate',
        'employmentInfo.dateOfEmployment',
        'employmentInfo.startDate',
        'hireDate',
        'dateOfEmployment',
        'createdAt',
      ])
      .lean();

    const [total, pending, inProgress, completed] = await Promise.all([
      User.countDocuments(filter),
      User.countDocuments({ ...filter, onboardingStatus: 'pending' }),
      User.countDocuments({ ...filter, onboardingStatus: 'in-progress' }),
      User.countDocuments({ ...filter, onboardingStatus: 'completed' }),
    ]);

    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    // Count distinct employees with an actual pending survey whose window has
    // passed (overdue) or lands within the next DUE_SOON_WINDOW_DAYS days
    // (due soon — the same "due soon" convention used across the dashboard,
    // from the shared dashboardWindows constant).
    const now = new Date();
    const dueSoonCutoff = new Date(now.getTime() + DUE_SOON_WINDOW_MS);
    const overdueEmployees = new Set();
    const dueSoonEmployees = new Set();

    (Array.isArray(surveyAssignments) ? surveyAssignments : []).forEach((assignment) => {
      const dueDate = assignment?.dueDate
        || deriveSurveyDueDate(assignment?.surveyType, assignment?.employeeId);
      if (!dueDate) return;
      const dueTime = new Date(dueDate).getTime();
      if (!Number.isFinite(dueTime)) return;
      const employeeKey = String(assignment?.employeeId?._id || assignment?.employeeId || '');
      if (!employeeKey) return;
      if (dueTime < now.getTime()) {
        overdueEmployees.add(employeeKey);
      } else if (dueTime <= dueSoonCutoff.getTime()) {
        dueSoonEmployees.add(employeeKey);
      }
    });

    return {
      total,
      pending,
      inProgress,
      completed,
      completionRate,
      surveys: {
        overdue: overdueEmployees.size,
        dueSoon: dueSoonEmployees.size,
      },
    };
  } catch (error) {
    logger.error(`getOnboardingSummary error: ${error.message}`);
    throw error;
  }
};

export const updateOnboardingChecklistItem = async ({ employeeId, key, status, actor }) => {
  try {
    const allowedStatuses = ['pending', 'completed'];
    if (!allowedStatuses.includes(status)) {
      const err = new Error(`Invalid status. Must be one of: ${allowedStatuses.join(', ')}`);
      err.status = 400;
      throw err;
    }

    const employee = await User.findOne({ _id: employeeId, role: 'employee' });
    if (!employee) {
      const err = new Error('Employee not found');
      err.status = 404;
      throw err;
    }

    const checklist = Array.isArray(employee.onboardingChecklist) ? employee.onboardingChecklist : [];
    const item = checklist.find((entry) => entry.key === key);

    if (!item) {
      const err = new Error('Onboarding checklist item not found');
      err.status = 404;
      throw err;
    }

    if (status === 'completed') {
      await assertChecklistCompletionAllowed({ employeeId, stepKey: key, employee });
    }

    item.status = status;
    if (status === 'completed') {
      const completedAt = new Date();
      const actorEmail = actor?.email || '';
      const actorLabel = actorEmail || actor?.name || actor?.id || 'Unknown user';
      const actorId = normalizeActorId(actor);
      item.completedAt = completedAt;
      item.completedBy = actorId;
      item.completionNote = `Completed by ${actorLabel} on ${completedAt.toLocaleDateString('en-US')} at ${completedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
    } else {
      item.completedAt = null;
      item.completedBy = null;
      item.completionNote = '';
    }

    const mergedChecklist = mergeChecklistWithTemplate(checklist);
    const completedCount = mergedChecklist.filter((entry) => entry.status === 'completed').length;
    if (completedCount === 0) {
      employee.onboardingStatus = 'pending';
    } else if (completedCount === mergedChecklist.length) {
      employee.onboardingStatus = 'completed';
    } else {
      employee.onboardingStatus = 'in-progress';
    }

    // Persist via atomic update so unrelated legacy validation issues elsewhere
    // on the User document cannot block this checklist status change.
    await User.updateOne(
      { _id: employee._id },
      {
        $set: {
          onboardingChecklist: mergedChecklist,
          onboardingStatus: employee.onboardingStatus,
        },
      }
    );

    return {
      employeeId: employee._id,
      onboardingStatus: employee.onboardingStatus,
      checklist: attachDueMetaToChecklist(mergedChecklist, employee),
    };
  } catch (error) {
    logger.error(`updateOnboardingChecklistItem error: ${error.message}`);
    throw error;
  }
};

const mergeChecklistWithTemplate = (existingChecklist = []) => {
  const template = buildDefaultOnboardingChecklist();
  const byKey = new Map(
    (Array.isArray(existingChecklist) ? existingChecklist : []).map((item) => [item.key, item])
  );

  // Merge template items, preserving state from existing
  const merged = template.map((templateItem) => {
    const existing = byKey.get(templateItem.key);
    if (!existing) return templateItem;

    return {
      ...templateItem,
      status: existing.status || 'pending',
      completedAt: existing.completedAt || null,
      completedBy: existing.completedBy || null,
      completionNote: existing.completionNote || '',
      dueInDays: Number.isFinite(templateItem.dueInDays) ? templateItem.dueInDays : existing.dueInDays,
    };
  });

  // Add any existing items that are not in the template
  const templateKeys = new Set(template.map((item) => item.key));
  for (const existing of (Array.isArray(existingChecklist) ? existingChecklist : [])) {
    if (!templateKeys.has(existing.key)) {
      merged.push(existing);
    }
  }

  return merged;
};

export { mergeChecklistWithTemplate, attachDueMetaToChecklist };

export const backfillOnboardingChecklistTemplate = async () => {
  try {
    const employees = await User.find({ role: 'employee' })
      .select('_id onboardingChecklist onboardingStatus')
      .lean();

    let updated = 0;

    for (const employee of employees) {
      const mergedChecklist = mergeChecklistWithTemplate(employee.onboardingChecklist);
      const mergedKeys = mergedChecklist.map((item) => item.key).join('|');
      const existingKeys = (Array.isArray(employee.onboardingChecklist) ? employee.onboardingChecklist : [])
        .map((item) => item.key)
        .join('|');

      const nextStatus = getOnboardingStatusFromChecklist(mergedChecklist);
      const hasChanged = mergedKeys !== existingKeys || nextStatus !== employee.onboardingStatus;

      if (hasChanged) {
        await User.updateOne(
          { _id: employee._id },
          {
            $set: {
              onboardingChecklist: mergedChecklist,
              onboardingStatus: nextStatus,
            },
          }
        );
        updated += 1;
      }
    }

    return {
      scanned: employees.length,
      updated,
      skipped: employees.length - updated,
    };
  } catch (error) {
    logger.error(`backfillOnboardingChecklistTemplate error: ${error.message}`);
    throw error;
  }
};

/**
 * Trigger PIP when PE fails
 * @param {String} employeeId
 * @param {String} peId - Performance Evaluation ID
 * @returns {Object} updated user document
 */
export async function triggerPIP(employeeId, peId) {
  try {
    const user = await User.findById(employeeId);
    if (!user) throw new Error('Employee not found');
    if (user.pip?.active) return user; // idempotent

    user.pip = {
      active: true,
      triggeredAt: new Date(),
      peId,
      outcome: null,
      resolvedAt: null,
    };
    await user.save();

    logger.info(`PIP triggered for ${employeeId} via PE ${peId}`);

    // Notify HR non-blocking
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
            'pip_triggered',
            'Performance Improvement Plan Triggered',
            `Employee ${user.personalInfo?.fullName || employeeId} has entered PIP after PE failure`,
            '/admin/performance',
            buildNotificationEventKey('pip_triggered', peId, `admin_${admin._id}`)
          )
        )
      );
    } catch (err) {
      logger.error(`PIP notification failed: ${err.message}`);
    }

    return user;
  } catch (err) {
    logger.error(`triggerPIP error: ${err.message}`);
    throw err;
  }
}

/**
 * Resolve PIP: pass → continue PE schedule, fail → terminate
 * @param {String} employeeId
 * @param {String} outcome - 'pass' or 'fail'
 * @param {String} recordedBy - User ID who recorded resolution
 * @returns {Object} updated user document
 */
export async function resolvePIP(employeeId, outcome, recordedBy) {
  try {
    if (!['pass', 'fail'].includes(outcome)) throw new Error('Invalid outcome. Must be "pass" or "fail"');

    const user = await User.findById(employeeId);
    if (!user?.pip?.active) throw new Error('No active PIP for this employee');

    user.pip.active = false;
    user.pip.outcome = outcome;
    user.pip.resolvedAt = new Date();

    if (outcome === 'fail') {
      // Terminate employee — match the app's canonical termination contract
      // (updateEmployeeStatus): status + isActive + terminatedAt, so login,
      // training assignment, and PE creation all block as expected.
      user.status = 'terminated';
      user.isActive = false;
      user.terminatedAt = new Date();
      logger.info(`PIP failed; terminating employee ${employeeId}`);
    } else {
      // PIP passed — PE schedule continues (cron will trigger next PE)
      logger.info(`PIP passed for ${employeeId}; PE schedule continues`);
    }

    await user.save();
    // PIP resolved notifications (employee + HR/admin)
    try {
      await createNotification(
        user._id,
        'pip_resolved',
        `PIP ${outcome === 'pass' ? 'Passed' : 'Failed'}`,
        outcome === 'pass'
          ? 'Your Performance Improvement Plan has been successfully completed.'
          : 'Your Performance Improvement Plan was not completed and your employment has been terminated.',
        '/employee/performance',
        `pip_resolved_${employeeId}_${outcome}`
      );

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
            'pip_resolved',
            'PIP Resolved',
            `${user.personalInfo?.fullName || employeeId} has ${outcome === 'pass' ? 'passed' : 'failed'} their Performance Improvement Plan`,
            '/admin/performance',
            `pip_resolved_${employeeId}_${outcome}`
          )
        )
      );
    } catch (notifErr) {
      logger.error(`PIP resolved notification failed: ${notifErr.message}`);
    }
    // Log activity
    try {
      await logActivity(
        { user: { id: recordedBy } },
        `PIP resolved (${outcome}) for ${employeeId}`,
        'onboarding',
        employeeId,
        'UPDATE'
      );
    } catch (logErr) {
      logger.error(`logActivity failed: ${logErr.message}`);
    }

    return user;
  } catch (err) {
    logger.error(`resolvePIP error: ${err.message}`);
    throw err;
  }
}

/**
 * Trigger regularization after 5th month PE passes
 * @param {String} employeeId
 * @param {String} peId - Performance Evaluation ID
 * @param {String} recordedBy - User ID who triggered regularization
 * @returns {Object} updated user document
 */
export async function triggerRegularization(employeeId, peId, recordedBy) {
  try {
    const user = await User.findById(employeeId);
    if (!user) throw new Error('Employee not found');
    if (user.status === 'regular') return user; // idempotent

    // Issue NOPA
    user.nopa = {
      issuedAt: new Date(),
      peId,
      regularizationDate: new Date(),
    };

    // Update employment status
    user.status = 'regular';
    user.employmentInfo.classification = 'Regular';
    user.onboardingPhase = 'complete';

    await user.save();

    logger.info(`Employee ${employeeId} regularized on ${new Date().toISOString()}`);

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
            'employee_regularized',
            'Employee Regularized',
            `${user.personalInfo?.fullName || employeeId} has been regularized after successful probation period`,
            '/admin/employees',
            buildNotificationEventKey('employee_regularized', peId, `admin_${admin._id}`)
          )
        )
      );
    } catch (err) {
      logger.error(`Regularization notification failed: ${err.message}`);
    }

    return user;
  } catch (err) {
    logger.error(`triggerRegularization error: ${err.message}`);
    throw err;
  }
}

/**
 * Submit 30-day feedback survey
 * @param {String} employeeId
 * @param {Object} responses - survey responses
 * @returns {Object} survey document
 */
export async function submit30DaySurvey(employeeId, { rating, responses = {} } = {}) {
  try {
    // Check if survey submission is allowed (due date must have passed or not set)
    const existing = await OnboardingSurvey.findOne({ employeeId, surveyType: '30-day' }).lean();
    if (existing && existing.dueDate && new Date() < existing.dueDate) {
      const err = new Error(
        `30-Day Survey is not yet available. Available on ${existing.dueDate.toLocaleDateString('en-PH')}`
      );
      err.status = 400;
      throw err;
    }

    // Submit survey first
    const survey = await OnboardingSurvey.findOneAndUpdate(
      { employeeId, surveyType: '30-day' },
      { employeeId, surveyType: '30-day', rating, responses, status: 'submitted', submittedAt: new Date() },
      { upsert: true, new: true }
    );
    
    logger.info(`Survey '30-day' submitted for employee ${employeeId}`);
    
    // Non-blocking: trigger checklist auto-complete without awaiting
    // This ensures survey is saved before checklist update happens
    setImmediate(async () => {
      try {
        await markStepComplete(employeeId, 'survey-30-day', employeeId, { allowSurveyAutoComplete: true });
        logger.info(`Onboarding checklist 'survey-30-day' auto-completed for employee ${employeeId}`);
      } catch (err) {
        logger.error(`Failed to auto-complete survey-30-day: ${err.message}`);
      }
    });
    
    return survey;
  } catch (err) {
    logger.error(`submit30DaySurvey error: ${err.message}`);
    throw err;
  }
}

/**
 * Submit 90-day feedback survey
 * @param {String} employeeId
 * @param {Object} responses - survey responses
 * @returns {Object} survey document
 */
export async function submit90DaySurvey(employeeId, { rating, responses = {} } = {}) {
  try {
    // Check if survey submission is allowed (due date must have passed or not set)
    const existing = await OnboardingSurvey.findOne({ employeeId, surveyType: '90-day' }).lean();
    if (existing && existing.dueDate && new Date() < existing.dueDate) {
      const err = new Error(
        `90-Day Survey is not yet available. Available on ${existing.dueDate.toLocaleDateString('en-PH')}`
      );
      err.status = 400;
      throw err;
    }

    // Submit survey first
    const survey = await OnboardingSurvey.findOneAndUpdate(
      { employeeId, surveyType: '90-day' },
      { employeeId, surveyType: '90-day', rating, responses, status: 'submitted', submittedAt: new Date() },
      { upsert: true, new: true }
    );
    
    logger.info(`Survey '90-day' submitted for employee ${employeeId}`);
    
    // Non-blocking: trigger checklist auto-complete without awaiting
    // This ensures survey is saved before checklist update happens
    setImmediate(async () => {
      try {
        await markStepComplete(employeeId, 'survey-90-day', employeeId, { allowSurveyAutoComplete: true });
        logger.info(`Onboarding checklist 'survey-90-day' auto-completed for employee ${employeeId}`);
      } catch (err) {
        logger.error(`Failed to auto-complete survey-90-day: ${err.message}`);
      }
    });
    
    return survey;
  } catch (err) {
    logger.error(`submit90DaySurvey error: ${err.message}`);
    throw err;
  }
}

/**
 * Submit 120-day feedback survey
 * @param {String} employeeId
 * @param {Object} responses - survey responses
 * @returns {Object} survey document
 */
export async function submit120DaySurvey(employeeId, { rating, responses = {} } = {}) {
  try {
    // Check if survey submission is allowed (due date must have passed or not set)
    const existing = await OnboardingSurvey.findOne({ employeeId, surveyType: '120-day' }).lean();
    if (existing && existing.dueDate && new Date() < existing.dueDate) {
      const err = new Error(
        `120-Day Survey is not yet available. Available on ${existing.dueDate.toLocaleDateString('en-PH')}`
      );
      err.status = 400;
      throw err;
    }

    // Submit survey first
    const survey = await OnboardingSurvey.findOneAndUpdate(
      { employeeId, surveyType: '120-day' },
      { employeeId, surveyType: '120-day', rating, responses, status: 'submitted', submittedAt: new Date() },
      { upsert: true, new: true }
    );
    
    logger.info(`Survey '120-day' submitted for employee ${employeeId}`);
    
    // Non-blocking: trigger checklist auto-complete without awaiting
    // This ensures survey is saved before checklist update happens
    setImmediate(async () => {
      try {
        await markStepComplete(employeeId, 'survey-120-day', employeeId, { allowSurveyAutoComplete: true });
        logger.info(`Onboarding checklist 'survey-120-day' auto-completed for employee ${employeeId}`);
      } catch (err) {
        logger.error(`Failed to auto-complete survey-120-day: ${err.message}`);
      }
    });
    
    return survey;
  } catch (err) {
    logger.error(`submit120DaySurvey error: ${err.message}`);
    throw err;
  }
}





/**
 * Get all employees with an active PIP (pip.active === true).
 * Used by AdminPIPs.jsx — returns User records, not PE records.
 * @returns {Array} array of user documents with pip and personalInfo fields
 */
export async function getActivePIPs() {
  try {
    return await User.find({ role: 'employee', 'pip.active': true })
      .select('personalInfo department dateOfEmployment pip')
      .lean();
  } catch (err) {
    logger.error(`getActivePIPs error: ${err.message}`);
    throw err;
  }
}

