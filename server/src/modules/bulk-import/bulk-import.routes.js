import express from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import { bulkImportLimiter } from '../../middleware/rateLimiter.js';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ExcelJS from 'exceljs';
import {
  bulkImportController,
  bulkImportProgressController,
} from './bulk-import.controller.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// GET /api/admin/bulk-import/template
// Protected: verifyToken + requireRole(['admin','super-admin','hr'])
router.get('/template', verifyToken, requireRole(['admin', 'super-admin', 'hr']), async (req, res, next) => {
  try {
    const columns = [
      {
        key: 'name',
        label: 'name',
        required: true,
        example: 'Jane Dela Cruz',
        note: 'Employee name.',
      },
      {
        key: 'companyEmail',
        label: 'companyEmail',
        required: true,
        example: 'jane.delacruz@madison88.com',
        note: 'Company email for login.',
      },
      {
        key: 'personalEmail',
        label: 'personalEmail',
        required: false,
        example: 'jane@gmail.com',
        note: 'Optional backup email.',
      },
      {
        key: 'hireDate',
        label: 'hireDate',
        required: true,
        example: '2023-06-01',
        note: 'Controls PE timing. Use YYYY-MM-DD format.',
      },
      {
        key: 'classification',
        label: 'classification',
        required: true,
        example: 'Regular',
        note: 'Affects PE access. Valid values: Regular, Probationary, Contractual, Fixed Term.',
      },
      {
        key: 'department',
        label: 'department',
        required: true,
        example: 'Engineering',
        note: 'Department name.',
      },
      {
        key: 'position',
        label: 'position',
        required: true,
        example: 'Developer',
        note: 'Job title.',
      },
      {
        key: 'activeFlag',
        label: 'activeFlag',
        required: true,
        example: 'yes',
        note: 'Use yes or no.',
      },
      {
        key: 'isEvaluator',
        label: 'isEvaluator',
        required: false,
        example: 'no',
        note: 'Use yes or no. Is this employee an evaluator?',
      },
    ];



    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Employees', {
      views: [{ state: 'frozen', ySplit: 2 }],
      properties: { defaultRowHeight: 18 },
    });

    sheet.columns = columns.map((column) => ({ header: column.label, key: column.label, width: column.label === 'companyEmail' ? 26 : 18 }));
    sheet.getColumn(4).numFmt = 'yyyy-mm-dd';
    sheet.getColumn(4).alignment = { horizontal: 'center' };

    const titleRow = sheet.insertRow(1, ['Employee Import Template']);
    titleRow.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
    titleRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A3A5C' } };
    sheet.mergeCells('A1:I1');

    const subtitleRow = sheet.insertRow(2, ['Download the template, complete the fields below, and delete the example rows before uploading.']);
    subtitleRow.font = { italic: true, size: 10, color: { argb: 'FF374151' } };
    sheet.mergeCells('A2:I2');

    sheet.addRows([
      ['Jane Dela Cruz', 'jane.delacruz@madison88.com', 'jane@gmail.com', '2023-06-01', 'Regular', 'Engineering', 'Developer', 'yes', 'no'],
      ['Mark Santos', 'mark.santos@madison88.com', 'mark@gmail.com', '2024-01-15', 'Probationary', 'HR', 'HR Assistant', 'no', 'no'],
    ]);

    sheet.getRow(3).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FF1F2937' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="madison88-employee-import-template.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    return next(err);
  }
});

// Configure multer for CSV/XLSX uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.resolve(__dirname, '../../uploads/temp');
    // Ensure directory exists
    fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `bulk-import-${uniqueSuffix}${ext}`);
  }
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const isCsv = file.mimetype === 'text/csv' || ext === '.csv';
    const isXlsx = file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || ext === '.xlsx';
    
    if (isCsv || isXlsx) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV and XLSX files are allowed'));
    }
  },
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  }
});

// All routes require at least admin/super-admin/HR
// HR is allowed to run bulk import, but still blocked from other admin-only actions.
router.use(verifyToken);
router.use(requireRole(['admin', 'super-admin', 'hr']));


// Bulk import endpoint with explicit multer error handling
router.post('/', bulkImportLimiter, (req, res, next) => {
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