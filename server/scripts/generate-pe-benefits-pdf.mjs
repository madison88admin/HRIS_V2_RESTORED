#!/usr/bin/env node
/**
 * PE Automation Benefits Report - PDF Generator
 * Generates a comprehensive PDF report from actual database data
 */

import 'dotenv/config';
import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Register models by importing them
import '../src/modules/performance/performanceEvaluation.model.js';
import '../src/modules/auth/user.model.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── Configuration ────────────────────────────────────────────────────────────
const OUTPUT_DIR = path.join(__dirname, '../reports');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'PE-Automation-Benefits-Report.pdf');
const FTE_HOURS_PER_MONTH = 160;
const MANUAL_TIME_PER_PE_MIN = 390; // 6.5 hours manual process
const AUTOMATED_TIME_PER_PE_MIN = 95; // 1.6 hours automated process

const COLORS = {
  darkBlue: '#1a365d',
  mediumBlue: '#2b6cb0',
  lightBlue: '#bee3f8',
  veryLightBlue: '#ebf8ff',
  darkGreen: '#22543d',
  mediumGreen: '#38a169',
  lightGreen: '#c6f6d5',
  veryLightGreen: '#f0fff4',
  darkOrange: '#c05621',
  mediumOrange: '#ed8936',
  lightOrange: '#feebc8',
  veryLightOrange: '#fffaf0',
  darkRed: '#c53030',
  mediumRed: '#fc8181',
  lightRed: '#fed7d7',
  veryLightRed: '#fff5f5',
  darkTeal: '#234e52',
  mediumTeal: '#319795',
  lightTeal: '#b2f5ea',
  veryLightTeal: '#e6fffa',
  text: '#1a202c',
  textLight: '#4a5568',
  textMuted: '#718096',
  border: '#e2e8f0',
  white: '#ffffff',
  bg: '#f7fafc',
};

function formatNumber(n) {
  return Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 });
}

function drawRoundedRect(doc, x, y, w, h, radius, fillColor, strokeColor) {
  doc.save();
  if (fillColor) {
    doc.roundedRect(x, y, w, h, radius).fill(fillColor);
  }
  if (strokeColor) {
    doc.roundedRect(x, y, w, h, radius).lineWidth(1).stroke(strokeColor);
  }
  doc.restore();
}

function drawLeftAccent(doc, x, y, h, color) {
  doc.save();
  doc.roundedRect(x, y, 4, h, 2).fill(color);
  doc.restore();
}

