import express from 'express';
import { verifyToken, requireRole } from '../../middleware/auth.js';
import { logActivity } from '../../middleware/activityLogger.js';
import {
  getDashboardStats,
  getATSReport,
  getHeadcountReport,
  getEmployeeStatusReport,
  getTrainingReport,
  getATSTrend,
  getHiringTrend,
  getTrainingCompletionTrend,
  getCustomReportData,
  getPESOReportData,
  getGlobalKpi,
} from './reports.service.js';
import ExcelJS from 'exceljs';
import {
  createOshaReport,
  createIncidentReport,
  exportCSV,
  exportPDF,
  getDashboardStatsController,
  getHiringVelocityMetricsController,
} from './reports.controller.js';

const router = express.Router();

router.get(
  '/global-kpi',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const data = await getGlobalKpi();
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
);
// Hiring velocity metrics
router.get(
  '/hiring-velocity',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getHiringVelocityMetricsController
);


// Dashboard stats (existing)
router.get(
  '/dashboard',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  getDashboardStatsController
);

// ATS Report
router.get(
  '/ats',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { dateFrom, dateTo, department } = req.query;
      const data = await getATSReport({ dateFrom, dateTo, department });
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Headcount Report
router.get(
  '/headcount',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { dateFrom, dateTo, department } = req.query;
      const data = await getHeadcountReport({ dateFrom, dateTo, department });
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Employee Status Report
router.get(
  '/employees',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { dateFrom, dateTo, department } = req.query;
      const data = await getEmployeeStatusReport({ dateFrom, dateTo, department });
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Training Report
router.get(
  '/training',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { dateFrom, dateTo, department } = req.query;
      const data = await getTrainingReport({ dateFrom, dateTo, department });
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/trends/ats',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { dateFrom, dateTo, department } = req.query;
      const data = await getATSTrend({ dateFrom, dateTo, department });
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/trends/hiring',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { dateFrom, dateTo, department } = req.query;
      const data = await getHiringTrend({ dateFrom, dateTo, department });
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/trends/training',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { dateFrom, dateTo, department } = req.query;
      const data = await getTrainingCompletionTrend({ dateFrom, dateTo, department });
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Export as CSV
router.get(
  '/export/csv',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  exportCSV
);

// Export as PDF
router.get(
  '/export/pdf',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  exportPDF
);

// Contact HR reports (existing)
router.post('/osha', verifyToken, createOshaReport);
router.post('/incident', verifyToken, createIncidentReport);

// Custom Report - get data
router.post(
  '/custom',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { fields = [], filters = {} } = req.body;
      if (!fields.length) {
        return res.status(400).json({ error: 'At least one field is required' });
      }
      const data = await getCustomReportData(fields, filters);
      logActivity(
        req,
        `Custom report generated: ${fields?.length ?? 0} fields selected`,
        'report',
        null
      );
      return res.status(200).json({ success: true, data });
    } catch (error) {
      return next(error);
    }
  }
);

// PESO Report - get data
router.get(
  '/peso',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const data = await getPESOReportData(req.query);
      return res.status(200).json({ success: true, data });
    } catch (error) {
      return next(error);
    }
  }
);

