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

const REPORT_COLORS = {
  header: 'FF12304B',
  headerBorder: 'FF0B2033',
  accent: 'FF2B9BC0',
  rowEven: 'FFF8FAFC',
  rowOdd: 'FFFFFFFF',
  border: 'FFD1D5DB',
};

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

// Export as XLSX (styled) - supports ats, headcount, employees, training
router.get(
  '/export/xlsx',
  verifyToken,
  requireRole(['admin', 'super-admin', 'hr']),
  async (req, res, next) => {
    try {
      const { type, dateFrom, dateTo, department } = req.query;
      const filters = { dateFrom, dateTo, department };

      if (!type || !['ats', 'headcount', 'employees', 'training'].includes(type)) {
        return res.status(400).json({ error: 'Invalid report type. Must be: ats, headcount, employees, or training' });
      }

      let rows = [];
      let headers = [];
      switch (type) {
        case 'ats': {
          const { getATSReport } = await import('./reports.service.js');
          const atsData = await getATSReport(filters);
          headers = ['Stage', 'Count'];
          const stages = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];
          rows = stages.map((s) => ({
            c0: s,
            c1: atsData.funnelStages[s] || 0,
          }));
          break;
        }
        case 'headcount': {
          const { getHeadcountReport } = await import('./reports.service.js');
          const hcData = await getHeadcountReport(filters);
          headers = ['Department', 'Total', 'Active', 'Inactive'];
          rows = (hcData.byDepartment || []).map((d) => ({
            c0: d.department,
            c1: d.total,
            c2: d.active,
            c3: d.inactive,
          }));
          break;
        }
        case 'employees': {
          const { getEmployeeStatusReport } = await import('./reports.service.js');
          const empData = await getEmployeeStatusReport(filters);
          headers = ['Name', 'Department', 'Position', 'Status', 'Start Date'];
          rows = (empData.employees || []).map((e) => ({
            c0: e.name,
            c1: e.department,
            c2: e.position,
            c3: e.status,
            c4: e.startDate,
          }));
          break;
        }
        case 'training': {
          const { getTrainingReport } = await import('./reports.service.js');
          const trData = await getTrainingReport(filters);
          headers = ['Employee', 'Course', 'Status', 'Completed', 'Expires'];
          rows = (trData.assignments || []).map((t) => ({
            c0: t.employeeName,
            c1: t.trainingName,
            c2: t.status,
            c3: t.completionDate,
            c4: t.expiryDate,
          }));
          break;
        }
        default:
          return res.status(400).json({ error: 'Invalid report type' });
      }

      const workbook = new ExcelJS.Workbook();
      const sheetName = (type || 'Report').toString().slice(0, 31);
      const worksheet = workbook.addWorksheet(sheetName, {
        views: [{ state: 'frozen', ySplit: 1 }],
      });

      worksheet.columns = headers.map((h, i) => ({
        header: h,
        key: `c${i}`,
        width: Math.min(Math.max(h.length + 6, 12), 36),
      }));

      // Header
      const headerRow = worksheet.addRow(headers);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: REPORT_COLORS.header } };
      headerRow.alignment = { horizontal: 'center', vertical: 'center' };
      headerRow.eachCell({ inclusive: true }, (cell) => {
        cell.border = {
          top: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
          left: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
          bottom: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
          right: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
        };
      });

      // Data rows
      rows.forEach((r, rowIdx) => {
        const dataRow = worksheet.addRow(r);
        dataRow.eachCell({ inclusive: true }, (cell) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowIdx % 2 === 0 ? REPORT_COLORS.rowOdd : REPORT_COLORS.rowEven } };
          cell.border = {
            top: { style: 'thin', color: { argb: REPORT_COLORS.border } },
            left: { style: 'thin', color: { argb: REPORT_COLORS.border } },
            bottom: { style: 'thin', color: { argb: REPORT_COLORS.border } },
            right: { style: 'thin', color: { argb: REPORT_COLORS.border } },
          };
        });
      });

      const date = new Date().toISOString().split('T')[0];
      const filename = `${type}-report-${date}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      await workbook.xlsx.write(res);
      return res.end();
    } catch (error) {
      return next(error);
    }
  }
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
        // Sanitize worksheet name: Excel limits sheet names to 31 chars and disallows [: \\ / ? * [ ]]
        const safeSheetName = String(reportName || 'Report').replace(/[:\\\/\?\*\[\]]/g, '').slice(0, 31) || 'Report';
        const worksheet = workbook.addWorksheet(safeSheetName);
        const headerRow = worksheet.addRow(['No.', ...fields]);
        
        // Format header row with styling
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: REPORT_COLORS.header } };
        headerRow.alignment = { horizontal: 'center', vertical: 'center', wrapText: true };
        headerRow.height = 25;
        
        // Add borders to header
        headerRow.eachCell({ inclusive: true }, (cell) => {
          cell.border = {
            top: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
            left: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
            bottom: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
            right: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
          };
        });
        
        // Add data rows with formatting
        data.forEach((row, idx) => {
          const dataRow = worksheet.addRow([idx + 1, ...fields.map((f) => row[f] || '-')]);
          dataRow.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
          dataRow.height = 20;
          
          // Alternating row colors
          const bgColor = idx % 2 === 0 ? REPORT_COLORS.rowOdd : REPORT_COLORS.rowEven;
          dataRow.eachCell({ inclusive: true }, (cell) => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
            cell.border = {
              top: { style: 'thin', color: { argb: REPORT_COLORS.border } },
              left: { style: 'thin', color: { argb: REPORT_COLORS.border } },
              bottom: { style: 'thin', color: { argb: REPORT_COLORS.border } },
              right: { style: 'thin', color: { argb: REPORT_COLORS.border } },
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
        headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: REPORT_COLORS.header } };
        headerRow.alignment = { horizontal: 'center', vertical: 'center', wrapText: true };
        headerRow.height = 25;
        
        // Add borders to header
        headerRow.eachCell({ inclusive: true }, (cell) => {
          cell.border = {
            top: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
            left: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
            bottom: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
            right: { style: 'thin', color: { argb: REPORT_COLORS.headerBorder } },
          };
        });
        
        // Add data rows with formatting
        data.forEach((row, idx) => {
          const dataRow = worksheet.addRow([idx + 1, ...PESO_FIELDS.map((f) => row[f] || '-')]);
          dataRow.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
          dataRow.height = 20;
          
          // Alternating row colors
          const bgColor = idx % 2 === 0 ? REPORT_COLORS.rowOdd : REPORT_COLORS.rowEven;
          dataRow.eachCell({ inclusive: true }, (cell) => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
            cell.border = {
              top: { style: 'thin', color: { argb: REPORT_COLORS.border } },
              left: { style: 'thin', color: { argb: REPORT_COLORS.border } },
              bottom: { style: 'thin', color: { argb: REPORT_COLORS.border } },
              right: { style: 'thin', color: { argb: REPORT_COLORS.border } },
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

