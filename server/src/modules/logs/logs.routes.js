import express from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import { getLogsController, exportLogsController } from './logs.controller.js';

const router = express.Router();

router.use(verifyToken);
router.use(requireRole('admin', 'super-admin', 'hr'));

router.get('/', getLogsController);
router.get('/export/csv', exportLogsController);

export default router;