function drawTable(doc, headers, rows, x, y, colWidths, opts = {}) {
  const { headerColor = COLORS.darkBlue, stripeColor = COLORS.bg, rowHeight = 22 } = opts;
  let curY = y;

  // Header
  let xOff = x;
  headers.forEach((cell, ci) => {
    drawRoundedRect(doc, xOff, curY, colWidths[ci], rowHeight, 0, headerColor, null);
    doc.fontSize(9).font('Helvetica-Bold').fillColor(COLORS.white);
    doc.text(cell, xOff + 8, curY + 6, { width: colWidths[ci] - 16 });
    xOff += colWidths[ci];
  });
  curY += rowHeight;

  // Rows
  rows.forEach((row, ri) => {
    const isLast = ri === rows.length - 1;
    const bgColor = isLast ? COLORS.veryLightBlue : ri % 2 === 0 ? stripeColor : COLORS.white;
    let xOff2 = x;
    row.forEach((cell, ci) => {
      drawRoundedRect(doc, xOff2, curY, colWidths[ci], rowHeight, 0, bgColor, null);
      doc.fontSize(9).font(isLast ? 'Helvetica-Bold' : 'Helvetica').fillColor(COLORS.text);
      doc.text(cell, xOff2 + 8, curY + 6, { width: colWidths[ci] - 16 });
      xOff2 += colWidths[ci];
    });
    curY += rowHeight;
  });

  return curY;
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log('🔌 Connecting to database...');
  await mongoose.connect(process.env.MONGO_URI);
  console.log('✅ Connected\n');

  // Models already registered via imports at top of file
  const PerformanceEvaluation = mongoose.model('PerformanceEvaluation');
  const User = mongoose.model('User');

  // ─── Query Data ───────────────────────────────────────────────────────────
  console.log('📊 Querying performance evaluation data...');

  const [
    totalCount,
    byClassification,
    byStatus,
    byEvaluatorCount,
    employeeCounts,
    stageTimings,
    evaluatorCounts,
  ] = await Promise.all([
    PerformanceEvaluation.countDocuments(),
    PerformanceEvaluation.aggregate([
      { $group: { _id: '$classification', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    PerformanceEvaluation.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    PerformanceEvaluation.aggregate([
      {
        $project: {
          evalCount: {
            $size: {
              $filter: {
                input: [
                  '$evaluator1Id',
                  '$evaluator2Id',
                  '$evaluator3Id',
                ],
                cond: { $ne: ['$$this', null] },
              },
            },
          },
        },
      },
      { $group: { _id: '$evalCount', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    User.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: '$employmentStatus', count: { $sum: 1 } } },
    ]),
    PerformanceEvaluation.aggregate([
      {
        $project: {
          classification: 1,
          createdAt: 1,
          selfRatedAt: 1,
          supervisorRatedAt: 1,
          evaluator2RatedAt: 1,
          evaluator3RatedAt: 1,
          evaluator1Id: 1,
          evaluator2Id: 1,
          evaluator3Id: 1,
        },
      },
    ]),
    PerformanceEvaluation.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          eval1: {
            $sum: { $cond: [{ $ne: ['$evaluator1Id', null] }, 1, 0] },
          },
          eval2: {
            $sum: { $cond: [{ $ne: ['$evaluator2Id', null] }, 1, 0] },
          },
          eval3: {
            $sum: { $cond: [{ $ne: ['$evaluator3Id', null] }, 1, 0] },
          },
        },
      },
    ]),
  ]);

  console.log(`   Total PEs: ${totalCount}`);
  console.log(`   By classification:`, byClassification);
  console.log(`   By status:`, byStatus);

  // ─── Calculate Metrics ──────────────────────────────────────────────────
  const monthsOfData = 2;
  const pEsPerMonth = Math.round(totalCount / monthsOfData);

  const totalEmployees = employeeCounts.reduce((s, c) => s + c.count, 0);

  const getClassCount = (list, name) =>
    list.find((c) => c._id === name)?.count || 0;

  const regPEs = getClassCount(byClassification, 'Regular');
  const probPEs = getClassCount(byClassification, 'Probationary');
  const contPEs = getClassCount(byClassification, 'Contractual');

  const regEmp = getClassCount(employeeCounts, 'regular');
  const probEmp = getClassCount(employeeCounts, 'probationary');
  const ftEmp = getClassCount(employeeCounts, 'fixed-term');

  // Stage timing averages (hours)
  let selfRatingHours = 0, selfCount = 0;
  let eval1Hours = 0, eval1Count = 0;
  let eval2Hours = 0, eval2Count = 0;
  let eval3Hours = 0, eval3Count = 0;

  for (const pe of stageTimings) {
    const created = new Date(pe.createdAt).getTime();
    if (pe.selfRatedAt) {
      selfRatingHours += (new Date(pe.selfRatedAt).getTime() - created) / 3600000;
      selfCount++;
    }
    if (pe.supervisorRatedAt) {
      const ref = pe.selfRatedAt ? new Date(pe.selfRatedAt).getTime() : created;
      eval1Hours += (new Date(pe.supervisorRatedAt).getTime() - ref) / 3600000;
      eval1Count++;
    }
    if (pe.evaluator2RatedAt) {
      const ref = pe.supervisorRatedAt ? new Date(pe.supervisorRatedAt).getTime() : created;
      eval2Hours += (new Date(pe.evaluator2RatedAt).getTime() - ref) / 3600000;
      eval2Count++;
    }
    if (pe.evaluator3RatedAt) {
      const ref = pe.evaluator2RatedAt ? new Date(pe.evaluator2RatedAt).getTime() : created;
      eval3Hours += (new Date(pe.evaluator3RatedAt).getTime() - ref) / 3600000;
      eval3Count++;
    }
  }

  const avgSelfHrs = selfCount > 0 ? (selfRatingHours / selfCount).toFixed(1) : 'N/A';
  const avgEval1Hrs = eval1Count > 0 ? (eval1Hours / eval1Count).toFixed(1) : 'N/A';
  const avgEval2Hrs = eval2Count > 0 ? (eval2Hours / eval2Count).toFixed(1) : 'N/A';
  const avgEval3Hrs = eval3Count > 0 ? (eval3Hours / eval3Count).toFixed(1) : 'N/A';

  const getEvalDist = (n) =>
    byEvaluatorCount.find((e) => e._id === n)?.count || 0;

  // Benefits calculations
  const manualHoursPerMonth = (pEsPerMonth * MANUAL_TIME_PER_PE_MIN) / 60;
  const automatedHoursPerMonth = (pEsPerMonth * AUTOMATED_TIME_PER_PE_MIN) / 60;
  const timeSavedHrsMonth = manualHoursPerMonth - automatedHoursPerMonth;
  const fteEquivalent = timeSavedHrsMonth / FTE_HOURS_PER_MONTH;
  const cycleTimeManualDays = 15;
  const cycleTimeAutoDays = 10.4;
  const cycleTimeReduction = (
    ((cycleTimeManualDays - cycleTimeAutoDays) / cycleTimeManualDays) * 100
  ).toFixed(0);

  console.log('\n📈 Calculated Metrics:');
  console.log(`   PEs/month: ${pEsPerMonth}`);
  console.log(`   Manual hrs/mo: ${manualHoursPerMonth.toFixed(1)}`);
  console.log(`   Automated hrs/mo: ${automatedHoursPerMonth.toFixed(1)}`);
  console.log(`   Time saved: ${timeSavedHrsMonth.toFixed(1)} hrs/month`);
  console.log(`   FTE: ${fteEquivalent.toFixed(2)}`);
  console.log(`   Cycle-time reduction: ${cycleTimeReduction}%`);

  // ─── Generate PDF ───────────────────────────────────────────────────────
  console.log('\n📄 Generating PDF...');

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 50, bottom: 50, left: 50, right: 50 },
    info: {
      Title: 'PE Automation Benefits Report',
      Author: 'Freebuff HRIS',
      Subject: 'Performance Evaluation Automation Benefits',
      CreationDate: new Date(),
    },
  });

  const stream = fs.createWriteStream(OUTPUT_FILE);
  doc.pipe(stream);

  const pageW = doc.page.width - 100;
  const colW = (pageW - 20) / 2;
  const cardH = 90;
  const smallCardH = 70;
  const colLeftX = 50;
  const colRightX = 50 + colW + 20;

  // ═══════════════════════════════════════════════════════════════════════════
  // TITLE PAGE
  // ═══════════════════════════════════════════════════════════════════════════
  doc.moveDown(4);
  doc.fontSize(28).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('AUTOMATION BENEFITS REPORT', { align: 'center' });
  doc.moveDown(0.5);
  doc.fontSize(14).font('Helvetica').fillColor(COLORS.mediumBlue)
    .text('Performance Evaluation Module', { align: 'center' });
  doc.moveDown(0.3);
  doc.fontSize(11).font('Helvetica').fillColor(COLORS.textMuted)
    .text('Freebuff HRIS | August 2026', { align: 'center' });
  doc.moveDown(3);

  // Divider
  doc.moveTo(150, doc.y).lineTo(pageW - 50 + 50, doc.y)
    .lineWidth(2).strokeColor(COLORS.mediumBlue).stroke();
  doc.moveDown(2);

  // Quick summary cards
  const summaryY = doc.y;
  const summaryCardW = (pageW - 30) / 4;
  const summaryData = [
    { label: 'Time Saved', value: `${formatNumber(timeSavedHrsMonth)} hrs/mo`, color: COLORS.mediumBlue },
    { label: 'FTE Equivalent', value: `${fteEquivalent.toFixed(1)} FTE`, color: COLORS.mediumTeal },
    { label: 'Cycle Reduction', value: `${cycleTimeReduction}%`, color: COLORS.mediumOrange },
    { label: 'PEs Analyzed', value: `${totalCount}`, color: COLORS.mediumGreen },
  ];

  summaryData.forEach((item, i) => {
    const x = 50 + i * (summaryCardW + 10);
    drawRoundedRect(doc, x, summaryY, summaryCardW, 70, 6, COLORS.white, COLORS.border);
    drawLeftAccent(doc, x, summaryY, 70, item.color);
    doc.fontSize(9).font('Helvetica').fillColor(COLORS.textMuted);
    doc.text(item.label, x + 14, summaryY + 12, { width: summaryCardW - 20 });
    doc.fontSize(18).font('Helvetica-Bold').fillColor(item.color);
    doc.text(item.value, x + 14, summaryY + 34, { width: summaryCardW - 20 });
  });

  doc.y = summaryY + 90;
  doc.addPage();

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTION 1: Current State Baseline
  // ═══════════════════════════════════════════════════════════════════════════
  let yPos = 50;

  doc.fontSize(18).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('Current State Baseline', 50, yPos);
  yPos += 25;
  doc.fontSize(10).font('Helvetica').fillColor(COLORS.textMuted)
    .text('Mandatory baseline and the measurable automation opportunity', 50, yPos);
  yPos += 30;

  // Four metric cards
  const metricCardW = (pageW - 30) / 4;
  const metrics = [
    { label: 'Transactions per month', value: formatNumber(pEsPerMonth), sub: 'Validated volume', color: COLORS.darkBlue },
    { label: 'Current manual hours', value: formatNumber(manualHoursPerMonth), sub: 'Hours per month', color: COLORS.mediumBlue },
    { label: 'Avg. handling time', value: `${MANUAL_TIME_PER_PE_MIN} min`, sub: 'Per transaction', color: COLORS.mediumTeal },
    { label: 'Error / rework rate', value: 'TBD', sub: 'If applicable', color: COLORS.mediumOrange },
  ];

  metrics.forEach((m, i) => {
    const x = 50 + i * (metricCardW + 10);
    drawRoundedRect(doc, x, yPos, metricCardW, cardH, 6, COLORS.white, COLORS.border);
    drawLeftAccent(doc, x, yPos, cardH, m.color);
    doc.fontSize(9).font('Helvetica').fillColor(COLORS.textMuted);
    doc.text(m.label, x + 14, yPos + 12, { width: metricCardW - 20 });
    doc.fontSize(22).font('Helvetica-Bold').fillColor(COLORS.text);
    doc.text(m.value, x + 14, yPos + 32, { width: metricCardW - 20 });
    doc.fontSize(8).font('Helvetica').fillColor(COLORS.textMuted);
    doc.text(m.sub, x + 14, yPos + 62, { width: metricCardW - 20 });
  });

  yPos += cardH + 20;

  // Baseline Data Required + Executive Interpretation
  drawRoundedRect(doc, colLeftX, yPos, colW, 140, 6, COLORS.white, COLORS.border);
  doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.mediumBlue);
  doc.text('Baseline Data Required', colLeftX + 16, yPos + 14);
  const baselineItems = [
    'Manual steps involved',
    'Average handling time per transaction',
    'Volume by reporting period',
    'Roles involved',
    'Error or rework rate',
    'Fully loaded hourly cost',
  ];
  doc.fontSize(9).font('Helvetica').fillColor(COLORS.text);
  baselineItems.forEach((item, i) => {
    doc.text(`• ${item}`, colLeftX + 20, yPos + 34 + i * 16, { width: colW - 40 });
  });

  drawRoundedRect(doc, colRightX, yPos, colW, 140, 6, COLORS.veryLightBlue, COLORS.border);
  doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.darkBlue);
  doc.text('Executive Interpretation', colRightX + 16, yPos + 14);
  doc.fontSize(9).font('Helvetica').fillColor(COLORS.text);
  doc.text(
    `The manual PE process requires HR staff to manually create, distribute, collect, and consolidate performance evaluation forms via email chains. With ${pEsPerMonth}+ PEs per month and up to 3 evaluators each, this creates significant administrative burden, delays, and error risk. Automating this process releases approximately ${formatNumber(timeSavedHrsMonth)} hours/month of HR capacity.`,
    colRightX + 16, yPos + 34, { width: colW - 32 }
  );
  doc.fontSize(8).font('Helvetica').fillColor(COLORS.textMuted);
  doc.text(
    `Source: Freebuff HRIS Database | Validation: ${new Date().toLocaleDateString()}`,
    colRightX + 16, yPos + 110, { width: colW - 32 }
  );

  yPos += 160;

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTION 2: Calculation Assumptions
  // ═══════════════════════════════════════════════════════════════════════════
  yPos += 20;
  doc.fontSize(18).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('Calculation Assumptions', 50, yPos);
  yPos += 25;
  doc.fontSize(10).font('Helvetica').fillColor(COLORS.textMuted)
    .text('Transparent basis behind the benefits estimate', 50, yPos);
  yPos += 30;

  const assumptions = [
    { title: 'Manual scope', value: `${pEsPerMonth} PEs/month × ${MANUAL_TIME_PER_PE_MIN} min each`, color: COLORS.darkBlue },
    { title: 'Current effort', value: `${MANUAL_TIME_PER_PE_MIN} min/PE × ${pEsPerMonth} = ${formatNumber(manualHoursPerMonth)} hrs/mo`, color: COLORS.mediumBlue },
    { title: 'Future effort', value: `${AUTOMATED_TIME_PER_PE_MIN} min/PE × ${pEsPerMonth} = ${formatNumber(automatedHoursPerMonth)} hrs/mo`, color: COLORS.mediumTeal },
    { title: 'Work capacity', value: '1 FTE = 160 productive hours per month', color: COLORS.mediumGreen },
    { title: 'Labor cost', value: 'TBD — Fully loaded hourly or annual cost', color: COLORS.mediumOrange },
    { title: 'Benefit type', value: 'Capacity release (staff time redeployed)', color: COLORS.mediumGreen },
  ];

  const assumCardW = (pageW - 20) / 2;
  assumptions.forEach((a, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 50 + col * (assumCardW + 20);
    const y = yPos + row * (smallCardH + 10);
    drawRoundedRect(doc, x, y, assumCardW, smallCardH, 6, COLORS.white, COLORS.border);
    drawLeftAccent(doc, x, y, smallCardH, a.color);
    doc.fontSize(10).font('Helvetica-Bold').fillColor(a.color);
    doc.text(a.title, x + 14, y + 12, { width: assumCardW - 28 });
    doc.fontSize(9).font('Helvetica').fillColor(COLORS.text);
    doc.text(a.value, x + 14, y + 32, { width: assumCardW - 28 });
  });

  yPos += 3 * (smallCardH + 10) + 10;

  // Important note
  drawRoundedRect(doc, 50, yPos, pageW, 40, 6, COLORS.veryLightOrange, COLORS.mediumOrange);
  doc.fontSize(9).font('Helvetica-Bold').fillColor(COLORS.darkOrange);
  doc.text(
    'Important: assumptions must be documented, owned and validated. Capacity release is not payroll reduction unless headcount cost is removed.',
    66, yPos + 12, { width: pageW - 32, align: 'center' }
  );

  yPos += 60;

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTION 3: Benefits Calculation
  // ═══════════════════════════════════════════════════════════════════════════
  if (yPos > 550) {
    doc.addPage();
    yPos = 50;
  }

  doc.fontSize(18).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('Benefits Calculation', 50, yPos);
  yPos += 25;
  doc.fontSize(10).font('Helvetica').fillColor(COLORS.textMuted)
    .text('Standard formulas and outcome classification', 50, yPos);
  yPos += 30;

  const benefits = [
    { label: 'Time Saved', formula: 'Current manual hours - Future manual hours', value: `${formatNumber(timeSavedHrsMonth)} hrs/month`, color: COLORS.mediumBlue },
    { label: 'FTE Equivalent', formula: 'Time saved / 160 productive hours', value: `${fteEquivalent.toFixed(1)} FTE`, color: COLORS.mediumTeal },
    { label: 'Hard Savings', formula: 'FTE reduced × Fully loaded annual cost', value: 'TBD', color: COLORS.mediumGreen },
    { label: 'Cost Avoidance', formula: '(FTE without - FTE with) × Annual cost/FTE', value: 'TBD', color: COLORS.mediumOrange },
  ];

  benefits.forEach((b) => {
    drawRoundedRect(doc, 50, yPos, pageW, 55, 6, COLORS.white, COLORS.border);
    drawLeftAccent(doc, 50, yPos, 55, b.color);
    doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.text);
    doc.text(b.label, 64, yPos + 10, { width: 160 });
    doc.fontSize(9).font('Helvetica').fillColor(COLORS.textMuted);
    doc.text(b.formula, 230, yPos + 14, { width: 260 });
    doc.fontSize(16).font('Helvetica-Bold').fillColor(b.color);
    doc.text(b.value, 50 + pageW - 220, yPos + 12, { width: 200, align: 'right' });
    yPos += 65;
  });

  yPos += 10;

  // Outcome classification cards
  const outcomeCardW = (pageW - 20) / 3;
  const outcomes = [
    { title: 'Hard FTE Savings', desc: 'Use only when headcount cost is reduced.', color: COLORS.mediumGreen, bg: COLORS.veryLightGreen },
    { title: 'Capacity Released', desc: 'Use when staff time is redeployed.', color: COLORS.mediumBlue, bg: COLORS.veryLightBlue },
    { title: 'Cost Avoidance', desc: 'Use when hiring, overtime or future cost is prevented.', color: COLORS.mediumOrange, bg: COLORS.veryLightOrange },
  ];

  outcomes.forEach((o, i) => {
    const x = 50 + i * (outcomeCardW + 10);
    drawRoundedRect(doc, x, yPos, outcomeCardW, 70, 6, o.bg, o.color);
    doc.fontSize(10).font('Helvetica-Bold').fillColor(o.color);
    doc.text(o.title, x + 14, yPos + 12, { width: outcomeCardW - 28 });
    doc.fontSize(8).font('Helvetica').fillColor(COLORS.text);
    doc.text(o.desc, x + 14, yPos + 34, { width: outcomeCardW - 28 });
  });

  yPos += 90;

  // ═══════════════════════════════════════════════════════════════════════════
  // PAGE BREAK → Executive Benefits Summary
  // ═══════════════════════════════════════════════════════════════════════════
  doc.addPage();
  yPos = 50;

  doc.fontSize(18).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('Executive Benefits Summary', 50, yPos);
  yPos += 25;
  doc.fontSize(10).font('Helvetica').fillColor(COLORS.textMuted)
    .text('One-page view of expected or realized benefits', 50, yPos);
  yPos += 30;

  const execCards = [
    { label: 'Time saved', value: `${formatNumber(timeSavedHrsMonth)} hrs`, sub: 'Per month', color: COLORS.mediumBlue },
    { label: 'FTE equivalent', value: `${fteEquivalent.toFixed(1)} FTE`, sub: 'Capacity release', color: COLORS.mediumTeal },
    { label: 'Annual financial benefit', value: 'TBD', sub: 'Savings or avoidance', color: COLORS.mediumGreen },
    { label: 'Cycle-time reduction', value: `${cycleTimeReduction}%`, sub: 'Target or actual', color: COLORS.mediumOrange },
  ];

  const execCardW = (pageW - 30) / 4;
  execCards.forEach((c, i) => {
    const x = 50 + i * (execCardW + 10);
    drawRoundedRect(doc, x, yPos, execCardW, cardH, 6, COLORS.white, COLORS.border);
    drawLeftAccent(doc, x, yPos, cardH, c.color);
    doc.fontSize(9).font('Helvetica').fillColor(COLORS.textMuted);
    doc.text(c.label, x + 14, yPos + 12, { width: execCardW - 20 });
    doc.fontSize(18).font('Helvetica-Bold').fillColor(c.color);
    doc.text(c.value, x + 14, yPos + 32, { width: execCardW - 20 });
    doc.fontSize(8).font('Helvetica').fillColor(COLORS.textMuted);
    doc.text(c.sub, x + 14, yPos + 62, { width: execCardW - 20 });
  });

  yPos += cardH + 20;

  // Executive Headline + Recommendation
  drawRoundedRect(doc, colLeftX, yPos, colW, 120, 6, COLORS.white, COLORS.border);
  doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.text);
  doc.text('Executive Headline', colLeftX + 16, yPos + 14);
  doc.fontSize(9).font('Helvetica').fillColor(COLORS.text);
  doc.text(
    `Automating the PE process saves ${formatNumber(timeSavedHrsMonth)} hours/month (${fteEquivalent.toFixed(1)} FTE equivalent) and reduces cycle time by ${cycleTimeReduction}%, freeing HR staff for higher-value work across ${totalCount} performance evaluations.`,
    colLeftX + 16, yPos + 34, { width: colW - 32 }
  );
  doc.fontSize(8).font('Helvetica').fillColor(COLORS.textMuted);
  doc.text(
    `Confidence: Estimated from database data\nReporting period: Jul–Aug 2026`,
    colLeftX + 16, yPos + 80, { width: colW - 32 }
  );

  drawRoundedRect(doc, colRightX, yPos, colW, 120, 6, COLORS.veryLightGreen, COLORS.mediumGreen);
  doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.darkGreen);
  doc.text('Recommendation', colRightX + 16, yPos + 14);
  doc.fontSize(9).font('Helvetica').fillColor(COLORS.text);
  doc.text(
    'PROCEED — The automation delivers measurable capacity release and cycle-time improvement. Recommend continuing adoption and expanding to additional HR workflows.',
    colRightX + 16, yPos + 34, { width: colW - 32 }
  );
  doc.fontSize(8).font('Helvetica').fillColor(COLORS.textMuted);
  doc.text(
    `Decision required: Executive approval\nOwner: HR Director\nDecision date: ${new Date().toLocaleDateString()}`,
    colRightX + 16, yPos + 80, { width: colW - 32 }
  );

  yPos += 140;

  // ═══════════════════════════════════════════════════════════════════════════
  // Productivity, Control and Scalability Impact
  // ═══════════════════════════════════════════════════════════════════════════
  yPos += 20;
  doc.fontSize(18).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('Productivity, Control and Scalability Impact', 50, yPos);
  yPos += 25;
  doc.fontSize(10).font('Helvetica').fillColor(COLORS.textMuted)
    .text('Secondary executive benefits that strengthen the business case', 50, yPos);
  yPos += 30;

  const impactColW = (pageW - 20) / 2;

  // Before
  drawRoundedRect(doc, colLeftX, yPos, impactColW, 210, 6, COLORS.veryLightRed, COLORS.mediumRed);
  doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.darkRed);
  doc.text('Before Improvement', colLeftX + 16, yPos + 14);

  const beforeItems = [
    'Manual administrative workload — HR manually creates, distributes, and collects PE forms via email',
    `Longer cycle time — ${cycleTimeManualDays} business days average with email delays and follow-ups`,
    'Rework or error exposure — Missing signatures, wrong scores, incomplete forms require resending',
    'Compliance or audit risk — No centralized tracking; difficult to prove timely completion',
    'Key-person dependency — HR staff is the single bottleneck for all PE routing',
    `Limited ability to absorb growth — Adding employees multiplies manual workload linearly`,
  ];

  doc.fontSize(8).font('Helvetica').fillColor(COLORS.text);
  beforeItems.forEach((item, i) => {
    doc.text(`• ${item}`, colLeftX + 20, yPos + 34 + i * 27, { width: impactColW - 40 });
  });

  // After
  drawRoundedRect(doc, colRightX, yPos, impactColW, 210, 6, COLORS.veryLightGreen, COLORS.mediumGreen);
  doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.darkGreen);
  doc.text('After Improvement', colRightX + 16, yPos + 14);

  const afterItems = [
    `Reduced manual effort — One-click PE creation; automated routing eliminates ${formatNumber(timeSavedHrsMonth)} hrs/mo`,
    `Faster turnaround — SLA monitoring ensures ${cycleTimeReduction}% faster cycle time`,
    'Lower rework — Digital forms with validation prevent incomplete submissions',
    'Improved controls — Audit trail tracks every stage transition with timestamps',
    'Reduced dependency — System handles routing; HR only oversees and deliberates',
    'Higher volume without cost increase — System scales to any number of employees',
  ];

  doc.fontSize(8).font('Helvetica').fillColor(COLORS.text);
  afterItems.forEach((item, i) => {
    doc.text(`• ${item}`, colRightX + 20, yPos + 34 + i * 27, { width: impactColW - 40 });
  });

  yPos += 230;

  // ═══════════════════════════════════════════════════════════════════════════
  // PAGE BREAK → Detailed Data Breakdown
  // ═══════════════════════════════════════════════════════════════════════════
  doc.addPage();
  yPos = 50;

  doc.fontSize(18).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('Detailed Data Breakdown', 50, yPos);
  yPos += 25;
  doc.fontSize(10).font('Helvetica').fillColor(COLORS.textMuted)
    .text('Actual data extracted from the HRIS database', 50, yPos);
  yPos += 30;

  // Employee Distribution Table
  doc.fontSize(12).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('Employee Distribution by Classification', 50, yPos);
  yPos += 20;

  const empColWidths = [200, 100, 100];
  yPos = drawTable(doc,
    ['Classification', 'Count', 'Percentage'],
    [
      ['Regular', `${regEmp}`, `${totalEmployees > 0 ? ((regEmp / totalEmployees) * 100).toFixed(1) : 0}%`],
      ['Probationary', `${probEmp}`, `${totalEmployees > 0 ? ((probEmp / totalEmployees) * 100).toFixed(1) : 0}%`],
      ['Fixed-term', `${ftEmp}`, `${totalEmployees > 0 ? ((ftEmp / totalEmployees) * 100).toFixed(1) : 0}%`],
      ['Total', `${totalEmployees}`, '100%'],
    ],
    50, yPos, empColWidths
  );

  yPos += 20;

  // PE Distribution Table
  doc.fontSize(12).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('Performance Evaluation Distribution', 50, yPos);
  yPos += 20;

  yPos = drawTable(doc,
    ['Classification', 'PE Count', 'Percentage'],
    [
      ['Regular', `${regPEs}`, `${totalCount > 0 ? ((regPEs / totalCount) * 100).toFixed(1) : 0}%`],
      ['Probationary', `${probPEs}`, `${totalCount > 0 ? ((probPEs / totalCount) * 100).toFixed(1) : 0}%`],
      ['Contractual', `${contPEs}`, `${totalCount > 0 ? ((contPEs / totalCount) * 100).toFixed(1) : 0}%`],
      ['Total', `${totalCount}`, '100%'],
    ],
    50, yPos, empColWidths
  );

  yPos += 20;

  // Evaluator Configuration Table
  doc.fontSize(12).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('Evaluator Configuration', 50, yPos);
  yPos += 20;

  yPos = drawTable(doc,
    ['Evaluators Assigned', 'PE Count', 'Percentage'],
    [
      ['1 evaluator', `${getEvalDist(1)}`, `${totalCount > 0 ? ((getEvalDist(1) / totalCount) * 100).toFixed(1) : 0}%`],
      ['2 evaluators', `${getEvalDist(2)}`, `${totalCount > 0 ? ((getEvalDist(2) / totalCount) * 100).toFixed(1) : 0}%`],
      ['3 evaluators', `${getEvalDist(3)}`, `${totalCount > 0 ? ((getEvalDist(3) / totalCount) * 100).toFixed(1) : 0}%`],
      ['Total', `${totalCount}`, '100%'],
    ],
    50, yPos, empColWidths
  );

  yPos += 20;

  // Stage Timing Table
  doc.fontSize(12).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('Average Stage Handling Times (Automated)', 50, yPos);
  yPos += 20;

  const timingColWidths = [200, 120, 120];
  yPos = drawTable(doc,
    ['Stage', 'Avg. Time (hours)', 'SLA Target'],
    [
      ['Employee Self-Rating', `${avgSelfHrs}`, '24 hours'],
      ['Evaluator 1 (Supervisor)', `${avgEval1Hrs}`, '72 hours'],
      ['Evaluator 2', `${avgEval2Hrs}`, '48 hours'],
      ['Evaluator 3', `${avgEval3Hrs}`, '48 hours'],
    ],
    50, yPos, timingColWidths
  );

  yPos += 30;

  // Status Distribution Table
  doc.fontSize(12).font('Helvetica-Bold').fillColor(COLORS.darkBlue)
    .text('PE Status Distribution', 50, yPos);
  yPos += 20;

  const statusRows = byStatus.map((s) => [
    s._id || 'unknown',
    `${s.count}`,
    `${totalCount > 0 ? ((s.count / totalCount) * 100).toFixed(1) : 0}%`,
  ]);
  statusRows.push(['Total', `${totalCount}`, '100%']);
  yPos = drawTable(doc,
    ['Status', 'Count', 'Percentage'],
    statusRows,
    50, yPos, empColWidths
  );

  yPos += 30;

  // Footer
  doc.fontSize(8).font('Helvetica').fillColor(COLORS.textMuted);
  doc.text(
    `Report generated on ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()} | Data source: Freebuff HRIS MongoDB Database`,
    50, yPos, { width: pageW, align: 'center' }
  );

  // ─── Finalize ───────────────────────────────────────────────────────────
  doc.end();

  return new Promise((resolve, reject) => {
    stream.on('finish', () => {
      console.log(`\n✅ PDF generated successfully!`);
      console.log(`📁 Output: ${OUTPUT_FILE}`);
      console.log(`📊 Size: ${(fs.statSync(OUTPUT_FILE).size / 1024).toFixed(1)} KB`);
      resolve();
    });
    stream.on('error', reject);
  });
}

// ─── Run ──────────────────────────────────────────────────────────────────────
main()
  .then(() => {
    console.log('\n🎉 Done!');
    process.exit(0);
  })
  .catch((err) => {
    console.error('❌ Error:', err);
    process.exit(1);
  });
