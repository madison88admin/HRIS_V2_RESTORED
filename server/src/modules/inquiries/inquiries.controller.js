import {
  createInquiry,
  getInquiries,
  updateInquiryStatus,
} from './inquiries.service.js';
import { logActivity } from '../../middleware/activityLogger.js';

/**
 * @route POST /api/inquiries
 * @access Public
 * @body { name, email, subject, message }
 * @response { success, data }
 */
export const createInquiryController = async (req, res, next) => {
  try {
    const inquiry = await createInquiry(req.body);

    res.status(201).json({
      success: true,
      data: inquiry,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route GET /api/inquiries
 * @access Admin/Super-admin/HR
 * @query { page, limit, status }
 * @response { success, data, total, page, totalPages }
 */
export const getInquiriesController = async (req, res, next) => {
  try {
    const result = await getInquiries(req.query);

    logActivity(
      req,
      `Inquiries listed${req.query.status ? ` (status=${req.query.status})` : ''}`,
      'inquiry',
      null
    );

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @route PATCH /api/inquiries/:id
 * @access Admin/Super-admin/HR
 * @body { status }
 * @response { success, data }
 */
export const updateInquiryStatusController = async (req, res, next) => {
  try {
    const { status } = req.body;
    const updated = await updateInquiryStatus(req.params.id, status);

    logActivity(
      req,
      `Inquiry status updated: ${updated._id} -> ${updated.status}`,
      'inquiry',
      updated._id
    );

    res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
};
