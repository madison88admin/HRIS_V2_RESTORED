import { Router } from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import {
  getAllResourcesController,
  createResourceController,
  updateResourceController,
  archiveResourceController,
  deleteResourceController,
  downloadResourceController,
} from './resources.controller.js';

const router = Router();

// Get all resources (all authenticated users)
router.get('/', verifyToken, getAllResourcesController);

// Download resource file (authenticated users with access)
router.get('/download/:id', verifyToken, downloadResourceController);

// Create resource (admin/hr only)
router.post('/', verifyToken, requireRole('admin', 'super-admin', 'hr'), createResourceController);

// Update resource (admin/hr only)
router.patch('/:id', verifyToken, requireRole('admin', 'super-admin', 'hr'), updateResourceController);

// Archive resource (admin/hr only)
router.patch('/:id/archive', verifyToken, requireRole('admin', 'super-admin', 'hr'), archiveResourceController);

// Delete resource (admin/hr only)
router.delete('/:id', verifyToken, requireRole('admin', 'super-admin', 'hr'), deleteResourceController);

export default router;
