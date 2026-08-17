import {
  getMyOnboarding,
  getMyOnboardingSurveys,
  getMyNopa,
  getOnboardingSurveys,
  getOnboardingOverview,
  getOnboardingSummary,
  sendOnboardingSurveyReminder,
  updateOnboardingChecklistItem,
  backfillOnboardingChecklistTemplate,
  markStepComplete,
  mergeChecklistWithTemplate,
  attachDueMetaToChecklist,
  submitPreJoiningSurvey,
  submitWeek1Survey,
  recordWeeklyCheckin,
  createDepartmentalTraining,
  recordAtmApplication,
  completeHROrientationSubItem,
  submit30DaySurvey,
  submit90DaySurvey,
  submit120DaySurvey,
  resolvePIP,
  getActivePIPs,
} from './onboarding.service.js';
import { assignSurvey } from '../onboardingSurveys/onboardingSurveys.service.js';
import { logActivity } from '../../middleware/activityLogger.js';
import User from '../auth/user.model.js';
import { sendEmail } from '../../utils/email.js';
import { logger } from '../../utils/logger.js';
import { getCache, setCache, clearCache, buildCacheKey } from '../../utils/cache.js';

const invalidateOnboardingCache = () => clearCache();

export const getMyOnboardingController = async (req, res, next) => {
  try {
    const result = await getMyOnboarding(req.user.id);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

export const getEmployeeOnboardingAdmin = async (req, res, next) => {
  try {
    const result = await User.findOne({ _id: req.params.employeeId })
      .select('dateOfEmployment onboardingChecklist onboardingStatus onboardingPhase')
      .lean();

    if (!result) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    const onboardingChecklist = attachDueMetaToChecklist(
      mergeChecklistWithTemplate(Array.isArray(result.onboardingChecklist) ? result.onboardingChecklist : []),
      result
    );

    return res.status(200).json({
      success: true,
      data: {
        onboardingChecklist,
        onboardingStatus: result.onboardingStatus,
        onboardingPhase: result.onboardingPhase,
        dateOfEmployment: result.dateOfEmployment,
      },
    });
  } catch (error) {
    return next(error);
  }
};

export const getMyNopaController = async (req, res, next) => {
  try {
    const result = await getMyNopa(req.user.id);

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

export const getOnboardingSurveysController = async (req, res, next) => {
  try {
    const { employeeId, surveyType, page = 1, limit = 50 } = req.query;
    const result = await getOnboardingSurveys({ employeeId, surveyType, page, limit });
    return res.status(200).json({
      success: true,
      data: result.data,
      total: result.total,
      page: result.page,
      totalPages: result.totalPages,
    });
  } catch (error) {
    return next(error);
  }
};

export const getMyOnboardingSurveysController = async (req, res, next) => {
  try {
    const result = await getMyOnboardingSurveys(req.user.id);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

export const assignOnboardingSurveyController = async (req, res, next) => {
  try {
    const { employeeId, surveyType, dueDate } = req.body;

    if (!employeeId || !surveyType || !dueDate) {
      return res.status(400).json({ error: 'employeeId, surveyType, and dueDate are required' });
    }

    const survey = await assignSurvey({ employeeId, surveyType, dueDate });

    invalidateOnboardingCache();

    return res.status(201).json({
      success: true,
      data: survey,
    });
  } catch (error) {
    return next(error);
  }
};

export const remindOnboardingSurveyController = async (req, res, next) => {
  try {
    const survey = await sendOnboardingSurveyReminder({ surveyId: req.params.id });
    return res.status(200).json({
      success: true,
      data: survey,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route GET /api/onboarding
 * @desc Admin/HR onboarding visibility list with filters and pagination
 */
export const getOnboardingOverviewController = async (req, res, next) => {
  try {
    const cacheKey = buildCacheKey('onboarding:overview', req.query);
    const cached = getCache(cacheKey);
    if (cached) return res.status(200).json(cached);

    const result = await getOnboardingOverview(req.query);

    logActivity(req, 'Viewed onboarding overview', 'onboarding', null);

    const responseData = {
      success: true,
      data: result.employees,
      total: result.total,
      page: result.page,
      totalPages: result.totalPages,
    };

    setCache(cacheKey, responseData, 60);
    return res.status(200).json(responseData);
  } catch (error) {
    return next(error);
  }
};

/**
 * @route GET /api/onboarding/summary
 * @desc Admin/HR onboarding status summary counts
 */
export const getOnboardingSummaryController = async (req, res, next) => {
  try {
    const CACHE_KEY = buildCacheKey('onboarding:summary', req.query);
    const cached = getCache(CACHE_KEY);
    if (cached) {
      return res.status(200).json(cached);
    }

    const summary = await getOnboardingSummary(req.query);

    logActivity(req, 'Viewed onboarding summary', 'onboarding', null);

    const responseData = {
      success: true,
      data: summary,
    };

    setCache(CACHE_KEY, responseData, 60);
    return res.status(200).json(responseData);
  } catch (error) {
    return next(error);
  }
};

/**
 * @route PATCH /api/onboarding/:employeeId/checklist/:key
 * @desc Admin/HR update onboarding checklist milestone status
 */
export const updateOnboardingChecklistItemController = async (req, res, next) => {
  try {
    const { employeeId, key } = req.params;
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({ error: 'status is required' });
    }

    const result = await updateOnboardingChecklistItem({
      employeeId,
      key,
      status,
      actor: req.user,
    });

    logActivity(
      req,
      `Onboarding checklist item updated (${key} -> ${status})`,
      'onboarding',
      employeeId
    );

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route POST /api/onboarding/backfill-template
 * @desc Backfill all employee onboarding checklists to the current Madison 88 template
 */
export const backfillOnboardingChecklistTemplateController = async (req, res, next) => {
  try {
    const result = await backfillOnboardingChecklistTemplate();

    logActivity(req, 'Backfilled onboarding checklist template', 'onboarding', null);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route PATCH /api/onboarding/:employeeId/step/:key
 * @desc Admin/HR mark step complete (unified route for all steps)
 */
export const markStepCompleteController = async (req, res, next) => {
  try {
    const { employeeId, key } = req.params;
    const updated = await markStepComplete(employeeId, key, req.user.id);

    logActivity(req, `Marked onboarding step '${key}' complete`, 'onboarding', employeeId);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route PATCH /api/onboarding/confirm-attendance
 * @desc Employee self-confirm attendance
 */
export const confirmAttendanceController = async (req, res, next) => {
  try {
    const employeeId = req.body.employeeId || req.user.id;

    // Only employee can confirm their own attendance, or privileged roles.
    if (
      req.user.id !== employeeId
      && req.user.role !== 'admin'
      && req.user.role !== 'super-admin'
      && req.user.role !== 'hr'
    ) {
      return res.status(403).json({ error: 'Forbidden: cannot confirm attendance for another employee' });
    }

    const updated = await markStepComplete(employeeId, 'attendance-confirmation', req.user.id);

    logActivity(req, 'Confirmed attendance', 'onboarding', employeeId);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route POST /api/onboarding/:employeeId/orientation-email
 * @desc Admin/HR send orientation email and mark step complete
 */
export const sendOrientationEmailController = async (req, res, next) => {
  try {
    const { employeeId } = req.params;
    const employee = await User.findById(employeeId).select('personalInfo.firstName personalInfo.lastName email');

    if (!employee) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    // Send orientation email non-blocking
    try {
      await sendEmail({
        to: employee.email,
        subject: 'Welcome to Madison 88 - Your First Day Details',
        html: `<p>Welcome ${employee.personalInfo?.firstName || 'to Madison 88'}! Here are your first day details and orientation schedule. You will receive more information from the HR team shortly.</p>`,
      });
      logger.info(`Orientation email sent to ${employee.email}`);
    } catch (emailErr) {
      logger.error(`Orientation email failed: ${emailErr.message}`);
      // Do NOT fail the API call
    }

    // Uses existing template key to avoid duplicate step definitions.
    const updated = await markStepComplete(employeeId, 'employee-intro-email', req.user.id);

    logActivity(req, 'Sent orientation email', 'onboarding', employeeId);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route POST /api/onboarding/feedback/pre-joining
 * @desc Employee submits pre-joining feedback form
 */
export const submitPreJoiningSurveyController = async (req, res, next) => {
  try {
    const { rating, responses = {} } = req.body;
    const survey = await submitPreJoiningSurvey({
      employeeId: req.user.id,
      rating,
      responses,
    });

    logActivity(req, 'Submitted pre-joining survey', 'onboarding', req.user.id);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: survey,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route POST /api/onboarding/survey/week-1
 * @desc Employee submits week-1 onboarding survey
 */
export const submitWeek1SurveyController = async (req, res, next) => {
  try {
    const { rating, responses = {} } = req.body;
    const survey = await submitWeek1Survey({
      employeeId: req.user.id,
      rating,
      responses,
    });

    logActivity(req, 'Submitted week-1 survey', 'onboarding', req.user.id);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: survey,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route POST /api/onboarding/:employeeId/checkin
 * @desc Admin/HR records weekly check-in notes (week 1-4)
 */
export const recordWeeklyCheckinController = async (req, res, next) => {
  try {
    const { employeeId } = req.params;
    const { week, notes = '' } = req.body;

    const checkin = await recordWeeklyCheckin({
      employeeId,
      week,
      notes,
      recordedBy: req.user.id,
    });

    logActivity(req, `Recorded onboarding check-in week ${week}`, 'onboarding', employeeId);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: checkin,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route POST /api/onboarding/:employeeId/dept-training
 * @desc Admin/HR records departmental training and marks checklist step complete
 */
export const createDepartmentalTrainingController = async (req, res, next) => {
  try {
    const { employeeId } = req.params;
    const { courseName, provider = '' } = req.body;

    if (!courseName || !String(courseName).trim()) {
      return res.status(400).json({ error: 'courseName is required' });
    }

    const record = await createDepartmentalTraining({
      employeeId,
      courseName: String(courseName).trim(),
      provider: provider ? String(provider).trim() : '',
      completedBy: req.user.id,
    });

    logActivity(req, 'Created departmental training record', 'onboarding', employeeId);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: record,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route PATCH /api/onboarding/:employeeId/atm-application
 * @desc Admin/HR records ATM application timestamp and marks checklist step complete
 */
export const recordAtmApplicationController = async (req, res, next) => {
  try {
    const { employeeId } = req.params;

    await recordAtmApplication({
      employeeId,
      completedBy: req.user.id,
    });

    logActivity(req, 'Recorded ATM application', 'onboarding', employeeId);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: { employeeId, updated: true },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route PATCH /api/onboarding/:employeeId/step/hr-orientation/sub-item
 * @desc Admin/HR records HR orientation sub-item progress
 */
export const completeHROrientationSubItemController = async (req, res, next) => {
  try {
    const { employeeId } = req.params;
    const { item } = req.body;

    if (!item) {
      return res.status(400).json({ error: 'item is required' });
    }

    const result = await completeHROrientationSubItem({
      employeeId,
      item,
      completedBy: req.user.id,
    });

    logActivity(req, `Completed HR orientation sub-item: ${item}`, 'onboarding', employeeId);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route POST /api/onboarding/survey/30-day
 * @desc Employee submit 30-day feedback survey
 */
export const submit30DaySurveyController = async (req, res, next) => {
  try {
    const { rating, responses } = req.body;

    const survey = await submit30DaySurvey(req.user.id, { rating, responses });

    logActivity(req, 'Submitted 30-day survey', 'onboarding', req.user.id);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: survey,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route POST /api/onboarding/survey/90-day
 * @desc Employee submit 90-day feedback survey
 */
export const submit90DaySurveyController = async (req, res, next) => {
  try {
    const { rating, responses } = req.body;

    const survey = await submit90DaySurvey(req.user.id, { rating, responses });

    logActivity(req, 'Submitted 90-day survey', 'onboarding', req.user.id);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: survey,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route POST /api/onboarding/survey/120-day
 * @desc Employee submit 120-day feedback survey
 */
export const submit120DaySurveyController = async (req, res, next) => {
  try {
    const { rating, responses } = req.body;

    const survey = await submit120DaySurvey(req.user.id, { rating, responses });

    logActivity(req, 'Submitted 120-day survey', 'onboarding', req.user.id);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: survey,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route PATCH /api/onboarding/:employeeId/pip/resolve
 * @desc Admin/HR resolve PIP: pass → continue PE schedule, fail → terminate
 */
export const resolvePIPController = async (req, res, next) => {
  try {
    const { employeeId } = req.params;
    const { outcome } = req.body;

    if (!outcome || !['pass', 'fail'].includes(outcome)) {
      return res.status(400).json({ error: 'outcome must be pass or fail' });
    }

    const updated = await resolvePIP(employeeId, outcome, req.user.id);

    logActivity(req, `PIP resolved (${outcome}) for ${employeeId}`, 'onboarding', employeeId);

    invalidateOnboardingCache();

    return res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route GET /api/onboarding/pips/active
 * @desc Admin/HR list all employees with an active PIP (pip.active === true)
 */
export const getActivePIPsController = async (req, res, next) => {
  try {
    const pips = await getActivePIPs();
    return res.status(200).json({
      success: true,
      data: pips,
    });
  } catch (error) {
    return next(error);
  }
};
