import express from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  bulkImportController,
  bulkImportProgressController,
} from './bulk-import.controller.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Configure multer for CSV uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.resolve(__dirname, '../../uploads/temp');
    // Ensure directory exists
    fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, `bulk-import-${uniqueSuffix}.csv`);
  }
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'text/csv' || file.originalname.endsWith('.csv')) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV files are allowed'));
    }
  },
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  }
});

// All routes require admin/super-admin role
router.use(verifyToken);
router.use(requireRole(['admin', 'super-admin']));

// Bulk import endpoint with explicit multer error handling
router.post('/', (req, res, next) => {
  upload.single('csvFile')(req, res, (err) => {
    if (err) {
      // Multer file size/type errors are handled here
      // Map Multer errors to 400 Bad Request with clear message
      err.status = 400;
      err.message = err.message || 'File upload failed';
      return next(err);
    }
    return bulkImportController(req, res, next);
  });
});

// Progress check endpoint
router.get('/progress/:jobId', bulkImportProgressController);

export default router;