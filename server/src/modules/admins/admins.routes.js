import express from 'express';
import {
  getEvaluatorsController,
  getAdminsController,
  createAdminController,
  updateAdminController,
  setAdminStatusController,
  promoteUserController,
  searchEmployeesController,
} from './admins.controller.js';
import { verifyToken } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/auth.js';

const router = express.Router();

// All routes require super-admin role
router.use(verifyToken);

// GET /api/admins/evaluators
// Returns list of admin/hr/super-admin users for PE evaluator dropdown
// Accessible by all authenticated users (not super-admin only)
router.get(
  '/evaluators',
  requireRole(['admin', 'super-admin', 'hr']),
  getEvaluatorsController
)

router.use(requireRole('super-admin'));

// GET /api/admins
router.get('/', getAdminsController);

// POST /api/admins
router.post('/', createAdminController);

// PATCH /api/admins/:id
router.patch('/:id', updateAdminController);

// PATCH /api/admins/:id/status
router.patch('/:id/status', setAdminStatusController);

// GET /api/admins/users/employees/search (must come before dynamic :userId routes)
router.get('/users/employees/search', searchEmployeesController);

// PUT /api/admins/users/:userId/promote
router.put('/users/:userId/promote', promoteUserController);

export default router;
