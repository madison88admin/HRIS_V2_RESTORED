import {
  createPerformanceEvaluation,
  submitSelfRating,
  submitSupervisorRating,
  acknowledgePE,
  updateDisposition,
  scheduleDiscussion,
  markDiscussionDone,
  listPerformanceEvaluations,
  getMyPerformanceEvaluations,
  getPerformanceEvaluationById,
  sendReminder,
} from './performance.service.js'
import PerformanceEvaluation from './performanceEvaluation.model.js'
import { logger } from '../../utils/logger.js'
import { logActivity } from '../../middleware/activityLogger.js'
import { getCache, setCache, clearCache } from '../../utils/cache.js'

export const createPEController =
  async (req, res, next) => {
    try {
      const {
        employeeId, evaluatorId, evaluationType,
        periodFrom, periodTo,
      } = req.body
      const adminId = req.user.id

      if (!employeeId || !evaluatorId ||
          !evaluationType || !periodFrom || !periodTo)
        return res.status(400).json({
          error: 'employeeId, evaluatorId, evaluationType, ' +
                 'periodFrom, periodTo are all required'
        })

      const pe = await createPerformanceEvaluation({
        employeeId, evaluatorId, evaluationType,
        periodFrom, periodTo, adminId,
      })

      logActivity(
        req,
        `${employeeId} — ${evaluationType}`,
        'performance',
        pe._id
      )

      clearCache()

      res.status(201).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const selfRatingController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { scores, employeeComment, factorComments } = req.body
      const userId = req.user.id

      const pe = await submitSelfRating(
        id, scores, employeeComment, factorComments, userId
      )

      logActivity(
        req,
        `Employee submitted self-rating for PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const supervisorRatingController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { scores, sections, supervisorFactorComments } = req.body
      const userId = req.user.id
      const userRole = req.user.role

      const pe = await submitSupervisorRating(
        id, scores, sections, supervisorFactorComments, userId, userRole
      )

      logActivity(
        req,
        `Supervisor rating submitted. Score: ` +
        `${pe.totalScore} Grade: ${pe.overallRating}`,
        'performance',
        pe._id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const acknowledgePEController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const userId = req.user.id
      const pe = await acknowledgePE(id, userId)

      logActivity(
        req,
        `Employee acknowledged PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const updateDispositionController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { disposition } = req.body
      const adminId = req.user.id

      if (!disposition)
        return res.status(400).json({
          error: 'disposition is required'
        })

      const pe = await updateDisposition(
        id, disposition, adminId
      )

      logActivity(
        req,
        `PE disposition set to ${disposition}`,
        'performance',
        pe._id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const scheduleDiscussionController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { scheduledAt, location, notes } = req.body
      const adminId = req.user.id

      if (!scheduledAt || !location) {
        return res.status(400).json({
          error: 'scheduledAt and location are required',
        })
      }

      const pe = await scheduleDiscussion(
        id,
        scheduledAt,
        location,
        notes,
        adminId
      )

      logActivity(
        req,
        `PE discussion scheduled for evaluation: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const discussionDoneController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const doneBy = req.user.id

      const pe = await markDiscussionDone(id, doneBy)

      logActivity(
        req,
        `PE discussion marked done for evaluation: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const updateRemarksController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { remarks, developmentNotes } = req.body

      const pe = await PerformanceEvaluation.findById(id)
      if (!pe) {
        return res.status(404).json({ error: 'Performance evaluation not found' })
      }

      if (typeof remarks === 'string') {
        pe.remarks = remarks
      }

      if (typeof developmentNotes === 'string') {
        pe.developmentNotes = developmentNotes
      }

      await pe.save()

      logActivity(
        req,
        `PE remarks updated for evaluation: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const listPEController =
  async (req, res, next) => {
    try {
      const cacheKey = `performance:list:${JSON.stringify(req.query)}`
      const cached = getCache(cacheKey)
      if (cached) return res.status(200).json(cached)

      const result = await listPerformanceEvaluations(req.query)
      const responseData = { success: true, ...result }
      setCache(cacheKey, responseData, 60)
      res.status(200).json(responseData)
    } catch (error) {
      next(error)
    }
  }

export const myPEController =
  async (req, res, next) => {
    try {
      const userId = req.user.id
      const evaluations = await getMyPerformanceEvaluations(userId)
      res.status(200).json({ success: true, data: evaluations })
    } catch (error) {
      next(error)
    }
  }

export const getPEController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const pe = await getPerformanceEvaluationById(
        id, req.user.id, req.user.role
      )
      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const exportPEPdfController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const pe = await getPerformanceEvaluationById(
        id, req.user.id, req.user.role
      )

      const PDFDocument = (await import('pdfkit')).default
      const doc = new PDFDocument({
        margin: 45,
        size: 'A4',
        bufferPages: true,
      })
      const chunks = []
      doc.on('data', c => chunks.push(c))

      // ─── helpers ───────────────────────────────────────────────
      const emp     = pe.employeeId
      const empName =
        emp?.personalInfo?.givenName && emp?.personalInfo?.lastName
          ? `${emp.personalInfo.givenName} ${emp.personalInfo.lastName}`
          : emp?.personalInfo?.firstName && emp?.personalInfo?.lastName
          ? `${emp.personalInfo.firstName} ${emp.personalInfo.lastName}`
          : emp?.personalInfo?.fullName
          ?? emp?.personalInfo?.givenName
          ?? emp?.personalInfo?.firstName
          ?? 'N/A'

      const evaluatorName =
        pe.evaluatorId?.personalInfo?.givenName && pe.evaluatorId?.personalInfo?.lastName
          ? `${pe.evaluatorId.personalInfo.givenName} ${pe.evaluatorId.personalInfo.lastName}`
          : pe.evaluatorId?.personalInfo?.fullName
          ?? pe.evaluatorId?.email
          ?? '—'

      const fmt = d =>
        d
          ? new Date(d).toLocaleDateString('en-PH', {
              year: 'numeric', month: 'long', day: 'numeric',
            })
          : '—'

      const typeLabel =
        pe.evaluationType === '1st-month' ? '1st Month' :
        pe.evaluationType === '3rd-month' ? '3rd Month' :
        pe.evaluationType === '5th-month' ? '5th Month' :
        pe.evaluationType === 'annual'    ? 'Annual'    :
        pe.evaluationType ?? '—'

      const dispositionLabel =
        pe.disposition === 'fail'       ? 'Fail' :
        pe.disposition === 'next-pe'    ? 'Proceed to Next PE' :
        pe.disposition === 'regularize' ? 'For Regularization' : '___'

      const scoreSelf = key =>
        pe?.scores?.[key]?.self != null ? String(pe.scores[key].self) : '-'
      const scoreMgr = key =>
        pe?.scores?.[key]?.supervisor != null ? String(pe.scores[key].supervisor) : '-'

      const getSelfComment = key =>
        pe?.factorComments?.[key]
        || pe?.selfFactorComments?.[key]
        || pe?.selfComments?.[key]
        || '-'
      const getManagerComment = key =>
        pe?.managerFactorComments?.[key]
        || pe?.supervisorFactorComments?.[key]
        || pe?.managerComments?.[key]
        || '-'

      const selfTotalComment    = pe?.factorComments?.total || pe?.selfTotalComment || '-'
      const managerTotalComment =
        pe?.managerTotalComment || pe?.supervisorTotalComment || pe?.remarks || '-'

      const selfTotal = pe.totalSelfScore != null
        ? String(pe.totalSelfScore)
        : (() => {
            const keys = [
              'kpi1', 'kpi2', 'teamKpi',
              'mvvEmbrace', 'adherenceCRR', 'humanRelations',
              'attendance', 'quality',
            ]
            const t = keys.reduce((s, k) => (
              s + (pe?.scores?.[k]?.self ?? 0)
            ), 0)
            return t || '-'
          })()

      const footerDate = new Date().toLocaleDateString('en-PH')

      // ─── layout constants ───────────────────────────────────────
      const MARGIN    = 45
      const PAGE_W    = doc.page.width
      const PAGE_H    = doc.page.height
      const CONTENT_W = PAGE_W - MARGIN * 2

      // Colour palette
      const NAVY    = '#1a3a5c'
      const NAVY_LT = '#2b5080'
      const SILVER  = '#e8edf2'
      const GRAY    = '#f4f6f8'
      const BORDER  = '#c5cdd6'
      const TEXT    = '#1f2937'
      const MUTED   = '#6b7280'
      const WHITE   = '#ffffff'
      const GOLD    = '#f5f0e8'
      const GOLD_BD = '#d4c5a0'

      const logoCandidates = [
        `${process.cwd()}\\client\\public\\darklogo.png`,
        `${process.cwd()}\\..\\client\\public\\darklogo.png`,
        `${process.cwd()}\\client\\src\\components\\images\\darklogo.png`,
      ]

      // ─── reusable drawing functions ─────────────────────────────

      /** Draws the page header: logo + tagline + title bar. Returns new Y. */
      const drawPageHeader = (title, startY) => {
        const logoW = 150, logoH = 32
        const logoX = (PAGE_W - logoW) / 2
        let logoDrawn = false
        for (const p of logoCandidates) {
          try {
            doc.image(p, logoX, startY, { fit: [logoW, logoH], align: 'center' })
            logoDrawn = true; break
          } catch { /* try next candidate */ }
        }
        if (!logoDrawn) {
          doc.roundedRect(logoX, startY, logoW, logoH, 4)
             .fillAndStroke(NAVY, NAVY)
          doc.font('Helvetica-Bold').fontSize(17).fillColor(WHITE)
             .text('madison88', logoX, startY + 9, { width: logoW, align: 'center' })
        }

        doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
           .text('Design. Develop. Manufacture.', MARGIN, startY + logoH + 4, {
             width: CONTENT_W, align: 'center',
           })

        const titleBarY = startY + logoH + 18
        doc.rect(MARGIN, titleBarY, CONTENT_W, 24).fillAndStroke(NAVY, NAVY)
        doc.font('Helvetica-Bold').fontSize(11).fillColor(WHITE)
           .text(title, MARGIN, titleBarY + 7, { width: CONTENT_W, align: 'center' })

        return titleBarY + 24
      }

      /** Thin horizontal rule */
      const hRule = (y, color = BORDER, weight = 0.5) => {
        doc.moveTo(MARGIN, y).lineTo(MARGIN + CONTENT_W, y)
           .strokeColor(color).lineWidth(weight).stroke()
      }

/** Page footer removed per request */

      // ═══════════════════════════════════════════════════════════
      //  PAGE 1
      // ═══════════════════════════════════════════════════════════
      let y = MARGIN
      y = drawPageHeader('Performance Evaluation Form', y)
      y += 14

      // ── Employee info grid ──────────────────────────────────────
      const ROW_H  = 20
      const COL_W  = CONTENT_W / 2
      const LBL_W  = 84

      const drawInfoRow = (lLabel, lVal, rLabel, rVal) => {
        // Left cell
        doc.rect(MARGIN, y, LBL_W, ROW_H).fillAndStroke(SILVER, BORDER)
        doc.rect(MARGIN + LBL_W, y, COL_W - LBL_W, ROW_H).fillAndStroke(WHITE, BORDER)
        // Right cell
        doc.rect(MARGIN + COL_W, y, LBL_W, ROW_H).fillAndStroke(SILVER, BORDER)
        doc.rect(MARGIN + COL_W + LBL_W, y, COL_W - LBL_W, ROW_H).fillAndStroke(WHITE, BORDER)

        doc.font('Helvetica-Bold').fontSize(8).fillColor(NAVY)
           .text(lLabel, MARGIN + 5, y + 6, { width: LBL_W - 8 })
        doc.font('Helvetica').fontSize(8).fillColor(TEXT)
           .text(lVal || '—', MARGIN + LBL_W + 5, y + 6, { width: COL_W - LBL_W - 10 })
        doc.font('Helvetica-Bold').fontSize(8).fillColor(NAVY)
           .text(rLabel, MARGIN + COL_W + 5, y + 6, { width: LBL_W - 8 })
        doc.font('Helvetica').fontSize(8).fillColor(TEXT)
           .text(rVal || '—', MARGIN + COL_W + LBL_W + 5, y + 6, { width: COL_W - LBL_W - 10 })
        y += ROW_H
      }

      // --- Date Hired: dateOfEmployment is now populated ---
      const formatDisplayDate = (employee) => {
        const raw =
          employee?.dateOfEmployment
          || employee?.employmentInfo?.dateOfEmployment
          || employee?.employmentInfo?.hireDate
          || null

        if (!raw) return '—'
        let v = raw
        if (v && typeof v === 'object' && !(v instanceof Date)) {
          v = v.$date ?? null
          if (v && typeof v === 'object') v = v.$numberLong ?? null
          if (!v) return '—'
        }
        const d = new Date(v)
        return Number.isNaN(d.getTime())
          ? '—'
          : d.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
      };

      // --- Classification: pulled directly from employee.classification, same as Employee Records page ---
      const getClassification = (empObj) => {
        // Match Employee Records page logic: display classification directly
        return empObj?.classification || '—'
      };

      drawInfoRow(
        'Name',           empName,
        'Date Hired',     formatDisplayDate(emp),
      )
      drawInfoRow('Position', emp?.positionTitle ?? '—', 'Department', emp?.department ?? '—')
      drawInfoRow('Classification', getClassification(emp), 'Evaluator', evaluatorName)
      drawInfoRow(
        'Period Covered', `${fmt(pe.periodFrom)} – ${fmt(pe.periodTo)}`,
        'Evaluation Type', typeLabel,
      )

      y += 16

      // ── Section A header ────────────────────────────────────────
      doc.rect(MARGIN, y, CONTENT_W, 22).fillAndStroke(NAVY, NAVY)
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(WHITE)
         .text('SECTION A — Evaluation Criteria', MARGIN + 8, y + 7)
      y += 22

      // ── Criteria table columns ──────────────────────────────────
      const C1 = MARGIN
      const W1 = 230
      const W2 = 64
      const W3 = 98
      const W4 = CONTENT_W - W1 - W2 - W3
      const C2 = C1 + W1, C3 = C2 + W2, C4 = C3 + W3
      const TR = 18

      // Column header row
      ;[[C1,W1],[C2,W2],[C3,W3],[C4,W4]].forEach(([x,w]) =>
        doc.rect(x, y, w, TR).fillAndStroke(NAVY_LT, BORDER))
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(WHITE)
         .text('Categories / Benchmarks', C1+6, y+5, { width: W1-10 })
         .text('Max Score', C2+2, y+5, { width: W2-4, align: 'center' })
         .text('Team Member Score', C3+2, y+5, { width: W3-4, align: 'center' })
         .text('Manager Score', C4+2, y+5, { width: W4-4, align: 'center' })
      y += TR

      const criteriaRow = (label, max, self, mgr, opts = {}) => {
        const bg = opts.dark ? NAVY : opts.group ? SILVER : opts.sub ? GRAY : WHITE
        const fg = opts.dark ? WHITE : opts.group ? NAVY : TEXT
        const fn = opts.bold || opts.group ? 'Helvetica-Bold' : 'Helvetica'

        ;[[C1,W1],[C2,W2],[C3,W3],[C4,W4]].forEach(([x,w]) =>
          doc.rect(x, y, w, TR).fillAndStroke(bg, BORDER))
        doc.font(fn).fontSize(8).fillColor(fg)
           .text(label, C1 + (opts.sub ? 20 : 6), y+5, { width: W1-10 })
        doc.font('Helvetica').fontSize(8)
           .fillColor(opts.dark ? WHITE : MUTED)
           .text(max != null ? String(max) : '', C2+2, y+5, { width: W2-4, align: 'center' })
        doc.font('Helvetica').fontSize(8).fillColor(opts.dark ? WHITE : TEXT)
           .text(self ?? '', C3+2, y+5, { width: W3-4, align: 'center' })
           .text(mgr  ?? '', C4+2, y+5, { width: W4-4, align: 'center' })
        y += TR
      }

      criteriaRow('Productivity', 50, '', '', { group: true, bold: true })
      criteriaRow('KPI 1', 20, scoreSelf('kpi1'), scoreMgr('kpi1'), { sub: true })
      criteriaRow('KPI 2', 20, scoreSelf('kpi2'), scoreMgr('kpi2'), { sub: true })
      criteriaRow('Team KPI', 10, scoreSelf('teamKpi'), scoreMgr('teamKpi'), { sub: true })

      criteriaRow('Professional Behavior', 30, '', '', { group: true, bold: true })
      criteriaRow('MVV Embrace', 10, scoreSelf('mvvEmbrace'), scoreMgr('mvvEmbrace'), { sub: true })
      criteriaRow('Adherence to CR&R', 10, scoreSelf('adherenceCRR'), scoreMgr('adherenceCRR'), { sub: true })
      criteriaRow('Human Relations', 10, scoreSelf('humanRelations'), scoreMgr('humanRelations'), { sub: true })

      criteriaRow('Attendance & Punctuality', 10, scoreSelf('attendance'), scoreMgr('attendance'), { group: true, bold: true })
      criteriaRow('Quality', 10, scoreSelf('quality'), scoreMgr('quality'), { group: true, bold: true })
      criteriaRow(
        'TOTAL', 100,
        String(selfTotal),
        pe.totalScore != null ? String(pe.totalScore) : '—',
        { dark: true, bold: true },
      )

      y += 12

      // ── Summary result band ────────────────────────────────────
      doc.rect(MARGIN, y, CONTENT_W, 28).fillAndStroke(GOLD, GOLD_BD)
      doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY)
         .text('EVALUATION RESULT', MARGIN + 10, y + 5)
      doc.font('Helvetica').fontSize(9).fillColor(TEXT)
         .text(
           `Final Score: ${pe.totalScore ?? '___'}     Equivalent Rank: ${pe.overallRating ?? '___'}     Disposition: ${dispositionLabel}`,
           MARGIN + 10, y + 17, { width: CONTENT_W - 20 },
         )
      y += 38

      // ── Signatures ─────────────────────────────────────────────
      const sigW = CONTENT_W / 3
      ;['Team Member Signature + Date', 'Manager Signature + Date', 'Check and Noted By (HR) + Date']
        .forEach((lbl, i) => {
          const sx = MARGIN + i * sigW
          doc.rect(sx + 4, y, sigW - 8, 44).fillAndStroke(GRAY, BORDER)
          doc.moveTo(sx + 14, y + 28).lineTo(sx + sigW - 14, y + 28)
             .strokeColor(TEXT).lineWidth(0.7).stroke()
          doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
             .text(lbl, sx + 4, y + 32, { width: sigW - 8, align: 'center' })
        })

      // Footer removed to fix page count
      // ═══════════════════════════════════════════════════════════
      //  PAGE 2
      // ═══════════════════════════════════════════════════════════
      doc.addPage()
      y = MARGIN
      y = drawPageHeader(`Performance Evaluation — ${empName} — ${typeLabel}`, y)
      y += 14

      // ── Appendix A header ───────────────────────────────────────
      doc.rect(MARGIN, y, CONTENT_W, 22).fillAndStroke(NAVY, NAVY)
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(WHITE)
         .text('APPENDIX A — Comments & Feedback', MARGIN + 8, y + 7)
      y += 22

      // ── Comments table columns ──────────────────────────────────
      const CA1 = MARGIN
      const WA1 = 220
      const WA2 = (CONTENT_W - WA1) / 2
      const WA3 = WA2
      const CA2 = CA1 + WA1, CA3 = CA2 + WA2
      const CMT_H = 22

      ;[[CA1,WA1],[CA2,WA2],[CA3,WA3]].forEach(([x,w]) =>
        doc.rect(x, y, w, TR).fillAndStroke(NAVY_LT, BORDER))
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(WHITE)
         .text('Categories / Benchmarks', CA1+6, y+5, { width: WA1-10 })
         .text('Team Member Comment', CA2+4, y+5, { width: WA2-8, align: 'center' })
         .text('Manager Comment', CA3+4, y+5, { width: WA3-8, align: 'center' })
      y += TR

      const commentRow = (label, team, manager, opts = {}) => {
        const bg = opts.dark ? NAVY : opts.group ? SILVER : opts.sub ? GRAY : WHITE
        const fg = opts.dark ? WHITE : opts.group ? NAVY : TEXT
        const fn = opts.bold || opts.group ? 'Helvetica-Bold' : 'Helvetica'

        ;[[CA1,WA1],[CA2,WA2],[CA3,WA3]].forEach(([x,w]) =>
          doc.rect(x, y, w, CMT_H).fillAndStroke(bg, BORDER))
        doc.font(fn).fontSize(8).fillColor(fg)
           .text(label, CA1 + (opts.sub ? 20 : 6), y+7, { width: WA1-10 })
        doc.font('Helvetica').fontSize(7.5).fillColor(fg)
           .text(team    || '—', CA2+5, y+7, { width: WA2-10, align: 'center' })
           .text(manager || '—', CA3+5, y+7, { width: WA3-10, align: 'center' })
        y += CMT_H
      }

      commentRow('Productivity', '', '', { group: true, bold: true })
      commentRow('KPI 1', getSelfComment('kpi1'), getManagerComment('kpi1'), { sub: true })
      commentRow('KPI 2', getSelfComment('kpi2'), getManagerComment('kpi2'), { sub: true })
      commentRow('Team KPI', getSelfComment('teamKpi'), getManagerComment('teamKpi'), { sub: true })

      commentRow('Professional Behavior', '', '', { group: true, bold: true })
      commentRow('MVV Embrace', getSelfComment('mvvEmbrace'), getManagerComment('mvvEmbrace'), { sub: true })
      commentRow('Adherence to CR&R', getSelfComment('adherenceCRR'), getManagerComment('adherenceCRR'), { sub: true })
      commentRow('Human Relations', getSelfComment('humanRelations'), getManagerComment('humanRelations'), { sub: true })

      commentRow('Attendance & Punctuality', getSelfComment('attendance'), getManagerComment('attendance'), { group: true, bold: true })
      commentRow('Quality', getSelfComment('quality'), getManagerComment('quality'), { group: true, bold: true })
      commentRow('TOTAL', selfTotalComment, managerTotalComment, { dark: true, bold: true })

      y += 16

      // ── Acknowledgement box ────────────────────────────────────
      doc.rect(MARGIN, y, CONTENT_W, 36).fillAndStroke(GOLD, GOLD_BD)
      doc.font('Helvetica-Bold').fontSize(8).fillColor(NAVY)
         .text('ACKNOWLEDGEMENT', MARGIN + 10, y + 7)
      doc.font('Helvetica').fontSize(8.5).fillColor(TEXT)
         .text(
           'I hereby certify that this performance evaluation has been discussed with me on ______________________.',
           MARGIN + 10, y + 19, { width: CONTENT_W - 20 },
         )
      y += 50

      // ── Signatures page 2 ──────────────────────────────────────
      ;["Employee's Name & Signature + Date", 'Supervisor / Manager + Date', 'Check and Noted By (HR) + Date']
        .forEach((lbl, i) => {
          const sx = MARGIN + i * sigW
          doc.rect(sx + 4, y, sigW - 8, 44).fillAndStroke(GRAY, BORDER)
          doc.moveTo(sx + 14, y + 28).lineTo(sx + sigW - 14, y + 28)
             .strokeColor(TEXT).lineWidth(0.7).stroke()
          doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
             .text(lbl, sx + 4, y + 32, { width: sigW - 8, align: 'center' })
        })

      doc.end()

      // ── Stream response ────────────────────────────────────────
      doc.on('end', () => {
        const buf = Buffer.concat(chunks)
        const cleanName = ((empName && empName !== 'N/A') ? empName : 'Employee').replace(/\s+/g, '_')
        const cleanType = pe.evaluationType?.replace(/-/g, '_') || 'Evaluation'
        const year = new Date().getFullYear()
        const filename = `PE_${cleanName}_${cleanType}_${year}.pdf`
        res.setHeader('Content-Type', 'application/pdf')
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
        res.status(200).send(buf)
      })

    } catch (error) {
      next(error)
    }
  }

export const remindPEController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { target } = req.body

      if (!target) {
        return res.status(400).json({ error: 'target is required' })
      }

      try {
        const result = await sendReminder(id, target)

        logActivity(
          req,
          `Performance reminder sent (${target}) for PE: ${id}`,
          'performance',
          id
        )

        res.status(200).json({ success: true, data: result })
      } catch (err) {
        logger.error(
          `remindPEController sendReminder failed: ${err.message} | evaluationId=${id} | target=${target} | status=${err?.status || 400}`
        )
        res.status(err.status || 400).json({ error: err.message || 'Failed to send reminder' })
      }
    } catch (error) {
      logger.error(
        `remindPEController error: ${error.message} | evaluationId=${req.params?.id} | target=${req.body?.target} | status=${error?.status || 500} | stack=${error?.stack || 'n/a'}`
      )
      next(error)
    }
  }
