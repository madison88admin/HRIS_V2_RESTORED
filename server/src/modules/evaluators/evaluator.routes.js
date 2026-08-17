import express from 'express'
import { verifyToken, requireRole } from '../../middleware/auth.js'
import {
  getEvaluatorsController,
  getEmployeeEvaluatorAssignmentController,
  addEvaluatorController,
  removeEvaluatorController,
  updateEvaluatorAssignmentController,
  updateEvaluatorLeadershipController,
} from './evaluator.controller.js'

const router = express.Router()

// GET /api/evaluators — List all evaluators
router.get(
  '/',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getEvaluatorsController
)

// POST /api/evaluators — Add employee as evaluator
router.post(
  '/',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  addEvaluatorController
)

// GET /api/evaluators/employee/:employeeId — Get assignments for specific employee
router.get(
  '/employee/:employeeId',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getEmployeeEvaluatorAssignmentController
)

// PATCH /api/evaluators/:userId/leadership — Set leadership-role override (true/false/null)
router.patch(
  '/:userId/leadership',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateEvaluatorLeadershipController
)

// PATCH /api/evaluators/:userId — Update slot assignment
router.patch(
  '/:userId',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  updateEvaluatorAssignmentController
)

// DELETE /api/evaluators/:userId — Remove evaluator status
router.delete(
  '/:userId',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  removeEvaluatorController
)

export default router