// Custom Report - export
router.post(
  '/custom/export/:format',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { format } = req.params;
      const { fields = [], filters = {}, reportName = 'Custom Report' } = req.body;

      if (!fields.length) {
        return res.status(400).json({ error: 'At least one field is required' });
      }

      if (!['csv', 'xlsx', 'pdf'].includes(format)) {
        return res.status(400).json({ error: 'Format must be csv, xlsx, or pdf' });
      }

      const data = await getCustomReportData(fields, filters);
      const date = new Date().toISOString().split('T')[0];
      const filename = `${reportName.replace(/\s+/g, '-')}-${date}`;

      if (format === 'csv') {
        const header = fields.join(',');
        const rows = data.map((row) => fields.map((f) => `"${(row[f] || '').replace(/"/g, '""')}"`).join(','));
        const csv = [header, ...rows].join('\n');
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
        return res.status(200).send(csv);
      }

      if (format === 'xlsx') {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet(reportName);
        const headerRow = worksheet.addRow(['No.', ...fields]);
        
        // Format header row with styling
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF185FA5' } };
        headerRow.alignment = { horizontal: 'center', vertical: 'center', wrapText: true };
        headerRow.height = 25;
        
        // Add borders to header
        headerRow.eachCell({ inclusive: true }, (cell) => {
          cell.border = {
            top: { style: 'thin', color: { argb: 'FF000000' } },
            left: { style: 'thin', color: { argb: 'FF000000' } },
            bottom: { style: 'thin', color: { argb: 'FF000000' } },
            right: { style: 'thin', color: { argb: 'FF000000' } },
          };
        });
        
        // Add data rows with formatting
        data.forEach((row, idx) => {
          const dataRow = worksheet.addRow([idx + 1, ...fields.map((f) => row[f] || '-')]);
          dataRow.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
          dataRow.height = 20;
          
          // Alternating row colors
          const bgColor = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF5F5F5';
          dataRow.eachCell({ inclusive: true }, (cell) => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFCCCCCC' } },
              left: { style: 'thin', color: { argb: 'FFCCCCCC' } },
              bottom: { style: 'thin', color: { argb: 'FFCCCCCC' } },
              right: { style: 'thin', color: { argb: 'FFCCCCCC' } },
            };
          });
        });
        
        // Set column widths
        worksheet.columns = [
          { header: 'No.', key: 'No.', width: 5 },
          ...fields.map((field) => ({
            header: field,
            key: field,
            width: Math.min(Math.max(field.length + 2, 12), 30),
          })),
        ];
        
        // Freeze header row
        worksheet.views = [{ state: 'frozen', ySplit: 1 }];
        
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
        await workbook.xlsx.write(res);
        logActivity(
          req,
          `Custom report exported as ${format}: ${reportName}`,
          'report',
          null
        );
        return res.end();
      }

      if (format === 'pdf') {
        const PDFDocument = (await import('pdfkit')).default;
        const doc = new PDFDocument({ margin: 20, size: 'A4', layout: 'landscape' });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
        doc.pipe(res);
        
        // Title and metadata
        doc.fontSize(16).font('Helvetica-Bold').text(reportName, { align: 'center' });
        doc.fontSize(9).font('Helvetica').text(`Generated: ${new Date().toLocaleDateString()}`, { align: 'center' });
        doc.moveDown(0.3);
        
        // Create a simple table layout
        const pageWidth = doc.page.width - 40;
        const colCount = Math.min(fields.length + 1, 10); // Limit to 10 columns for readability
        const colWidth = pageWidth / colCount;
        const rowHeight = 16;
        let yPosition = doc.y;
        
        // Draw header row
        doc.rect(20, yPosition, pageWidth, rowHeight).fillAndStroke('#185FA5');
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);
        
        const headerCells = ['No.', ...fields.slice(0, colCount - 1)];
        let xPosition = 22;
        headerCells.forEach((header) => {
          doc.text(header.substring(0, 15), xPosition, yPosition + 3, { width: colWidth - 4, ellipsis: true });
          xPosition += colWidth;
        });
        
        yPosition += rowHeight;
        
        // Draw data rows
        data.forEach((row, rowIdx) => {
          if (yPosition > doc.page.height - 50) {
            doc.addPage();
            yPosition = 20;
          }
          
          const isEvenRow = rowIdx % 2 === 0;
          doc.rect(20, yPosition, pageWidth, rowHeight).fill(isEvenRow ? '#FFFFFF' : '#F5F5F5');
          doc.stroke('#CCCCCC');
          
          doc.fillColor('#000000').font('Helvetica').fontSize(7);
          xPosition = 22;
          
          // No. column
          doc.text(String(rowIdx + 1), xPosition, yPosition + 3, { width: colWidth - 4, ellipsis: true });
          xPosition += colWidth;
          
          // Data columns
          fields.slice(0, colCount - 1).forEach((field) => {
            const cellValue = String(row[field] || '-').substring(0, 20);
            doc.text(cellValue, xPosition, yPosition + 3, { width: colWidth - 4, ellipsis: true });
            xPosition += colWidth;
          });
          
          yPosition += rowHeight;
        });
        
        doc.end();
      }

      return undefined;
    } catch (error) {
      return next(error);
    }
  }
);

