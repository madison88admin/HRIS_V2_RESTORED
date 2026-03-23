import { Router } from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import {
  createInquiryController,
  getInquiriesController,
  updateInquiryStatusController,
} from './inquiries.controller.js';

const router = Router();

/**
 * @route POST /api/inquiries
 * @access Public
 * @body { name, email, subject, message }
 */
router.post('/', createInquiryController);

router.use(verifyToken);
router.use(requireRole('admin', 'super-admin', 'hr'));

/**
 * @route GET /api/inquiries
 * @access Admin/Super-admin/HR
 * @query { page, limit, status }
 */
router.get('/', getInquiriesController);

/**
 * @route PATCH /api/inquiries/:id
 * @access Admin/Super-admin/HR
 * @body { status }
 */
router.patch('/:id', updateInquiryStatusController);

export default router;
