import { getSettings, updateSettings } from './settings.service.js';
import { logActivity } from '../../middleware/activityLogger.js';

/**
 * @route GET /api/settings
 * @access Admin/Super-admin/HR
 */
export const getSettingsController = async (req, res, next) => {
  try {
    const settings = await getSettings();

    logActivity(
      req,
      'Settings viewed',
      'settings',
      settings?._id ?? null
    );

    res.status(200).json({
      success: true,
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route PATCH /api/settings
 * @access Admin/Super-admin/HR
 */
export const updateSettingsController = async (req, res, next) => {
  try {
    const settings = await updateSettings(req.body, req.user.id);

    logActivity(
      req,
      `Settings updated by ${req.user?.email ?? req.user?.id}`,
      'settings',
      settings?._id ?? null
    );

    res.status(200).json({
      success: true,
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};
