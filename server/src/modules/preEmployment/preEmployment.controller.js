import { logActivity } from '../../middleware/activityLogger.js';
import { getCache, setCache, clearCache } from '../../utils/cache.js';
import {
  getMyChecklist,
  submitChecklistItem,
  getAllChecklists,
  reviewChecklistItem,
} from './preEmployment.service.js';

export const getMyPreEmploymentController = async (req, res, next) => {
  try {
    const record = await getMyChecklist(req.user.id);
    res.status(200).json({ success: true, data: record });
  } catch (error) {
    next(error);
  }
};

export const submitPreEmploymentItemController = async (req, res, next) => {
  try {
    const { itemKey } = req.params;
    const { documentUrl, originalName } = req.body;
    const record = await submitChecklistItem(req.user.id, itemKey, {
      documentUrl,
      originalName,
    });

    clearCache('pre-employment:list');

    logActivity(req, `Pre-employment document submitted: ${itemKey} - ${originalName}`, 'pre-employment', req.user.id);

    res.status(200).json({ success: true, data: record });
  } catch (error) {
    next(error);
  }
};

export const getAllPreEmploymentController = async (req, res, next) => {
  try {
    const cached = getCache('pre-employment:list');
    if (cached) return res.status(200).json(cached);

    const records = await getAllChecklists();
    const responseData = { success: true, data: records };
    setCache('pre-employment:list', responseData, 60);
    res.status(200).json(responseData);
  } catch (error) {
    next(error);
  }
};

export const reviewPreEmploymentItemController = async (req, res, next) => {
  try {
    const { id, itemKey } = req.params;
    const { status, adminNote } = req.body;
    const record = await reviewChecklistItem(id, itemKey, { status, adminNote, reviewer: req.user });
    clearCache('pre-employment:list');
    logActivity(req, `Pre-employment document reviewed: ${itemKey} - ${status}`, 'pre-employment', id);

    if (record.overallStatus === 'approved') {
      logActivity(req, `Pre-employment overall status approved`, 'pre-employment', id);
    }

    res.status(200).json({ success: true, data: record });
  } catch (error) {
    next(error);
  }
};
