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
import User from '../auth/user.model.js'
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

      // Prefer givenName + lastName, otherwise use given/first name only for evaluator label
      let evaluatorName = null
      // prefer fullName, or firstName + lastName, otherwise use firstName only
      if (pe.evaluatorId?.personalInfo) {
        const pi = pe.evaluatorId.personalInfo
        if (pi.fullName && typeof pi.fullName === 'string' && pi.fullName.trim()) evaluatorName = pi.fullName.trim()
        else if (pi.firstName && pi.lastName) evaluatorName = `${pi.firstName} ${pi.lastName}`
        else evaluatorName = pi.firstName || null
      }

      // If still not found but evaluatorId exists, fetch the user and use their first+last or first/given name
      if (!evaluatorName && pe.evaluatorId) {
        try {
          const evaluatorId = typeof pe.evaluatorId === 'object' && pe.evaluatorId._id
            ? pe.evaluatorId._id
            : pe.evaluatorId
          let u = null
          // Try by ObjectId/_id first
          try {
            u = await User.findById(evaluatorId)
              .select('personalInfo.firstName personalInfo.lastName personalInfo.fullName email')
              .lean()
          } catch (err) {
            u = null
          }

          // If not found and evaluatorId looks like an email, try findOne by email
          if (!u && typeof evaluatorId === 'string' && evaluatorId.includes('@')) {
            u = await User.findOne({ email: evaluatorId })
              .select('personalInfo.firstName personalInfo.lastName personalInfo.fullName email')
              .lean()
          }
          if (u) {
            const pi = u.personalInfo || {}
            if (pi.fullName && typeof pi.fullName === 'string' && pi.fullName.trim()) evaluatorName = pi.fullName.trim()
            else if (pi.firstName && pi.lastName) evaluatorName = `${pi.firstName} ${pi.lastName}`
            else evaluatorName = pi.firstName || null
          }
        } catch (err) {
          // ignore and fall through
        }
      }

      evaluatorName = evaluatorName || '—'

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
      const scoreMgr = key => {
        // Prefer HR score when present (HR-only review saved under .hr), else use supervisor
        const s = pe?.scores?.[key] ?? {}
        if (s?.hr != null) return String(s.hr)
        if (s?.supervisor != null) return String(s.supervisor)
        return '-'
      }

      const getSelfComment = key =>
        pe?.factorComments?.[key]
        || pe?.selfFactorComments?.[key]
        || pe?.selfComments?.[key]
        || '-'
      const getManagerComment = key => {
        // Prefer HR comments when available
        if (pe?.hrFactorComments?.[key]) return pe.hrFactorComments[key]
        return pe?.managerFactorComments?.[key]
          || pe?.supervisorFactorComments?.[key]
          || pe?.managerComments?.[key]
          || '-'
      }

      const selfTotalComment    = pe?.factorComments?.total || pe?.selfTotalComment || '-'
      const managerTotalComment =
        pe?.managerTotalComment || pe?.supervisorTotalComment || pe?.remarks || '-'

      const acknowledgementDate = pe?.acknowledgedAt || pe?.discussionDoneAt || null
      const acknowledgementDateLabel = acknowledgementDate
        ? fmt(acknowledgementDate)
        : '______________________'

      const selfTotal = pe.totalSelfScore != null
        ? String(pe.totalSelfScore)
        : (() => {
            const keys = [
              'kpi1', 'teamKpi',
              'qualityOfWork', 'accuracy', 'customerSatisfaction',
              'mvvEmbrace', 'adherenceCRR', 'humanRelations',
            ]
            const t = keys.reduce((s, k) => (
              s + (pe?.scores?.[k]?.self ?? 0)
            ), 0)
            return t || '-'
          })()

      const footerDate = new Date().toLocaleDateString('en-PH')

      // Compute manager total using HR scores where applicable
      const managerTotalComputed = (() => {
        const keys = [
          'kpi1', 'teamKpi',
          'qualityOfWork', 'accuracy', 'customerSatisfaction',
          'mvvEmbrace', 'adherenceCRR', 'humanRelations',
        ]
        return keys.reduce((sum, k) => {
          const val = Number(pe?.scores?.[k]?.hr ?? pe?.scores?.[k]?.supervisor ?? 0)
          return sum + (Number.isFinite(val) ? val : 0)
        }, 0)
      })()

      // Total maximum score across relevant factors (matches client-side PE_CRITERIA sum)
      const managerMax = 100
      const managerGrade = managerTotalComputed >= 98 ? 'S'
        : managerTotalComputed >= 95 ? 'A+'
        : managerTotalComputed >= 90 ? 'A-'
        : managerTotalComputed >= 85 ? 'B+'
        : managerTotalComputed >= 80 ? 'B-'
        : managerTotalComputed >= 75 ? 'C'
        : managerTotalComputed >= 70 ? 'D'
        : 'E'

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

        doc.font('Helvetica').fontSize(7.5).fillColor(MUTED), MARGIN, startY + logoH + 4, {
             width: CONTENT_W, align: 'center',
           }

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

      /** Draw header + content box for Section B–E items (combined) */
      const drawSectionBESection = (headerText, content) => {
        // Reserve space only for acknowledgement box + signature rows
        const footerReserve = 120
        const isEmpty = !content || content === '—' || (typeof content === 'string' && content.trim() === '')

        // Measure content height upfront (only when not empty)
        const contentHeight = isEmpty
          ? 0
          : doc.font('Helvetica').fontSize(8.5)
              .heightOfString(content, { width: CONTENT_W - 20 })

        // Compact box for empty sections, full box otherwise
        const boxHeight = isEmpty ? 24 : Math.max(36, contentHeight + 16)
        const totalNeeded = 22 + boxHeight + 8 // header + box + gap

        // Check if the WHOLE section (header + content) fits before drawing either
        if (y + totalNeeded > doc.page.height - MARGIN - footerReserve) {
          doc.addPage()
          y = MARGIN
          y = drawPageHeader(`Performance Evaluation — ${empName} — ${typeLabel}`, y)
          y += 14
        }

        // Draw header
        doc.rect(MARGIN, y, CONTENT_W, 22).fillAndStroke(NAVY, NAVY)
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor(WHITE)
           .text(headerText, MARGIN + 8, y + 7)
        y += 22

        // Draw content box
        doc.rect(MARGIN, y, CONTENT_W, boxHeight).fillAndStroke(GRAY, BORDER)
        doc.font('Helvetica').fontSize(8.5).fillColor(isEmpty ? MUTED : TEXT)
           .text(isEmpty ? '—' : content, MARGIN + 10, y + (isEmpty ? 6 : 8), { width: CONTENT_W - 20 })
        y += boxHeight + 8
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

          doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY)
            .text(lLabel, MARGIN + 5, y + 6, { width: LBL_W - 8 })
          doc.font('Helvetica').fontSize(9).fillColor(TEXT)
            .text(lVal || '—', MARGIN + LBL_W + 5, y + 6, { width: COL_W - LBL_W - 10 })
          doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY)
            .text(rLabel, MARGIN + COL_W + 5, y + 6, { width: LBL_W - 8 })
          doc.font('Helvetica').fontSize(9).fillColor(TEXT)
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
      drawInfoRow('Evaluation Type', typeLabel, 'Period Covered', `${fmt(pe.periodFrom)} – ${fmt(pe.periodTo)}`)

      y += 16

      // ── Section A header ────────────────────────────────────────
      doc.rect(MARGIN, y, CONTENT_W, 22).fillAndStroke(NAVY, NAVY)
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(WHITE)
         .text('SECTION A — Evaluation Criteria', MARGIN + 8, y + 7)
      y += 22

      // ── Criteria table columns ──────────────────────────────────
      const C1 = MARGIN
      const W2 = 76
      const W3 = 76
      const W4 = 76
      const W1 = CONTENT_W - W2 - W3 - W4
      const C2 = C1 + W1, C3 = C2 + W2, C4 = C3 + W3
      const HEADER_H = 26
      const TR = 20

      // Column header row
      ;[[C1,W1],[C2,W2],[C3,W3],[C4,W4]].forEach(([x,w]) =>
        doc.rect(x, y, w, HEADER_H).fillAndStroke(NAVY_LT, BORDER))
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(WHITE)
        .text('Categories / Benchmarks', C1+6, y+8, { width: W1-10 })
        .text('Max Score', C2+2, y+7, { width: W2-4, align: 'center' })
        .text('Team Member\nScore', C3+2, y+4, { width: W3-4, align: 'center', lineGap: 1 })
        .text('Manager\nScore', C4+2, y+4, { width: W4-4, align: 'center', lineGap: 1 })
      y += HEADER_H

      const criteriaRow = (label, max, self, mgr, opts = {}) => {
        const bg = opts.dark ? NAVY : opts.group ? SILVER : opts.sub ? GRAY : WHITE
        const fg = opts.dark ? WHITE : opts.group ? NAVY : TEXT
        const fn = opts.bold || opts.group ? 'Helvetica-Bold' : (opts.italic ? 'Helvetica-Oblique' : 'Helvetica')

        ;[[C1,W1],[C2,W2],[C3,W3],[C4,W4]].forEach(([x,w]) =>
          doc.rect(x, y, w, TR).fillAndStroke(bg, BORDER))
          doc.font(fn).fontSize(8.5).fillColor(fg)
            .text(label, C1 + (opts.sub ? 20 : 6), y+5, { width: W1-10 })
          doc.font('Helvetica-Bold').fontSize(9)
            .fillColor(opts.dark ? WHITE : NAVY)
            .text(max != null ? String(max) : '', C2+2, y+4, { width: W2-4, align: 'center' })
          doc.font('Helvetica').fontSize(8.5).fillColor(opts.dark ? WHITE : TEXT)
           .text(self ?? '', C3+2, y+5, { width: W3-4, align: 'center' })
           .text(mgr  ?? '', C4+2, y+5, { width: W4-4, align: 'center' })
        y += TR
      }

      criteriaRow('Productivity', 50, '', '', { group: true, bold: true })
      criteriaRow('Individual KPI 1 (Job completed as per JD)', 40, scoreSelf('kpi1'), scoreMgr('kpi1'), { sub: true })
      criteriaRow('Individual KPI 2 (Specify for next evaluation period)', 10, '-', '-', { sub: true, italic: true })
      criteriaRow('Individual KPI 3 (Specify for next evaluation period)', 10, '-', '-', { sub: true, italic: true })
      criteriaRow('Teamwork / Team KPI', 10, scoreSelf('teamKpi'), scoreMgr('teamKpi'), { sub: true })

      criteriaRow('Quality', 30, '', '', { group: true, bold: true })
      criteriaRow('Quality of Work', 10, scoreSelf('qualityOfWork'), scoreMgr('qualityOfWork'), { sub: true })
      criteriaRow('Accuracy', 10, scoreSelf('accuracy'), scoreMgr('accuracy'), { sub: true })
      criteriaRow('Customer Satisfaction', 10, scoreSelf('customerSatisfaction'), scoreMgr('customerSatisfaction'), { sub: true })

      criteriaRow('Professional Behavior', 30, '', '', { group: true, bold: true })
      criteriaRow('Embrace of MVV (Mission, Vision, Values)', 10, scoreSelf('mvvEmbrace'), scoreMgr('mvvEmbrace'), { sub: true })
      criteriaRow('Human Relations & General Conduct', 10, scoreSelf('humanRelations'), scoreMgr('humanRelations'), { sub: true })
      criteriaRow('Adherence to Employee Handbook / CR&R', 10, '-', scoreMgr('adherenceCRR'), { sub: true })
      criteriaRow(
        'TOTAL', 100,
        String(selfTotal),
        String(managerTotalComputed) || '—',
        { dark: true, bold: true },
      )

      y += 12

      // ══ EVALUATION RESULT CARD ════════════════════════════════
      const sigW = CONTENT_W / 3
      const rbW  = CONTENT_W / 3

      // ── Navy header bar ──
      doc.rect(MARGIN, y, CONTENT_W, 20).fillAndStroke(NAVY, NAVY)
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(WHITE)
         .text('EVALUATION RESULT', MARGIN + 10, y + 6)
      y += 20

      // ── Scoring legend card (with padding & border) ──
      const legendCardPad = 6
      const legendCardH = 44  // internal height for badges
      const legendCardTotal = legendCardPad + legendCardH + legendCardPad
      
      doc.rect(MARGIN, y, CONTENT_W, legendCardTotal)
         .fillAndStroke('#fffef5', '#eadfbe')

      // Legend title + badges inside the card
      doc.font('Helvetica-Bold').fontSize(7).fillColor(NAVY)
         .text('Scoring Legend:', MARGIN + legendCardPad + 2, y + legendCardPad)

      const legendBadges = [
        { grade: 'S',  range: '98-100', bg: '#1a3a5c' },
        { grade: 'A+', range: '95-97',  bg: '#0f6e56' },
        { grade: 'A-', range: '90-94',  bg: '#1d9e75' },
        { grade: 'B+', range: '85-89',  bg: '#3b6d11' },
        { grade: 'B-', range: '80-84',  bg: '#639922' },
        { grade: 'C',  range: '75-79',  bg: '#ba7517' },
        { grade: 'D',  range: '70-74',  bg: '#993c1d' },
        { grade: 'E',  range: '69 & below', bg: '#a32d2d' },
      ]

      const badgeW  = 20
      const badgeH  = 11
      const rangeW  = 38
      const itemW   = badgeW + rangeW + 4
      const itemGap = Math.floor((CONTENT_W - 16 - itemW * 4) / 3)
      const row1Y   = y + legendCardPad + 12
      const row2Y   = y + legendCardPad + 27

      legendBadges.forEach((b, i) => {
        const col  = i % 4
        const rowY = i < 4 ? row1Y : row2Y
        const bx   = MARGIN + 8 + col * (itemW + itemGap)
        doc.rect(bx, rowY, badgeW, badgeH).fillAndStroke(b.bg, b.bg)
        doc.font('Helvetica-Bold').fontSize(6.5).fillColor(WHITE)
           .text(b.grade, bx, rowY + 2, { width: badgeW, align: 'center' })
        doc.font('Helvetica').fontSize(6.5).fillColor(TEXT)
           .text(b.range, bx + badgeW + 3, rowY + 2, { width: rangeW })
      })
      
      y += legendCardTotal

      // ── Gap before result row ──
      y += 8

      // ── Three result cells with gaps ──
      const resultRowH = 48
      const cellGap = 8  // gap between cells
      const cellW = (CONTENT_W - cellGap * 2) / 3  // 3 cells with 2 gaps
      const isDispositionEligible =
        pe.classification === 'Contractual' || pe.classification === 'Probationary'
      
      // Grade color map (matches Scoring Legend)
      const gradeColorMap = {
        'S':  '#1a3a5c',
        'A+': '#0f6e56',
        'A-': '#1d9e75',
        'B+': '#3b6d11',
        'B-': '#639922',
        'C':  '#ba7517',
        'D':  '#993c1d',
        'E':  '#a32d2d',
      }
      
      const resultBoxes = [
        { label: 'FINAL SCORE',     value: String(managerTotalComputed ?? '___'), big: true  },
        { label: 'EQUIVALENT RANK', value: managerGrade || '___',                 big: true  },
        { label: 'DISPOSITION',     value: isDispositionEligible ? dispositionLabel : 'N/A', big: false },
      ]

      resultBoxes.forEach((box, i) => {
        const cellX = MARGIN + i * (cellW + cellGap)
        // draw individual cell
        doc.rect(cellX, y, cellW, resultRowH).fillAndStroke(WHITE, BORDER)
        // label
        doc.font('Helvetica-Bold').fontSize(7).fillColor(MUTED)
           .text(box.label, cellX + 4, y + 9, { width: cellW - 8, align: 'center' })
        // value
        const valSize = box.big ? 15 : 9
        // EQUIVALENT RANK uses grade-specific color; others use NAVY
        const valColor = box.label === 'EQUIVALENT RANK' && gradeColorMap[box.value]
          ? gradeColorMap[box.value]
          : NAVY
        doc.font('Helvetica-Bold').fontSize(valSize).fillColor(valColor)
           .text(box.value, cellX + 4, y + 24, { width: cellW - 8, align: 'center' })
      })
      y += resultRowH

      // ══ SIGNATURES CARD (separate, with gap) ═════════════════
      const cardGap = 10   // gap between the two cards
      y += cardGap

      // signature cells with gaps (no label bar)
      const sigRowH = 46

      ;["Employee's Name & Signature + Date",
        'Supervisor / Manager + Date',
        'Check and Noted By (HR) + Date',
      ].forEach((lbl, i) => {
        const cellX = MARGIN + i * (cellW + cellGap)
        // draw individual signature cell
        doc.rect(cellX, y, cellW, sigRowH).fillAndStroke(GRAY, BORDER)
        // signature underline — sits at 55% of cell height
        const lineY = y + 24
        doc.moveTo(cellX + 14, lineY).lineTo(cellX + cellW - 14, lineY)
           .strokeColor(TEXT).lineWidth(0.8).stroke()
        // label below line
        doc.font('Helvetica').fontSize(7).fillColor(MUTED)
           .text(lbl, cellX + 4, lineY + 5, { width: cellW - 8, align: 'center' })
      })

      y += sigRowH + 14

      // Footer removed to fix page count
      // ═══════════════════════════════════════════════════════════
      //  PAGE 2
      // ═══════════════════════════════════════════════════════════
      doc.addPage()
      y = MARGIN
      y = drawPageHeader(`Performance Evaluation — ${empName} — ${typeLabel}`, y)
      y += 14

      // ── Appendix A header ───────────────────────────────────────
      const drawAppendixHeader = () => {
        doc.rect(MARGIN, y, CONTENT_W, 22).fillAndStroke(NAVY, NAVY)
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor(WHITE)
          .text('APPENDIX A — Comments & Feedback', MARGIN + 8, y + 7)
        y += 22
      }

      drawAppendixHeader()

      // ── Comments table columns ──────────────────────────────────
      const CA1 = MARGIN
      const WA1 = 220
      const WA2 = (CONTENT_W - WA1) / 2
      const WA3 = WA2
      const CA2 = CA1 + WA1, CA3 = CA2 + WA2
      const CMT_H = TR

      const drawCommentsTableHeader = () => {
        ;[[CA1,WA1],[CA2,WA2],[CA3,WA3]].forEach(([x,w]) =>
          doc.rect(x, y, w, TR).fillAndStroke(NAVY_LT, BORDER))
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(WHITE)
           .text('Categories / Benchmarks', CA1+6, y+8, { width: WA1-10 })
           .text('Team Member Comment', CA2+4, y+8, { width: WA2-8, align: 'center' })
           .text('Manager Comment', CA3+4, y+8, { width: WA3-8, align: 'center' })
        y += TR
      }

      const appendCommentsPage = () => {
        doc.addPage()
        y = MARGIN
        y = drawPageHeader(`Performance Evaluation — ${empName} — ${typeLabel}`, y)
        y += 14
        drawAppendixHeader()
        drawCommentsTableHeader()
      }

      drawCommentsTableHeader()

      const commentRow = (label, team, manager, opts = {}) => {
        const bg = opts.header ? NAVY_LT : opts.dark ? NAVY : opts.group ? SILVER : opts.sub ? GRAY : WHITE
        const fg = opts.header ? WHITE : opts.dark ? WHITE : opts.group ? NAVY : TEXT
        const fn = opts.bold || opts.group ? 'Helvetica-Bold' : 'Helvetica'
        const teamText = team || '—'
        const managerText = manager || '—'

        const labelHeight = doc.font(fn).fontSize(8.5)
          .heightOfString(label, { width: WA1 - 10 })
        const teamHeight = doc.font('Helvetica').fontSize(8.5)
          .heightOfString(teamText, { width: WA2 - 10 })
        const managerHeight = doc.font('Helvetica').fontSize(8.5)
          .heightOfString(managerText, { width: WA3 - 10 })

        const rowHeight = Math.max(CMT_H, Math.ceil(Math.max(labelHeight, teamHeight, managerHeight) + 14))
        const footerReserve = 120

        if (y + rowHeight > doc.page.height - MARGIN - footerReserve) {
          appendCommentsPage()
        }

        ;[[CA1,WA1],[CA2,WA2],[CA3,WA3]].forEach(([x,w]) =>
          doc.rect(x, y, w, rowHeight).fillAndStroke(bg, BORDER))
        doc.font(fn).fontSize(8.5).fillColor(fg)
           .text(label, CA1 + (opts.sub ? 20 : 6), y+5, { width: WA1-10 })
        doc.font('Helvetica').fontSize(8.5).fillColor(fg)
           .text(teamText, CA2+5, y+5, { width: WA2-10, align: 'left' })
           .text(managerText, CA3+5, y+5, { width: WA3-10, align: 'left' })
        y += rowHeight
      }

      commentRow('Productivity', '', '', { group: true, bold: true })
      commentRow('Individual KPI 1 (Job completed as per JD)', getSelfComment('kpi1'), getManagerComment('kpi1'), { sub: true })
      commentRow('Individual KPI 2 (Specify for next evaluation period)', '-', '-', { sub: true, italic: true })
      commentRow('Individual KPI 3 (Specify for next evaluation period)', '-', '-', { sub: true, italic: true })
      commentRow('Teamwork / Team KPI', getSelfComment('teamKpi'), getManagerComment('teamKpi'), { sub: true })

      commentRow('Quality', '', '', { group: true, bold: true })
      commentRow('Quality of Work', getSelfComment('qualityOfWork'), getManagerComment('qualityOfWork'), { sub: true })
      commentRow('Accuracy', getSelfComment('accuracy'), getManagerComment('accuracy'), { sub: true })
      commentRow('Customer Satisfaction', getSelfComment('customerSatisfaction'), getManagerComment('customerSatisfaction'), { sub: true })

      commentRow('Professional Behavior', '', '', { group: true, bold: true })
      commentRow('Embrace of MVV (Mission, Vision, Values)', getSelfComment('mvvEmbrace'), getManagerComment('mvvEmbrace'), { sub: true })
      commentRow('Human Relations & General Conduct', getSelfComment('humanRelations'), getManagerComment('humanRelations'), { sub: true })
      commentRow('Adherence to Employee Handbook / CR&R', '-', getManagerComment('adherenceCRR'), { sub: true })

      // Add Overall Comment row under Appendix A (Team Member / Manager)
      commentRow('Overall Comment', pe?.employeeComment || '-', pe?.overallComment || '-', { header: true })

      y += 16

      // ── Sections B–E: Strengths, Progress, Mistakes, Corrections ────────
      drawSectionBESection('SECTION B — Strengths & Superior Performance', pe?.strengths || '—')
      drawSectionBESection('SECTION C — Progress Achieved', pe?.progress || '—')
      drawSectionBESection('SECTION D — Mistakes / Inefficiencies', pe?.mistakes || '—')
      drawSectionBESection('SECTION E — Corrections / Goals', pe?.corrections || '—')

      y += 16

      // ── Check for page break before acknowledgement ─────────────
      const acknowledgeHeight = 86 // Acknowledgement box + signatures
      if (y + acknowledgeHeight > doc.page.height - MARGIN - 40) {
        doc.addPage()
        y = MARGIN
        y = drawPageHeader(`Performance Evaluation — ${empName} — ${typeLabel}`, y)
        y += 14
      }

      // ── Acknowledgement box ────────────────────────────────────
      const acknowledgementPrefix = 'I hereby certify that this performance evaluation has been discussed with me on '
      const acknowledgementSuffix = '.'
      doc.rect(MARGIN, y, CONTENT_W, 36).fillAndStroke(GOLD, GOLD_BD)
      doc.font('Helvetica-Bold').fontSize(8).fillColor(NAVY)
         .text('ACKNOWLEDGEMENT', MARGIN + 10, y + 7)
      doc.font('Helvetica').fontSize(8.5).fillColor(TEXT)
         .text(
          `${acknowledgementPrefix}${acknowledgementDateLabel}${acknowledgementSuffix}`,
           MARGIN + 10, y + 19, { width: CONTENT_W - 20 },
         )

      // Draw an underline beneath the actual date segment.
      const acknowledgementDateStartX = MARGIN + 10 + doc.widthOfString(acknowledgementPrefix)
      const acknowledgementDateWidth = doc.widthOfString(String(acknowledgementDateLabel || ''))
      const acknowledgementDateUnderlineY = y + 29
      doc.save()
      doc.strokeColor(TEXT).lineWidth(0.8)
      doc.moveTo(acknowledgementDateStartX, acknowledgementDateUnderlineY)
      doc.lineTo(acknowledgementDateStartX + acknowledgementDateWidth, acknowledgementDateUnderlineY)
      doc.stroke()
      doc.restore()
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
