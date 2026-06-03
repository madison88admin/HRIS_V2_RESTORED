import express from 'express'
import { verifyToken, requireRole } from '../../middleware/auth.js'
import {
  createPEController,
  selfRatingController,
  supervisorRatingController,
  acknowledgePEController,
  updateDispositionController,
  scheduleDiscussionController,
  discussionDoneController,
  listPEController,
  myPEController,
  getPEController,
  exportPEPdfController,
  remindPEController,
  updateRemarksController,
  peNeedsCreateController,
  assignedPEController,
} from './performance.controller.js'


const router = express.Router()

router.get(
  '/assigned',
  verifyToken,
  assignedPEController
)

router.get(
  '/my',
  verifyToken,
  myPEController
)

router.get(
  '/needs-create',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  peNeedsCreateController
)

router.patch(
  '/:id/self-rating',
  verifyToken,
  selfRatingController
)

router.patch(
  '/:id/acknowledge',
  verifyToken,
  acknowledgePEController
)

router.get(
  '/:id/export',
  verifyToken,
  exportPEPdfController
)

router.get(
  '/',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  listPEController
)

router.post(
  '/',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  createPEController
)

router.get(
  '/needs-create',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  peNeedsCreateController
)

router.get(
  '/:id',
  verifyToken,
  getPEController
)

router.post(
  '/:id/remind',
  verifyToken,
  remindPEController
)

router.patch(
  '/:id/remarks',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateRemarksController
)

router.patch(
  '/:id/supervisor-rating',
  verifyToken,
  supervisorRatingController
)

router.patch(
  '/:id/schedule-discussion',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  scheduleDiscussionController
)

router.patch(
  '/:id/discussion-done',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  discussionDoneController
)

router.patch(
  '/:id/disposition',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateDispositionController
)

export default router