// PESO Report - export
router.post(
  '/peso/export/:format',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { format } = req.params;
      const filters = req.body?.filters || {};

      const PESO_FIELDS = [
        'Full Name', 'Date of Birth', 'Sex', 'Address', 'Civil Status',
        'SSS', 'PhilHealth', 'TIN', 'Pag-IBIG', 'Position',
        'Date of Employment', 'Department',
      ];

      const data = await getCustomReportData(PESO_FIELDS, filters);
      const date = new Date().toISOString().split('T')[0];
      const filename = `PESO-Report-${date}`;

      if (format === 'csv') {
        const header = PESO_FIELDS.join(',');
        const rows = data.map((row) => PESO_FIELDS.map((f) => `"${(row[f] || '').replace(/"/g, '""')}"`).join(','));
        const csv = [header, ...rows].join('\n');
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
        return res.status(200).send(csv);
      }

      if (format === 'xlsx') {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('PESO Report');
        const headerRow = worksheet.addRow(['No.', ...PESO_FIELDS]);
        
        // Format header row
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF185FA5' } };
        headerRow.alignment = { horizontal: 'center', vertical: 'center', wrapText: true };
        headerRow.height = 25;
        
        // Add borders to header
        headerRow.eachCell({ inclusive: true }, (cell) => {
          cell.border = {
            top: { style: 'thin', color: { argb: 'FF000000' } },
            left: { style: 'thin', color: { argb: 'FF000000' } },
            bottom: { style: 'thin', color: { argb: 'FF000000' } },
            right: { style: 'thin', color: { argb: 'FF000000' } },
          };
        });
        
        // Add data rows with formatting
        data.forEach((row, idx) => {
          const dataRow = worksheet.addRow([idx + 1, ...PESO_FIELDS.map((f) => row[f] || '-')]);
          dataRow.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
          dataRow.height = 20;
          
          // Alternating row colors
          const bgColor = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF5F5F5';
          dataRow.eachCell({ inclusive: true }, (cell) => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFCCCCCC' } },
              left: { style: 'thin', color: { argb: 'FFCCCCCC' } },
              bottom: { style: 'thin', color: { argb: 'FFCCCCCC' } },
              right: { style: 'thin', color: { argb: 'FFCCCCCC' } },
            };
          });
        });
        
        // Set column widths
        worksheet.columns = [
          { header: 'No.', key: 'No.', width: 5 },
          ...PESO_FIELDS.map((field) => ({
            header: field,
            key: field,
            width: Math.min(Math.max(field.length + 2, 12), 25),
          })),
        ];
        
        // Freeze header row
        worksheet.views = [{ state: 'frozen', ySplit: 1 }];
        
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
        await workbook.xlsx.write(res);
        return res.end();
      }

      if (format === 'pdf') {
        const PDFDocument = (await import('pdfkit')).default;
        const doc = new PDFDocument({ margin: 20, size: 'A4', layout: 'landscape' });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
        doc.pipe(res);
        
        // Title and metadata
        doc.fontSize(16).font('Helvetica-Bold').text('PESO Report', { align: 'center' });
        doc.fontSize(9).font('Helvetica').text(`Generated: ${new Date().toLocaleDateString()}`, { align: 'center' });
        doc.moveDown(0.3);
        
        // Create table layout
        const pageWidth = doc.page.width - 40;
        const colCount = Math.min(PESO_FIELDS.length + 1, 9);
        const colWidth = pageWidth / colCount;
        const rowHeight = 16;
        let yPosition = doc.y;
        
        // Draw header row
        doc.rect(20, yPosition, pageWidth, rowHeight).fillAndStroke('#185FA5');
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);
        
        const headerCells = ['No.', ...PESO_FIELDS.slice(0, colCount - 1)];
        let xPosition = 22;
        headerCells.forEach((header) => {
          doc.text(header.substring(0, 15), xPosition, yPosition + 3, { width: colWidth - 4, ellipsis: true });
          xPosition += colWidth;
        });
        
        yPosition += rowHeight;
        
        // Draw data rows
        data.forEach((row, rowIdx) => {
          if (yPosition > doc.page.height - 50) {
            doc.addPage();
            yPosition = 20;
          }
          
          const isEvenRow = rowIdx % 2 === 0;
          doc.rect(20, yPosition, pageWidth, rowHeight).fill(isEvenRow ? '#FFFFFF' : '#F5F5F5');
          doc.stroke('#CCCCCC');
          
          doc.fillColor('#000000').font('Helvetica').fontSize(7);
          xPosition = 22;
          
          doc.text(String(rowIdx + 1), xPosition, yPosition + 3, { width: colWidth - 4, ellipsis: true });
          xPosition += colWidth;
          
          PESO_FIELDS.slice(0, colCount - 1).forEach((field) => {
            const cellValue = String(row[field] || '-').substring(0, 20);
            doc.text(cellValue, xPosition, yPosition + 3, { width: colWidth - 4, ellipsis: true });
            xPosition += colWidth;
          });
          
          yPosition += rowHeight;
        });
        
        doc.end();
      }

      return undefined;
    } catch (error) {
      return next(error);
    }
  }
);

export default router;

