import express from 'express'
import administrativeCloseoutRouter from './administrativeCloseout.routes.js'
import PerformanceEvaluation from './performanceEvaluation.model.js'
import { verifyToken, requireRole } from '../../middleware/auth.js'
import {
  createPEController,
  selfRatingController,
  supervisorRatingController,
  evaluator2RatingController,
  evaluator3RatingController,
  agreeEvaluator2RatingController,
  agreeEvaluator3RatingController,
  requestDiscussionController,
  requestDeliberationDiscussionController,
  startDeliberationController,
  bulkStartDeliberationController,
  countEligibleForBulkDeliberationController,
  markDeliberationDiscussionDoneController,
  confirmDeliberationController,
  acknowledgeDeliberationController,
  deliberationListController,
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
  updateEvaluator2Controller,
  updateEvaluator1Controller,
  updateEvaluator3Controller,
  saveDraftController,
  deletePEController,
  administrativeScoreCorrectionController,
  listAdministrativeScoreCorrectionsController,
  rollbackAdministrativeScoreCorrectionController,
} from './performance.controller.js'
import { downloadPeTemplateController } from './add_template_route.js'
import {
  requireEvaluatorAccess,
  requireAnyAssignedEvaluator,
  requireDiscussionRole,
} from './performance.middleware.js'

const router = express.Router()

router.use('/administrative-closeouts', administrativeCloseoutRouter)

// Explicit HR-only route for correcting a closed PE. It is deliberately
// declared before the generic mutation guard and never reopens the PE.
router.patch(
  '/:id/administrative-score-correction',
  verifyToken,
  requireRole(['hr', 'super-admin']),
  administrativeScoreCorrectionController
)
router.get(
  '/:id/administrative-score-corrections',
  verifyToken,
  requireRole(['hr', 'super-admin']),
  listAdministrativeScoreCorrectionsController
)
router.post(
  '/:id/administrative-score-corrections/:correctionId/rollback',
  verifyToken,
  requireRole(['hr', 'super-admin']),
  rollbackAdministrativeScoreCorrectionController
)

// Existing PE mutation handlers must never mutate an administrative closure.
router.use('/:id', verifyToken, async (req, res, next) => {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) || !/^[a-f0-9]{24}$/i.test(req.params.id)) return next()
  try {
    const closed = await PerformanceEvaluation.exists({ _id: req.params.id, status: 'administratively-closed' })
    if (closed) return res.status(409).json({ message: 'Administratively closed: use the audited HR rollback workflow' })
    next()
  } catch (err) { next(err) }
})

// Non-parameterized routes must come FIRST for proper Express matching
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

router.get(
  '/deliberation',
  verifyToken,
  deliberationListController
)

// Root collection routes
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

// Parameterized routes with specific sub-paths (must come before generic /:id route)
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
  '/:id/draft',
  verifyToken,
  saveDraftController
)

router.patch(
  '/:id/supervisor-rating',
  verifyToken,
  supervisorRatingController
)

router.patch(
  '/:id/evaluator1',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateEvaluator1Controller
)

router.patch(
  '/:id/evaluator2',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateEvaluator2Controller
)

router.patch(
  '/:id/evaluator3',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateEvaluator3Controller
)

router.patch(
  '/:id/evaluator2-rating',
  verifyToken,
  requireEvaluatorAccess('evaluator2Id'),
  evaluator2RatingController
)

router.patch(
  '/:id/evaluator2-rating/agree',
  verifyToken,
  requireEvaluatorAccess('evaluator2Id'),
  agreeEvaluator2RatingController
)

router.patch(
  '/:id/evaluator3-rating',
  verifyToken,
  requireEvaluatorAccess('evaluator3Id'),
  evaluator3RatingController
)

router.patch(
  '/:id/evaluator3-rating/agree',
  verifyToken,
  requireEvaluatorAccess('evaluator3Id'),
  agreeEvaluator3RatingController
)

router.patch(
  '/:id/request-discussion',
  verifyToken,
  requestDiscussionController
)

router.patch(
  '/:id/deliberation/request-discussion',
  verifyToken,
  requestDeliberationDiscussionController
)

router.post(
  '/:id/start-deliberation',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  startDeliberationController
)

router.post(
  '/bulk-start-deliberation',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  bulkStartDeliberationController
)

router.get(
  '/bulk-deliberation-count',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  countEligibleForBulkDeliberationController
)

router.patch(
  '/:id/deliberation/discussion-done',
  verifyToken,
  markDeliberationDiscussionDoneController
)

router.patch(
  '/:id/deliberation',
  verifyToken,
  requireAnyAssignedEvaluator,
  confirmDeliberationController
)

router.patch(
  '/:id/deliberation/acknowledge',
  verifyToken,
  acknowledgeDeliberationController
)

router.patch(
  '/:id/schedule-discussion',
  verifyToken,
  requireDiscussionRole,
  scheduleDiscussionController
)

router.patch(
  '/:id/discussion-done',
  verifyToken,
  discussionDoneController
)

router.patch(
  '/:id/disposition',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateDispositionController
)

router.delete(
  '/:id',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  deletePEController
)

// Blank PE form template download
router.get(
  '/template/download',
  verifyToken,
  downloadPeTemplateController
)

// Generic parameterized route (must be last)
router.get(
  '/:id',
  verifyToken,
  getPEController
)

export default router
