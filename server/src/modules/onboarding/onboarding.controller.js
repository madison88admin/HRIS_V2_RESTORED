import {
  getOnboardingOverview,
  getOnboardingSummary,
  updateOnboardingChecklistItem,
} from './onboarding.service.js';
import { logActivity } from '../../middleware/activityLogger.js';

/**
 * @route GET /api/onboarding
 * @desc Admin/HR onboarding visibility list with filters and pagination
 */
export const getOnboardingOverviewController = async (req, res, next) => {
  try {
    const result = await getOnboardingOverview(req.query);

    logActivity(req, 'Viewed onboarding overview', 'onboarding', null);

    return res.status(200).json({
      success: true,
      data: result.employees,
      total: result.total,
      page: result.page,
      totalPages: result.totalPages,
    });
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
    const summary = await getOnboardingSummary(req.query);

    logActivity(req, 'Viewed onboarding summary', 'onboarding', null);

    return res.status(200).json({
      success: true,
      data: summary,
    });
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
      actorId: req.user?.id,
    });

    logActivity(
      req,
      `Onboarding checklist item updated (${key} -> ${status})`,
      'onboarding',
      employeeId
    );

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};
