import {
  createPerformanceEvaluation,
  submitSelfRating,
  submitSupervisorRating,
  submitEvaluator2Rating,
  submitEvaluator3Rating,
  agreeEvaluator2Rating,
  agreeEvaluator3Rating,
  requestDiscussion,
  requestDeliberationDiscussion,
  startDeliberation,
  bulkStartDeliberation,
  countEligibleForBulkDeliberation,
  markDeliberationDiscussionDone,
  confirmDeliberation,
  acknowledgeDeliberation,
  getDeliberationList,
  getDeliberationEvaluations,
  acknowledgePE,
  updateDisposition,
  scheduleDiscussion,
  markDiscussionDone,
  listPerformanceEvaluations,
  getMyPerformanceEvaluations,
  getPerformanceEvaluationById,
  getAssignedEvaluations,
  filterPEForEmployee,
  sendReminder,
  peNeedsCreate,
  saveDraft,
  recalculatePEScores,
} from './performance.service.js'

import Notification from '../notifications/notification.model.js'
import Log from '../logs/log.model.js'

import path from 'path'
import { fileURLToPath } from 'url'
import PerformanceEvaluation from './performanceEvaluation.model.js'
import User from '../auth/user.model.js'
import { logger } from '../../utils/logger.js'
import { sendEmail } from '../../utils/email.js'
import { createNotificationSafe } from '../notifications/notification.service.js'
import { logActivity } from '../../middleware/activityLogger.js'
import { getCache, setCache, clearCache, buildCacheKey } from '../../utils/cache.js'
import { formatDate, formatDateTime } from '../../utils/formatDate.js'
import mongoose from 'mongoose'
import { createScoreCorrectionService } from './administrativeScoreCorrection.service.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const getDisplayName = (user, fallback = 'User') => {
  const firstName = user?.personalInfo?.firstName?.trim?.() || ''
  const lastName = user?.personalInfo?.lastName?.trim?.() || ''
  const composed = `${firstName} ${lastName}`.trim()
  if (composed) return composed
  const fullName = user?.personalInfo?.fullName?.trim?.() || ''
  return fullName || user?.email || fallback
}

const getEvaluationLabel = (evaluationType) => {
  const normalized = String(evaluationType || 'performance').trim()
  if (!normalized) return 'Performance'
  return normalized
    .split(/[-_\s]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

const getAbsoluteAppUrl = (pathOrUrl) => {
  if (!pathOrUrl) return process.env.FRONTEND_URL || ''
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl
  const baseUrl = String(process.env.FRONTEND_URL || '').replace(/\/+$/, '')
  const pathValue = String(pathOrUrl).startsWith('/') ? pathOrUrl : `/${pathOrUrl}`
  return `${baseUrl}${pathValue}`
}

const scoreCorrectionService = () => createScoreCorrectionService(mongoose.connection.db)

export const administrativeScoreCorrectionController = async (req, res, next) => {
  try {
    const result = await scoreCorrectionService().apply(req.user.id, req.params.id, req.body)
    logActivity(req, `HR administrative score correction applied: ${result.correctionId}`, 'performance', req.params.id)
    res.status(200).json({ success: true, data: result })
  } catch (error) { next(error) }
}

export const listAdministrativeScoreCorrectionsController = async (req, res, next) => {
  try {
    const result = await scoreCorrectionService().list(req.user.id, req.params.id)
    res.status(200).json({ success: true, data: result })
  } catch (error) { next(error) }
}

export const rollbackAdministrativeScoreCorrectionController = async (req, res, next) => {
  try {
    const result = await scoreCorrectionService().rollback(req.user.id, req.params.correctionId, req.body?.reason)
    logActivity(req, `HR administrative score correction rolled back: ${req.params.correctionId}`, 'performance', req.params.id)
    res.status(200).json({ success: true, data: result })
  } catch (error) { next(error) }
}

export const createPEController =
  async (req, res, next) => {
    try {
      const {
        employeeId,
        evaluatorId,
        evaluator1Id,
        evaluator2Id,
        evaluator3Id,
        evaluatorCount,
        evaluationType,
        periodFrom,
        periodTo,
      } = req.body
      const adminId = req.user.id

      if (!employeeId || (!evaluatorId && !evaluator1Id) ||
          !evaluationType || !periodFrom || !periodTo)
        return res.status(400).json({
          message: 'employeeId, evaluator1Id/evaluatorId, evaluationType, periodFrom, periodTo are all required'
        })

      const pe = await createPerformanceEvaluation({
        employeeId,
        evaluatorId,
        evaluator1Id,
        evaluator2Id,
        evaluator3Id,
        evaluatorCount,
        evaluationType,
        periodFrom,
        periodTo,
        adminId,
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
      if (error.name === 'VersionError') {
        return res.status(409).json({ message: 'Rating was updated by another request. Please refresh and try again.' })
      }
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
      if (error.name === 'VersionError') {
        return res.status(409).json({ message: 'Rating was updated by another request. Please refresh and try again.' })
      }
      next(error)
    }
  }

export const evaluator2RatingController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { scores, comments, overallComment } = req.body
      const userId = req.user.id

      const pe = await submitEvaluator2Rating(
        id, scores, comments, overallComment, userId
      )

      logActivity(
        req,
        `Evaluator 2 rating submitted for PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      if (error.name === 'VersionError') {
        return res.status(409).json({ message: 'Rating was updated by another request. Please refresh and try again.' })
      }
      next(error)
    }
  }

export const evaluator3RatingController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { scores, comments, overallComment } = req.body
      const userId = req.user.id

      const pe = await submitEvaluator3Rating(
        id, scores, comments, overallComment, userId
      )

      logActivity(
        req,
        `Evaluator 3 rating submitted for PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      if (error.name === 'VersionError') {
        return res.status(409).json({ message: 'Rating was updated by another request. Please refresh and try again.' })
      }
      next(error)
    }
  }

export const agreeEvaluator2RatingController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const userId = req.user.id

      const pe = await agreeEvaluator2Rating(id, userId)

      logActivity(
        req,
        `Evaluator 2 agreed with supervisor rating for PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      if (error.name === 'VersionError') {
        return res.status(409).json({ message: 'Rating was updated by another request. Please refresh and try again.' })
      }
      next(error)
    }
  }

export const agreeEvaluator3RatingController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const userId = req.user.id

      const pe = await agreeEvaluator3Rating(id, userId)

      logActivity(
        req,
        `Evaluator 3 agreed with previous rating for PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      if (error.name === 'VersionError') {
        return res.status(409).json({ message: 'Rating was updated by another request. Please refresh and try again.' })
      }
      next(error)
    }
  }

export const requestDiscussionController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { reason } = req.body
      const userId = req.user.id

      const pe = await requestDiscussion(id, userId, reason)

      logActivity(
        req,
        `Discussion requested for PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: { discussionRequestedAt: pe.discussionRequestedAt } })
    } catch (error) {
      next(error)
    }
  }

export const startDeliberationController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const userId = req.user.id

      const pe = await startDeliberation(id, userId)

      logActivity(
        req,
        `Deliberation started for PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const bulkStartDeliberationController =
  async (req, res, next) => {
    try {
      const userId = req.user.id

      const result = await bulkStartDeliberation(userId, req.body?.countryOfEmployment)

      logActivity(
        req,
        `Bulk deliberation started for ${result.count} PEs`,
        'performance',
        null
      )

      clearCache()

      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

export const countEligibleForBulkDeliberationController =
  async (req, res, next) => {
    try {
      const result = await countEligibleForBulkDeliberation(req.query?.countryOfEmployment)
      
      // If blocked, return error with detailed message
      if (result.blocked) {
        return res.status(400).json({ 
          success: false, 
          error: result.reason,
          details: {
            notReadyCount: result.notReadyCount,
            blockerType: result.blockerType,
            blockingEvaluations: result.blockingEvaluations ?? [],
          }
        })
      }
      
      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

export const markDeliberationDiscussionDoneController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const doneBy = req.user.id

      const pe = await markDeliberationDiscussionDone(id, doneBy)

      logActivity(
        req,
        `Deliberation discussion marked done for PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const requestDeliberationDiscussionController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { reason } = req.body
      const userId = req.user.id

      const pe = await requestDeliberationDiscussion(id, userId, reason)

      logActivity(
        req,
        `Deliberation discussion requested for PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: { deliberationDiscussionRequestedAt: pe.deliberationDiscussionRequestedAt } })
    } catch (error) {
      next(error)
    }
  }

export const confirmDeliberationController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { deliberationScore, deliberationScores, deliberationComments, deliberationRemarks } = req.body
      const userId = req.user.id
      const user = req.user

      const pe = await confirmDeliberation(
        id,
        userId,
        deliberationScore,
        deliberationScores,
        deliberationComments,
        deliberationRemarks,
        user
      )

      logActivity(
        req,
        `Deliberation confirmed for PE: ${id}`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const deliberationListController =
  async (req, res, next) => {
    try {
      const userId = req.user.id
      const isHrAdmin = ['admin', 'super-admin', 'hr'].includes(String(req.user?.role ?? '').toLowerCase())
      const filters = req.query
      const result = await getDeliberationList(userId, isHrAdmin, filters)

      res.status(200).json({ success: true, ...result })
    } catch (error) {
      next(error)
    }
  }

export const acknowledgeDeliberationController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const userId = req.user.id
      const { acknowledgmentComment } = req.body

      const pe = await acknowledgeDeliberation(id, userId, acknowledgmentComment)

      logActivity(
        req,
        `Deliberation acknowledged by employee for PE: ${id}`,
        'performance',
        id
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
      const { acknowledgmentComment } = req.body
      
      const pe = await acknowledgePE(id, userId, acknowledgmentComment)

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
          message: 'disposition is required'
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
      const { scheduledAt, notes } = req.body
      const location = req.body.location ?? req.body.discussionLocation
      const adminId = req.user.id

      if (!scheduledAt || !location) {
        return res.status(400).json({
          message: 'scheduledAt and discussionLocation are required',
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

export const updateEvaluator2Controller =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { evaluator2Id } = req.body

      const pe = await PerformanceEvaluation.findById(id)
      if (!pe) {
        return res.status(404).json({ error: 'Performance evaluation not found' })
      }

      // Handle clearing evaluator (setting to null/empty)
      if (!evaluator2Id || evaluator2Id === '' || evaluator2Id === 'none') {
        // Validation: Cannot clear Evaluator 2 if Evaluator 3 exists (maintains ordering)
        if (pe.evaluator3Id) {
          return res.status(400).json({ 
            error: 'Cannot clear Evaluator 2 while Evaluator 3 is assigned. Please clear Evaluator 3 first.' 
          })
        }

        // Validation: Cannot clear Evaluator 2 if PE is in evaluator2-review status
        if (pe.status === 'evaluator2-review') {
          return res.status(400).json({ 
            error: 'Cannot clear Evaluator 2 while the evaluation is in evaluator2-review status. Complete or skip this stage first.' 
          })
        }

        const previousEvaluator = pe.evaluator2Id
        pe.evaluator2Id = null
        const assignedEvaluators = [pe.evaluator1Id, pe.evaluator2Id, pe.evaluator3Id].filter(Boolean)
        pe.evaluatorCount = assignedEvaluators.length

        // Recalculate scores after evaluator change to ensure consistency
        recalculatePEScores(pe)

        await pe.save()

        logActivity(
          req,
          `Evaluator 2 cleared (was ${previousEvaluator}) for PE: ${id}`,
          'performance',
          id
        )

        clearCache()
        return res.status(200).json({ success: true, data: pe })
      }

      // Verify new evaluator exists and is valid
      const newEvaluator = await User.findById(evaluator2Id)
      if (!newEvaluator) {
        return res.status(400).json({ error: 'New evaluator not found' })
      }

      // Verify evaluator2Id is different from existing evaluators
      const e1Id = String(pe.evaluator1Id || '')
      const e2Id = String(pe.evaluator2Id || '')
      const e3Id = String(pe.evaluator3Id || '')
      const newId = String(evaluator2Id)

      if (newId === e1Id || newId === e3Id) {
        return res.status(400).json({ error: 'Evaluator 2 must be different from other assigned evaluators' })
      }

      // Check if evaluator has already rated - warn but allow reassignment
      const hasRated = pe.evaluator2Scores && Object.values(pe.evaluator2Scores).some(s => s != null)
      if (hasRated && e2Id !== newId) {
        logger.warn(`Reassigning Evaluator 2 who has already rated for PE: ${id}. Previous ratings will be preserved. New evaluator will need to override if needed.`)
      }

      // Clear draft data for previous evaluator if different
      if (e2Id !== newId) {
        pe.draftEvaluator2Scores = undefined
        pe.draftEvaluator2Comments = undefined
        pe.draftEvaluator2OverallComment = undefined
        pe.draftEvaluator2SavedAt = undefined
        logger.info(`Cleared draft data for previous Evaluator 2 for PE: ${id}`)
      }

      // Store previous evaluator for audit
      const previousEvaluator = pe.evaluator2Id

      // Update Evaluator 2 and recalculate evaluatorCount
      pe.evaluator2Id = evaluator2Id
      const assignedEvaluators = [pe.evaluator1Id, pe.evaluator2Id, pe.evaluator3Id].filter(Boolean)
      pe.evaluatorCount = assignedEvaluators.length

      // Recalculate scores after evaluator change to ensure consistency
      recalculatePEScores(pe)

      await pe.save()

      logActivity(
        req,
        `Evaluator 2 reassigned from ${previousEvaluator} to ${evaluator2Id} for PE: ${id}`,
        'performance',
        id
      )

      // Send notification to new evaluator
      try {
        const employee = await User.findById(pe.employeeId).select('personalInfo.fullName personalInfo.firstName personalInfo.lastName email').lean()
        const employeeName = getDisplayName(employee, 'Employee')
        const evaluationTypeLabel = getEvaluationLabel(pe.evaluationType)
        const periodLabel = `${formatDate(pe.periodFrom)} — ${formatDate(pe.periodTo)}`

        // Only send notification if evaluator2Id is valid (not 'none')
        if (evaluator2Id && evaluator2Id !== 'none' && e2Id !== newId) {
          await createNotificationSafe({
            userId: evaluator2Id,
            type: 'pe_assigned',
            title: `Assigned as Evaluator 2 for ${employeeName}`,
            message: `You are assigned as Evaluator 2 for ${employeeName}'s ${evaluationTypeLabel} evaluation (${periodLabel}). No action is required until your review opens.`,
            link: '/employee/performance',
            eventKey: `pe_assigned_${id}_evaluator2_${evaluator2Id}`,
          })

          // Send email notification (fire-and-forget)
          sendEmail({
            to: newEvaluator.email || newEvaluator.contactInfo?.companyEmail || newEvaluator.contactInfo?.personalEmail,
            subject: `Assigned: ${employeeName} — ${evaluationTypeLabel} (${periodLabel})`,
            html: `
              <p>Hello ${getDisplayName(newEvaluator, 'Evaluator')},</p>
              <p>You are assigned as <strong>Evaluator 2</strong> for <strong>${employeeName}</strong>'s <strong>${evaluationTypeLabel}</strong> evaluation.</p>
              <p><strong>Period:</strong> ${periodLabel}</p>
              <p>No action is required yet. We will notify you when your review stage opens.</p>
              <p><a href="${getAbsoluteAppUrl('/employee/performance')}">View assignment</a></p>
              <p>Thank you,<br>HRIS Team</p>
            `,
          }).catch(err => logger.warn(`Failed to send evaluator reassignment email: ${err.message}`))
        }
      } catch (notifErr) {
        logger.warn(`Failed to create notification for evaluator reassignment: ${notifErr.message}`)
      }

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const updateEvaluator1Controller =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { evaluator1Id } = req.body

      const pe = await PerformanceEvaluation.findById(id)
      if (!pe) {
        return res.status(404).json({ error: 'Performance evaluation not found' })
      }

      // Handle clearing evaluator (setting to null/empty)
      if (!evaluator1Id || evaluator1Id === '' || evaluator1Id === 'none') {
        // Validation: Cannot clear Evaluator 1 if PE is in active status
        const activeStatuses = ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review']
        if (activeStatuses.includes(pe.status)) {
          return res.status(400).json({ 
            error: 'Cannot clear Evaluator 1 while the evaluation is in an active status. Complete or cancel the evaluation first.' 
          })
        }

        // Validation: Must clear E2 and E3 before clearing E1
        if (pe.evaluator2Id || pe.evaluator3Id) {
          return res.status(400).json({ 
            error: 'Cannot clear Evaluator 1 while Evaluator 2 or 3 is assigned. Please clear them first.' 
          })
        }

        const previousEvaluator = pe.evaluator1Id || pe.evaluatorId
        pe.evaluator1Id = null
        const assignedEvaluators = [pe.evaluator1Id, pe.evaluator2Id, pe.evaluator3Id].filter(Boolean)
        pe.evaluatorCount = assignedEvaluators.length

        // Recalculate scores after evaluator change to ensure consistency
        recalculatePEScores(pe)

        await pe.save()

        logActivity(
          req,
          `Evaluator 1 cleared (was ${previousEvaluator}) for PE: ${id}`,
          'performance',
          id
        )

        clearCache()
        return res.status(200).json({ success: true, data: pe })
      }

      // Verify new evaluator exists and is valid
      const newEvaluator = await User.findById(evaluator1Id)
      if (!newEvaluator) {
        return res.status(400).json({ error: 'New evaluator not found' })
      }

      // Verify evaluator1Id is different from existing evaluators
      const e1Id = String(pe.evaluator1Id || pe.evaluatorId || '')
      const e2Id = String(pe.evaluator2Id || '')
      const e3Id = String(pe.evaluator3Id || '')
      const newId = String(evaluator1Id)

      if (newId === e2Id || newId === e3Id) {
        return res.status(400).json({ error: 'Evaluator 1 must be different from other assigned evaluators' })
      }

      // Check if evaluator has already rated - warn but allow reassignment
      const hasRated = pe.scores && Object.values(pe.scores).some(s => s?.supervisor != null || s?.hr != null)
      if (hasRated && e1Id !== newId) {
        logger.warn(`Reassigning Evaluator 1 who has already rated for PE: ${id}. Previous ratings will be preserved. New evaluator will need to override if needed.`)
      }

      // Clear draft data for previous evaluator if different
      if (e1Id !== newId) {
        pe.draftSupervisorScores = undefined
        pe.draftSupervisorFactorComments = undefined
        pe.draftSupervisorSections = undefined
        pe.draftSupervisorOverallComment = undefined
        pe.draftSupervisorSavedAt = undefined
        logger.info(`Cleared draft data for previous Evaluator 1 for PE: ${id}`)
      }

      // Store previous evaluator for audit
      const previousEvaluator = pe.evaluator1Id || pe.evaluatorId

      // Update Evaluator 1 and recalculate evaluatorCount
      pe.evaluator1Id = evaluator1Id
      const assignedEvaluators = [pe.evaluator1Id, pe.evaluator2Id, pe.evaluator3Id].filter(Boolean)
      pe.evaluatorCount = assignedEvaluators.length

      // Recalculate scores after evaluator change to ensure consistency
      recalculatePEScores(pe)

      await pe.save()

      logActivity(
        req,
        `Evaluator 1 reassigned from ${previousEvaluator} to ${evaluator1Id} for PE: ${id}`,
        'performance',
        id
      )

      // Send notification to new evaluator
      try {
        const employee = await User.findById(pe.employeeId).select('personalInfo.fullName personalInfo.firstName personalInfo.lastName email').lean()
        const employeeName = getDisplayName(employee, 'Employee')
        const evaluationTypeLabel = getEvaluationLabel(pe.evaluationType)
        const periodLabel = `${formatDate(pe.periodFrom)} — ${formatDate(pe.periodTo)}`

        // Only send notification if evaluator1Id is valid (not 'none')
        if (evaluator1Id && evaluator1Id !== 'none' && e1Id !== newId) {
          await createNotificationSafe({
            userId: evaluator1Id,
            type: 'pe_assigned',
            title: `Assigned as Evaluator 1 for ${employeeName}`,
            message: `You are assigned as Evaluator 1 for ${employeeName}'s ${evaluationTypeLabel} evaluation (${periodLabel}). No action is required until the supervisor rating stage opens.`,
            link: '/employee/performance',
            eventKey: `pe_assigned_${id}_evaluator1_${evaluator1Id}`,
          })

          // Send email notification (fire-and-forget)
          sendEmail({
            to: newEvaluator.email || newEvaluator.contactInfo?.companyEmail || newEvaluator.contactInfo?.personalEmail,
            subject: `Assigned: ${employeeName} — ${evaluationTypeLabel} (${periodLabel})`,
            html: `
              <p>Hello ${getDisplayName(newEvaluator, 'Evaluator')},</p>
              <p>You are assigned as <strong>Evaluator 1</strong> for <strong>${employeeName}</strong>'s <strong>${evaluationTypeLabel}</strong> evaluation.</p>
              <p><strong>Period:</strong> ${periodLabel}</p>
              <p>No action is required yet. We will notify you when the supervisor rating stage opens.</p>
              <p><a href="${getAbsoluteAppUrl('/employee/performance')}">View assignment</a></p>
              <p>Thank you,<br>HRIS Team</p>
          `,
          }).catch(err => logger.warn(`Failed to send evaluator reassignment email: ${err.message}`))
        }
      } catch (notifErr) {
        logger.warn(`Failed to create notification for evaluator reassignment: ${notifErr.message}`)
      }

      clearCache()

      res.status(200).json({ success: true, data: pe })
    } catch (error) {
      next(error)
    }
  }

export const updateEvaluator3Controller =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { evaluator3Id } = req.body

      const pe = await PerformanceEvaluation.findById(id)
      if (!pe) {
        return res.status(404).json({ error: 'Performance evaluation not found' })
      }

      // Handle clearing evaluator (setting to null/empty)
      if (!evaluator3Id || evaluator3Id === '' || evaluator3Id === 'none') {
        // Validation: Cannot clear Evaluator 3 if PE is in evaluator3-review status
        if (pe.status === 'evaluator3-review') {
          return res.status(400).json({ 
            error: 'Cannot clear Evaluator 3 while the evaluation is in evaluator3-review status. Complete or skip this stage first.' 
          })
        }

        const previousEvaluator = pe.evaluator3Id
        pe.evaluator3Id = null
        const assignedEvaluators = [pe.evaluator1Id, pe.evaluator2Id, pe.evaluator3Id].filter(Boolean)
        pe.evaluatorCount = assignedEvaluators.length

        // Recalculate scores after evaluator change to ensure consistency
        recalculatePEScores(pe)

        await pe.save()

        logActivity(
          req,
          `Evaluator 3 cleared (was ${previousEvaluator}) for PE: ${id}`,
          'performance',
          id
        )

        clearCache()
        return res.status(200).json({ success: true, data: pe })
      }

      // Verify new evaluator exists and is valid
      const newEvaluator = await User.findById(evaluator3Id)
      if (!newEvaluator) {
        return res.status(400).json({ error: 'New evaluator not found' })
      }

      // Verify evaluator3Id is different from existing evaluators
      const e1Id = String(pe.evaluator1Id || pe.evaluatorId || '')
      const e2Id = String(pe.evaluator2Id || '')
      const e3Id = String(pe.evaluator3Id || '')
      const newId = String(evaluator3Id)

      if (newId === e1Id || newId === e2Id) {
        return res.status(400).json({ error: 'Evaluator 3 must be different from other assigned evaluators' })
      }

      // Validation: Evaluator 2 must exist before assigning Evaluator 3 (maintains ordering)
      if (!pe.evaluator2Id) {
        return res.status(400).json({ 
          error: 'Evaluator 2 must be assigned before assigning Evaluator 3. Please assign Evaluator 2 first.' 
        })
      }

      // Check if evaluator has already rated - warn but allow reassignment
      const hasRated = pe.evaluator3Scores && Object.values(pe.evaluator3Scores).some(s => s != null)
      if (hasRated && e3Id !== newId) {
        logger.warn(`Reassigning Evaluator 3 who has already rated for PE: ${id}. Previous ratings will be preserved. New evaluator will need to override if needed.`)
      }

      // Clear draft data for previous evaluator if different
      if (e3Id !== newId) {
        pe.draftEvaluator3Scores = undefined
        pe.draftEvaluator3Comments = undefined
        pe.draftEvaluator3OverallComment = undefined
        pe.draftEvaluator3SavedAt = undefined
        logger.info(`Cleared draft data for previous Evaluator 3 for PE: ${id}`)
      }

      // Store previous evaluator for audit
      const previousEvaluator = pe.evaluator3Id

      // Update Evaluator 3 and recalculate evaluatorCount
      pe.evaluator3Id = evaluator3Id
      const assignedEvaluators = [pe.evaluator1Id, pe.evaluator2Id, pe.evaluator3Id].filter(Boolean)
      pe.evaluatorCount = assignedEvaluators.length

      // Recalculate scores after evaluator change to ensure consistency
      recalculatePEScores(pe)

      await pe.save()

      logActivity(
        req,
        `Evaluator 3 reassigned from ${previousEvaluator} to ${evaluator3Id} for PE: ${id}`,
        'performance',
        id
      )

      // Send notification to new evaluator
      try {
        const employee = await User.findById(pe.employeeId).select('personalInfo.fullName personalInfo.firstName personalInfo.lastName email').lean()
        const employeeName = getDisplayName(employee, 'Employee')
        const evaluationTypeLabel = getEvaluationLabel(pe.evaluationType)
        const periodLabel = `${formatDate(pe.periodFrom)} — ${formatDate(pe.periodTo)}`

        // Only send notification if evaluator3Id is valid (not 'none')
        if (evaluator3Id && evaluator3Id !== 'none' && e3Id !== newId) {
          await createNotificationSafe({
            userId: evaluator3Id,
            type: 'pe_assigned',
            title: `Assigned as Evaluator 3 for ${employeeName}`,
            message: `You are assigned as Evaluator 3 for ${employeeName}'s ${evaluationTypeLabel} evaluation (${periodLabel}). No action is required until your review stage opens.`,
            link: '/employee/performance',
            eventKey: `pe_assigned_${id}_evaluator3_${evaluator3Id}`,
          })

          // Send email notification (fire-and-forget)
          sendEmail({
            to: newEvaluator.email || newEvaluator.contactInfo?.companyEmail || newEvaluator.contactInfo?.personalEmail,
            subject: `Assigned: ${employeeName} — ${evaluationTypeLabel} (${periodLabel})`,
            html: `
              <p>Hello ${getDisplayName(newEvaluator, 'Evaluator')},</p>
              <p>You are assigned as <strong>Evaluator 3</strong> for <strong>${employeeName}</strong>'s <strong>${evaluationTypeLabel}</strong> evaluation.</p>
              <p><strong>Period:</strong> ${periodLabel}</p>
              <p>No action is required yet. We will notify you when your review stage opens.</p>
              <p><a href="${getAbsoluteAppUrl('/employee/performance')}">View assignment</a></p>
              <p>Thank you,<br>HRIS Team</p>
          `,
          }).catch(err => logger.warn(`Failed to send evaluator reassignment email: ${err.message}`))
        }
      } catch (notifErr) {
        logger.warn(`Failed to create notification for evaluator reassignment: ${notifErr.message}`)
      }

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
      const cacheKey = buildCacheKey('performance:list', req.query)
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
      
      // Apply employee-role filtering for deliberation phase
      const filteredPe = filterPEForEmployee(pe, req.user.role)
      
      res.status(200).json({ success: true, data: filteredPe })
    } catch (error) {
      next(error)
    }
  }

export const assignedPEController = async (req, res, next) => {
  try {
    const userId = req.user?.id
    if (!userId) return res.status(200).json({ success: true, data: [] })

    const rows = await getAssignedEvaluations(userId)
    res.status(200).json({ success: true, data: rows })
  } catch (error) {
    next(error)
  }
}

export const renderPerformanceEvaluationPdf =
  async (pe, { blankTemplate = false } = {}) => {

      // Don't apply employee filtering for PDF export - deliberationScore should be visible in PDF
      // The PDF needs to show the final score including deliberation override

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
        emp?.personalInfo?.firstName && emp?.personalInfo?.lastName
          ? `${emp.personalInfo.firstName} ${emp.personalInfo.lastName}`
          : emp?.personalInfo?.fullName
          ?? emp?.personalInfo?.firstName
          ?? (blankTemplate ? '' : 'N/A')

      const getPersonName = (person, fallback = blankTemplate ? '' : '—') => {
        const pi = person?.personalInfo || {}
        if (pi.fullName && typeof pi.fullName === 'string' && pi.fullName.trim()) return pi.fullName.trim()
        if (pi.firstName && pi.lastName) return `${pi.firstName} ${pi.lastName}`
        return pi.firstName || fallback
      }

      const getPersonPosition = (person) =>
        person?.positionTitle
        || person?.employmentInfo?.positionTitle
        || person?.employmentInfo?.position
        || person?.employmentInfo?.jobTitle
        || (blankTemplate ? '' : '—')

      const getPersonNameAndPosition = (person, fallbackName = '—') =>
        `${getPersonName(person, fallbackName)} — ${getPersonPosition(person)}`

      // Prefer firstName + lastName, otherwise use firstName only for evaluator label
      let evaluatorName = null
      // prefer fullName, or firstName + lastName, otherwise use firstName only
      if (pe.evaluatorId?.personalInfo) {
        const pi = pe.evaluatorId.personalInfo
        if (pi.fullName && typeof pi.fullName === 'string' && pi.fullName.trim()) evaluatorName = pi.fullName.trim()
        else if (pi.firstName && pi.lastName) evaluatorName = `${pi.firstName} ${pi.lastName}`
        else evaluatorName = pi.firstName || null
      }

      // If still not found but evaluatorId exists, fetch the user and use their first+last or first name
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

      evaluatorName = evaluatorName || (blankTemplate ? '' : '—')

      const formatPdfDate = (dateInput) => {
        try {
          if (!dateInput) {
            return ''
          }
          
          // If it's already a Date object, use it directly
          let dateObj = dateInput instanceof Date ? dateInput : null
          
          // If it's a string, parse it
          if (!dateObj && typeof dateInput === 'string') {
            dateObj = new Date(dateInput)
          }
          
          // If it's a number (timestamp), convert it
          if (!dateObj && typeof dateInput === 'number') {
            dateObj = new Date(dateInput)
          }
          
          // If it's an object with $date property (MongoDB format)
          if (!dateObj && typeof dateInput === 'object') {
            if (dateInput.$date) {
              dateObj = new Date(dateInput.$date)
            }
          }
          
          // Last attempt: try to coerce it
          if (!dateObj) {
            dateObj = new Date(dateInput)
          }
          
          // Check if the date is valid
          if (!dateObj || isNaN(dateObj.getTime())) {
            return ''
          }
          
          // Format the date
          const formatter = new Intl.DateTimeFormat('en-US', {
            timeZone: process.env.TZ || 'Asia/Manila',
            day: '2-digit',
            month: 'short',
            year: '2-digit',
          })
          
          const parts = formatter.formatToParts(dateObj).reduce((acc, part) => {
            if (part.type !== 'literal') acc[part.type] = part.value
            return acc
          }, {})
          
          return `${parts.day}-${parts.month}-${parts.year}`
        } catch (error) {
          return ''
        }
      }

      const fmt = d => formatPdfDate(d) || (blankTemplate ? '' : '—')

      const typeLabel =
        pe.evaluationType === '1st-month' ? '1st Month' :
        pe.evaluationType === '3rd-month' ? '3rd Month' :
        pe.evaluationType === '5th-month' ? '5th Month' :
        pe.evaluationType === 'annual'    ? 'Annual'    :
        pe.evaluationType ?? (blankTemplate ? '' : '—')

      const dispositionLabel =
        pe.disposition === 'fail'       ? 'Fail' :
        pe.disposition === 'next-pe'    ? 'Proceed to Next PE' :
        pe.disposition === 'regularize' ? 'For Regularization' : '___'

      const scoreSelf = key =>
        pe?.scores?.[key]?.self != null ? String(pe.scores[key].self) : (blankTemplate ? '' : '-')
      const scoreMgr = key => {
        // Prefer HR score when present (HR-only review saved under .hr), else use supervisor
        const s = pe?.scores?.[key] ?? {}
        if (s?.hr != null) return String(s.hr)
        if (s?.supervisor != null) return String(s.supervisor)
        return blankTemplate ? '' : '-'
      }

      /**
       * getPDFFactorScore: Returns the factor score using the multi-evaluator fallback chain.
       * Fallback priority: deliberationScores (if set) → evaluator3 → evaluator2 → evaluator1 supervisor
       * @param {Object} pe - The performance evaluation object
       * @param {string} factorKey - The factor key (e.g., 'kpi1', 'qualityOfWork')
       * @returns {string} - The score as a string, or '-' if no value found
       */
      const getPDFFactorScore = (pe, factorKey) => {
        // If HR has set deliberation scores (override), use those first
        if (pe?.deliberationScores && pe.deliberationScores[factorKey] != null) {
          return String(pe.deliberationScores[factorKey])
        }
        // Check evaluator3 first (highest priority)
        if (pe?.evaluator3Scores && pe.evaluator3Scores[factorKey] != null) {
          return String(pe.evaluator3Scores[factorKey])
        }
        // Fall back to evaluator2
        if (pe?.evaluator2Scores && pe.evaluator2Scores[factorKey] != null) {
          return String(pe.evaluator2Scores[factorKey])
        }
        // Fall back to evaluator1 supervisor or HR
        const s = pe?.scores?.[factorKey] ?? {}
        if (s?.hr != null) return String(s.hr)
        if (s?.supervisor != null) return String(s.supervisor)
        // Return '-' if no value found
        return blankTemplate ? '' : '-'
      }

      /**
       * getOriginalPDFFactorScore: Returns the factor score WITHOUT deliberationScores (for comparison).
       * Fallback priority: evaluator3 → evaluator2 → evaluator1 supervisor (no deliberationScores)
       * @param {Object} pe - The performance evaluation object
       * @param {string} factorKey - The factor key (e.g., 'kpi1', 'qualityOfWork')
       * @returns {string} - The score as a string, or '-' if no value found
       */
      const getOriginalPDFFactorScore = (pe, factorKey) => {
        // Check evaluator3 first (highest priority)
        if (pe?.evaluator3Scores && pe.evaluator3Scores[factorKey] != null) {
          return String(pe.evaluator3Scores[factorKey])
        }
        // Fall back to evaluator2
        if (pe?.evaluator2Scores && pe.evaluator2Scores[factorKey] != null) {
          return String(pe.evaluator2Scores[factorKey])
        }
        // Fall back to evaluator1 supervisor or HR
        const s = pe?.scores?.[factorKey] ?? {}
        if (s?.hr != null) return String(s.hr)
        if (s?.supervisor != null) return String(s.supervisor)
        // Return '-' if no value found
        return '-'
      }

      /**
       * getPDFScoreDisplay: Determines what scores to display in the PDF based on PE status and deliberation.
       * Returns object with displayScore, grade, evaluatedScore, deliberationScore, showBoth.
       *
       * Universal rule: If deliberationScore is set, it takes priority over recalculated totals.
       *
       * Case 1 (deliberationScore set): show deliberationScore (HR's explicit decision)
       * Case 2 (completed, scores equal): show resolvedTotal only
       * Case 3 (completed, scores differ): show both evaluated and deliberation scores
       * Case 4 (not completed, no deliberationScore): show resolvedTotal only
       *
       * Grade label always derives from deliberationScore if set, else resolvedTotal.
       *
       * @param {Object} pe - The performance evaluation object
       * @param {number} resolvedTotal - The total score computed with evaluator override precedence
       * @returns {Object} - { displayScore, grade, evaluatedScore, deliberationScore, showBoth, remarks }
       */
      const getPDFScoreDisplay = (pe, resolvedTotal, originalTotal) => {
        const getGradeFromScore = (score) => {
          if (score == null) return 'E'
          if (score >= 100) return 'S'
          if (score >= 95) return 'A+'
          if (score >= 90) return 'A-'
          if (score >= 85) return 'B+'
          if (score >= 80) return 'B-'
          if (score >= 75) return 'C'
          if (score >= 70) return 'D'
          return 'E'
        }

        // Case 1: Deliberation score is set (HR override) - takes priority regardless of status
        if (pe.deliberationScore != null) {
          // If deliberationScore differs from originalTotal (without deliberation), show both
          if (pe.deliberationScore !== originalTotal) {
            return {
              displayScore: pe.deliberationScore,
              grade: getGradeFromScore(pe.deliberationScore),
              evaluatedScore: originalTotal,
              deliberationScore: pe.deliberationScore,
              showBoth: true,
              remarks: pe.deliberationRemarks || null,
            }
          }
          // If equal, just show deliberationScore (no need to show both)
          return {
            displayScore: pe.deliberationScore,
            grade: getGradeFromScore(pe.deliberationScore),
            evaluatedScore: null,
            deliberationScore: null,
            showBoth: false,
            remarks: null,
          }
        }

        // Case 2: Completed, no deliberationScore set - show resolvedTotal
        if (pe.status === 'completed') {
          return {
            displayScore: resolvedTotal ?? '—',
            grade: getGradeFromScore(resolvedTotal),
            evaluatedScore: null,
            deliberationScore: null,
            showBoth: false,
            remarks: null,
          }
        }

        // Case 3: Not completed, no deliberationScore - show resolvedTotal
        return {
          displayScore: resolvedTotal ?? '—',
          grade: getGradeFromScore(resolvedTotal),
          evaluatedScore: null,
          deliberationScore: null,
          showBoth: false,
          remarks: null,
        }
      }

      const getSelfComment = key =>
        pe?.factorComments?.[key]
        || pe?.selfFactorComments?.[key]
        || pe?.selfComments?.[key]
        || (blankTemplate ? '' : '-')
      const getManagerComment = key => {
        // Build stacked history of comments with labels
        const lines = []

        // Always include Supervisor comment
        const supervisorComment = pe?.supervisorFactorComments?.[key] || pe?.managerFactorComments?.[key] || pe?.managerComments?.[key]
        if (supervisorComment) {
          lines.push(`Supervisor: ${supervisorComment}`)
        }

        // Include Evaluator 2 comment only if they overrode (not just agreed)
        const evaluator2Comment = pe?.evaluator2FactorComments?.[key]
        const evaluator2Agreed = pe?.evaluator2AgreedWithEvaluator1 === true
        if (evaluator2Comment && !evaluator2Agreed) {
          lines.push(`Evaluator 2: ${evaluator2Comment}`)
        }

        // Include Evaluator 3 comment only if they overrode (not just agreed)
        const evaluator3Comment = pe?.evaluator3FactorComments?.[key]
        const evaluator3Agreed = pe?.evaluator3AgreedWithEvaluator2 === true
        if (evaluator3Comment && !evaluator3Agreed) {
          lines.push(`Evaluator 3: ${evaluator3Comment}`)
        }

        // Include HR comment only for adherenceCRR (HR-only factor) or if HR overrode this factor
        const hrComment = pe?.hrFactorComments?.[key]
        const isHROnlyFactor = key === 'adherenceCRR'
        if (hrComment && (isHROnlyFactor || pe?.hrOverride?.[key])) {
          lines.push(`HR: ${hrComment}`)
        }

        // Include Deliberation comment if it exists
        const deliberationComment = pe?.deliberationComments?.[key]
        if (deliberationComment) {
          lines.push(`Deliberation: ${deliberationComment}`)
        }

        return lines.length > 0 ? lines.join('\n') : (blankTemplate ? '' : '-')
      }

      const selfTotalComment    = pe?.factorComments?.total || pe?.selfTotalComment || (blankTemplate ? '' : '-')
      const managerTotalComment =
        pe?.managerTotalComment || pe?.supervisorTotalComment || pe?.remarks || (blankTemplate ? '' : '-')

      const selfTotal = blankTemplate ? '' : pe.totalSelfScore != null
        ? String(pe.totalSelfScore)
        : (() => {
            const isLeadership = pe.isLeadershipRole || false
            const keys = isLeadership
              ? ['kpi1', 'teamKpi', 'leadership',
                 'qualityOfWork', 'accuracy', 'customerSatisfaction',
                 'mvvEmbrace', 'adherenceCRR', 'humanRelations']
              : ['kpi1', 'teamKpi',
                 'qualityOfWork', 'accuracy', 'customerSatisfaction',
                 'mvvEmbrace', 'adherenceCRR', 'humanRelations']
            const t = keys.reduce((s, k) => (
              s + (pe?.scores?.[k]?.self ?? 0)
            ), 0)
            return t || (blankTemplate ? '' : '-')
          })()

      const footerDate = formatPdfDate(new Date())

      // Compute original manager total WITHOUT deliberationScore (for comparison)
      const originalManagerTotal = (() => {
        const isLeadership = pe.isLeadershipRole || false
        const keys = isLeadership
          ? ['kpi1', 'teamKpi', 'leadership',
             'qualityOfWork', 'accuracy', 'customerSatisfaction',
             'mvvEmbrace', 'adherenceCRR', 'humanRelations']
          : ['kpi1', 'teamKpi',
             'qualityOfWork', 'accuracy', 'customerSatisfaction',
             'mvvEmbrace', 'adherenceCRR', 'humanRelations']
        return keys.reduce((sum, k) => {
          const val = Number(getOriginalPDFFactorScore(pe, k))
          return sum + (Number.isFinite(val) ? val : 0)
        }, 0)
      })()

      // Compute manager total using evaluator override precedence
      // If deliberationScore is set (HR override), use that directly to ensure TOTAL matches exactly
      const managerTotalComputed = (() => {
        if (pe?.deliberationScore != null) {
          return Number(pe.deliberationScore);
        }
        return originalManagerTotal
      })()

      // Use the getPDFScoreDisplay helper to determine what to display
      // Pass originalManagerTotal for comparison to detect if deliberation changed the score
      const scoreDisplay = blankTemplate
        ? { displayScore: '', grade: '', showBoth: false }
        : getPDFScoreDisplay(pe, managerTotalComputed, originalManagerTotal)
      const finalDisplayScore = scoreDisplay.displayScore
      const finalGrade = scoreDisplay.grade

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
      const MUTED_LIGHT = '#9ca3af'
      const WHITE   = '#ffffff'
      const GOLD    = '#f5f0e8'
      const GOLD_BD = '#d4c5a0'

      const logoCandidates = [
        // User-specified path
        'C:\\Users\\stephanie\\Desktop\\HRIS\\HRIS-V2\\client\\src\\components\\images\\darklogo.png',
        // Bundled with server (always available in deployment)
        path.resolve(__dirname, '../../assets/darklogo.png'),
        // Built client dist (available after npm run build)
        path.resolve(__dirname, '../../../../client/dist/darklogo.png'),
        path.resolve(__dirname, '../../../client/dist/darklogo.png'),
        // Local dev: client/public relative to server root
        path.resolve(__dirname, '../../../../client/public/darklogo.png'),
        path.resolve(__dirname, '../../../client/public/darklogo.png'),
        path.resolve(__dirname, '../../client/public/darklogo.png'),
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
      const drawSectionBESection = (headerText, subtitle, content) => {
        const isEmpty = !content || content === '—' || (typeof content === 'string' && content.trim() === '')

        const contentHeight = isEmpty
          ? 0
          : doc.font('Helvetica').fontSize(8.5)
              .heightOfString(content, { width: CONTENT_W - 20 })

        const boxHeight = isEmpty ? 20 : Math.max(24, contentHeight + 12)
        // Header bar is taller when subtitle is present
        const headerBarH = subtitle ? 28 : 20
        const totalNeeded = headerBarH + boxHeight + 8

        // footerReserve: only reserve space for the actual footer line (~30pt)
        // totalNeeded already includes the full computed height of this section
        const FOOTER_SAFE = 30
        const pageBottom = doc.page.height - MARGIN - FOOTER_SAFE

        if (y + totalNeeded > pageBottom) {
          // If totalNeeded itself is larger than a full page, allow it to render anyway
          // (content that tall will just run to the next natural page break)
          if (totalNeeded < doc.page.height - MARGIN * 2 - FOOTER_SAFE) {
            doc.addPage()
            y = MARGIN
            y = drawPageHeader(`Performance Evaluation — ${empName} — ${typeLabel}`, y)
            y += 6
          }
        }

        // Draw single navy header bar (title + subtitle inside)
        doc.rect(MARGIN, y, CONTENT_W, headerBarH).fillAndStroke(NAVY, NAVY)
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor(WHITE)
           .text(headerText, MARGIN + 8, y + 6)
        if (subtitle) {
          doc.font('Helvetica-Oblique').fontSize(7.5).fillColor('#b0c4de')
             .text(subtitle, MARGIN + 8, y + 20, { width: CONTENT_W - 16 })
        }
        y += headerBarH

        // Draw content box
        doc.rect(MARGIN, y, CONTENT_W, boxHeight).fillAndStroke(GRAY, BORDER)
        doc.font('Helvetica').fontSize(8.5).fillColor(isEmpty ? MUTED : TEXT)
           .text(isEmpty ? '—' : content, MARGIN + 10, y + (isEmpty ? 6 : 8), { width: CONTENT_W - 20 })
        y += boxHeight + 4
      }

/** Page footer removed per request */

      // ═══════════════════════════════════════════════════════════
      //  PAGE 1
      // ═══════════════════════════════════════════════════════════
      let y = MARGIN
      y = drawPageHeader('Performance Evaluation Form', y)
      y += 4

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
            .text(lVal || (blankTemplate ? '' : '—'), MARGIN + LBL_W + 5, y + 6, { width: COL_W - LBL_W - 10 })
          doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY)
            .text(rLabel, MARGIN + COL_W + 5, y + 6, { width: LBL_W - 8 })
          doc.font('Helvetica').fontSize(9).fillColor(TEXT)
            .text(rVal || (blankTemplate ? '' : '—'), MARGIN + COL_W + LBL_W + 5, y + 6, { width: COL_W - LBL_W - 10 })
        y += ROW_H
      }

      // --- Date Hired: dateOfEmployment is now populated ---
      const formatDisplayDate = (employee) => {
        const raw =
          employee?.dateOfEmployment
          || employee?.employmentInfo?.dateOfEmployment
          || employee?.employmentInfo?.hireDate
          || null

        if (!raw) return blankTemplate ? '' : '—'
        let v = raw
        if (v && typeof v === 'object' && !(v instanceof Date)) {
          v = v.$date ?? null
          if (v && typeof v === 'object') v = v.$numberLong ?? null
          if (!v) return blankTemplate ? '' : '—'
        }
        const d = new Date(v)
        return Number.isNaN(d.getTime())
          ? (blankTemplate ? '' : '—')
          : formatPdfDate(d) || (blankTemplate ? '' : '—')
      };

      // --- Classification: pulled directly from employee.classification, same as Employee Records page ---
      const getClassification = (empObj) => {
        // Match Employee Records page logic: display classification directly
        return empObj?.classification || (blankTemplate ? '' : '—')
      };

      const getDiscussionCompletedLabel = (date) =>
        date ? formatPdfDate(date) : 'Not yet completed'

      drawInfoRow(
        'Name',           empName,
        'Date Hired',     formatDisplayDate(emp),
      )
      drawInfoRow('Position', emp?.positionTitle ?? '', 'Department', emp?.department ?? '')
      drawInfoRow('Classification', getClassification(emp), 'Evaluator', evaluatorName)
      drawInfoRow(
        'Evaluation Type',
        typeLabel,
        'Period Covered',
        blankTemplate ? '' : `${fmt(pe.periodFrom)} – ${fmt(pe.periodTo)}`,
      )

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

          // Render colored c/HR badge appended in the label column
          if (opts.hrBadge) {
            const labelX = C1 + (opts.sub ? 20 : 6)
            const labelW = doc.font(fn).fontSize(8.5).widthOfString(label)
            const badgeX = labelX + labelW + 4
            const badgeY = y + 4
            const badgeW = 26
            const badgeH = 11
            if (badgeX + badgeW < C1 + W1 - 4) {
              doc.rect(badgeX, badgeY, badgeW, badgeH).fill('#1a3a5c')
              doc.font('Helvetica-Bold').fontSize(7).fillColor(WHITE)
                 .text('c/HR', badgeX, badgeY + 2, { width: badgeW, align: 'center' })
            }
          }

          doc.font('Helvetica-Bold').fontSize(9)
            .fillColor(opts.dark ? WHITE : NAVY)
            .text(max != null ? String(max) : '', C2+2, y+4, { width: W2-4, align: 'center' })
          doc.font('Helvetica').fontSize(8.5).fillColor(opts.dark ? WHITE : TEXT)
           .text(self ?? '', C3+2, y+5, { width: W3-4, align: 'center' })
           .text(mgr  ?? '', C4+2, y+5, { width: W4-4, align: 'center' })
        y += TR
      }

      // Productivity section - dynamic based on leadership role
      const isLeadership = pe.isLeadershipRole || false
      const kpi1Max = isLeadership ? 10 : 30
      // Productivity = KPI 1 + (Leadership for leadership roles) + Team KPI.
      // Regular: 30 + 0 + 10 = 40 · Leadership: 10 + 20 + 10 = 40
      const productivityMax = kpi1Max + (isLeadership ? 20 : 0) + 10
      
      criteriaRow('Productivity', productivityMax, '', '', { group: true, bold: true })
      criteriaRow(`Individual KPI 1 (Job completed as per JD) - Max: ${kpi1Max}`, null, scoreSelf('kpi1'), getPDFFactorScore(pe, 'kpi1'), { sub: true })
      criteriaRow('Individual KPI 2 (Specify for next evaluation period)', null, blankTemplate ? '' : '-', blankTemplate ? '' : '-', { sub: true, italic: true })
      criteriaRow('Individual KPI 3 (Specify for next evaluation period)', null, blankTemplate ? '' : '-', blankTemplate ? '' : '-', { sub: true, italic: true })
      
      if (isLeadership) {
        criteriaRow('Leadership (Leadership and people management capabilities)', null, scoreSelf('leadership'), getPDFFactorScore(pe, 'leadership'), { sub: true })
      }
      
      criteriaRow('Teamwork / Team KPI', null, scoreSelf('teamKpi'), getPDFFactorScore(pe, 'teamKpi'), { sub: true })

      criteriaRow('Quality', 30, '', '', { group: true, bold: true })
      criteriaRow('Quality of Work', null, scoreSelf('qualityOfWork'), getPDFFactorScore(pe, 'qualityOfWork'), { sub: true })
      criteriaRow('Accuracy', null, scoreSelf('accuracy'), getPDFFactorScore(pe, 'accuracy'), { sub: true })
      criteriaRow('Customer Satisfaction', null, scoreSelf('customerSatisfaction'), getPDFFactorScore(pe, 'customerSatisfaction'), { sub: true })

      criteriaRow('Professional Behavior', 30, '', '', { group: true, bold: true })
      criteriaRow('Embrace of MVV (Mission, Vision, Values)', null, scoreSelf('mvvEmbrace'), getPDFFactorScore(pe, 'mvvEmbrace'), { sub: true })
      criteriaRow('Human Relations & General Conduct', null, scoreSelf('humanRelations'), getPDFFactorScore(pe, 'humanRelations'), { sub: true })
      criteriaRow('Adherence to Employee Handbook / CR&R', null, blankTemplate ? '' : '-', getPDFFactorScore(pe, 'adherenceCRR'), { sub: true, hrBadge: true })
      criteriaRow(
        'TOTAL', 100,
        String(selfTotal),
        blankTemplate ? '' : (String(managerTotalComputed) || '—'),
        { dark: true, bold: true },
      )

      y += 12

      // ══ EVALUATION RESULT CARD ════════════════════════════════
      const sigW = CONTENT_W / 3
      const rbW  = CONTENT_W / 3

      // Layout constants for the legend + result rows so they align column-to-column
      const cellGap = 8  // gap between result cells and also vertical gap after legend
      const resultRowH = 50

      // Outer rounded card that wraps the entire Evaluation Result area
      const outerPad = 16
      const headerH = 20

      // Legend internal sizing
      const legendCardPad = 8
      const legendCardH = 26
      const legendCardTotal = legendCardPad + legendCardH + legendCardPad

      const outerInnerHeight = headerH + legendCardTotal + cellGap + resultRowH + outerPad
      // Draw outer rounded card
      doc.rect(MARGIN, y, CONTENT_W, outerInnerHeight).fillAndStroke(WHITE, BORDER)

      // Draw the navy header bar inside outer card (rounded corners are already on outer)
      doc.rect(MARGIN, y, CONTENT_W, headerH).fillAndStroke(NAVY, NAVY)
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(WHITE)
        .text('EVALUATION RESULT', MARGIN + 10, y + 6)

      // compute inner left and width for inner components
      const innerLeft = MARGIN + outerPad
      const innerWidth = CONTENT_W - outerPad * 2

      // three equal result cards that exactly fit the inner legend width
      const cellW = (innerWidth - cellGap * 2) / 3

      // compute column X positions for result boxes inside inner area
      const colX = [
        innerLeft,
        innerLeft + cellW + cellGap,
        innerLeft + (cellW + cellGap) * 2,
      ]

      // Legend card positioned inside outer card
      let innerY = y + headerH + 8
      doc.rect(innerLeft, innerY, innerWidth, legendCardTotal).fillAndStroke('#fffef5', '#eadfbe')
      doc.font('Helvetica-Bold').fontSize(8).fillColor(NAVY)
        .text('SCORING LEGEND:', innerLeft + legendCardPad, innerY + 4)

      const legendBadges = [
        { grade: 'S',  range: '100', bg: '#1a3a5c' },
        { grade: 'A+', range: '95-99',  bg: '#0f6e56' },
        { grade: 'A-', range: '90-94',  bg: '#1d9e75' },
        { grade: 'B+', range: '85-89',  bg: '#3b6d11' },
        { grade: 'B-', range: '80-84',  bg: '#639922' },
        { grade: 'C',  range: '75-79',  bg: '#ba7517' },
        { grade: 'D',  range: '70-74',  bg: '#ea580c' },
        { grade: 'E',  range: '69 & below', bg: '#dc2626' },
      ]

      // Badge sizing and centered 4x2 grid inside legend card
      const badgeW  = 19
      const badgeH  = 10
      const rangeW  = 40
      const itemW   = badgeW + 6 + rangeW
      const itemCellW = innerWidth / 4
      const rowGap = 2
      const row1Y = innerY + legendCardPad + 6
      const row2Y = row1Y + badgeH + rowGap

      legendBadges.forEach((b, i) => {
        const col = i % 4
        const rowY = i < 4 ? row1Y : row2Y
        const bx = innerLeft + (col * itemCellW) + Math.round((itemCellW - itemW) / 2)
        doc.rect(bx, rowY, badgeW, badgeH).fillAndStroke(b.bg, b.bg)
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor(WHITE)
          .text(b.grade, bx, rowY + 2, { width: badgeW, align: 'center' })
        doc.font('Helvetica').fontSize(7.5).fillColor(TEXT)
          .text(b.range, bx + badgeW + 5, rowY + 1, { width: rangeW })
      })

      // move innerY past legend
      innerY += legendCardTotal
      innerY += cellGap

      // draw 3 result cards inside inner area
      const isDispositionEligible =
        ['Contractual', 'Fixed Term'].includes(pe.classification) || pe.classification === 'Probationary'

      const gradeColorMap = {
        'S':  '#1a3a5c',
        'A+': '#0f6e56',
        'A-': '#1d9e75',
        'B+': '#3b6d11',
        'B-': '#639922',
        'C':  '#713f12',
        'D':  '#ea580c',
        'E':  '#dc2626',
      }

      const resultBoxes = [
        { label: 'FINAL SCORE',     value: String(finalDisplayScore ?? '___'), big: true  },
        { label: 'EQUIVALENT RANK', value: blankTemplate ? '' : (finalGrade || '___'), big: true  },
        { label: 'DISPOSITION',     value: blankTemplate ? '' : (isDispositionEligible ? dispositionLabel : 'N/A'), big: false },
      ]

      resultBoxes.forEach((box, i) => {
        const cellX = colX[i]
        // rounded white card
        doc.rect(cellX, innerY, cellW, resultRowH).fillAndStroke(WHITE, BORDER)
          // label (small, muted, uppercase)
          doc.font('Helvetica-Bold').fontSize(7.5).fillColor(MUTED)
            .text(box.label.toUpperCase(), cellX + 2, innerY + 8, { width: cellW - 4, align: 'center' })
          // value (large, centered)
          const valSize = box.big ? 20 : 13
        const isRank = box.label === 'EQUIVALENT RANK'
        const valColor = isRank && gradeColorMap[box.value] ? gradeColorMap[box.value] : NAVY
        if (box.label === 'DISPOSITION') {
           doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY)
             .text(box.value, cellX + 6, innerY + 30, {
               width: cellW - 12,
               align: 'center',
               lineBreak: false,
             })
        } else if (box.value) {
           doc.font('Helvetica-Bold').fontSize(valSize).fillColor(valColor)
             .text(box.value, cellX, innerY + 27, { width: cellW, align: 'center' })
        }
      })

      // advance y past outer card
      y += outerInnerHeight

      // ══ SIGNATURES CARD (separate, with gap) ═════════════════
      const cardGap = 14   // gap between the two cards
      y += cardGap

      // signature cells spanning the full content width (aligned with Section A)
      const sigRowH = 52
      const sigCellGap = cellGap
      const sigCardPad = 8
      const sigCellPad = 6
      const sigCellW = Math.round((CONTENT_W - sigCardPad * 2 - sigCellGap * 2) / 3)
      const sigColX = [
        MARGIN + sigCardPad,
        MARGIN + sigCardPad + sigCellW + sigCellGap,
        MARGIN + sigCardPad + (sigCellW + sigCellGap) * 2,
      ]
      // signature layout tweaks (shared)
      const sigLabelOffset = 8
      const sigLineBottomGap = 10
      // explicit default underline width (adjustable). The actual line width
      // will be clamped to the cell width minus padding and to a reasonable minimum.
      const sigUnderlineDefault = 120
      const sigLineWidth = Math.max(24, Math.min(sigCellW - 24, sigUnderlineDefault))

      ;["Employee's Name & Signature + Date",
        'Supervisor / Manager + Date',
        'Check and Noted By (HR) + Date',
      ].forEach((lbl, i) => {
        const cellX = sigColX[i]
        // draw individual signature cell
        doc.rect(cellX, y, sigCellW, sigRowH).fillAndStroke(GRAY, BORDER)
        // place label at bottom of cell
        const labelY = y + sigRowH - sigLabelOffset
        // center underline horizontally and place it just above the bottom label
        const lineW = sigLineWidth
        const lineX = cellX + Math.round((sigCellW - lineW) / 2)
        const lineY = labelY - sigLineBottomGap
        doc.moveTo(lineX, lineY).lineTo(lineX + lineW, lineY)
          .strokeColor(TEXT).lineWidth(0.8).stroke()
        // label at bottom (respect inner padding)
        doc.font('Helvetica').fontSize(7).fillColor(MUTED)
          .text(lbl, cellX + sigCellPad, labelY, { width: sigCellW - sigCellPad * 2, align: 'center' })
      })

        y += sigRowH + sigCardPad + 8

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
      const CMT_H = HEADER_H

      const drawCommentsTableHeader = () => {
        ;[[CA1,WA1],[CA2,WA2],[CA3,WA3]].forEach(([x,w]) =>
          doc.rect(x, y, w, HEADER_H).fillAndStroke(NAVY_LT, BORDER))
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(WHITE)
           .text('Categories / Benchmarks', CA1+6, y+8, { width: WA1-10 })
           .text('Team Member Comment', CA2+4, y+8, { width: WA2-8, align: 'center' })
           .text('Manager Comment', CA3+4, y+8, { width: WA3-8, align: 'center' })
        y += HEADER_H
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
        const teamText = opts.group ? (team || '') : (team || (blankTemplate ? '' : '—'))
        const managerText = opts.group ? (manager || '') : (manager || (blankTemplate ? '' : '—'))

        const labelHeight = doc.font(fn).fontSize(8.5)
          .heightOfString(label, { width: WA1 - 10 })
        const teamHeight = doc.font('Helvetica').fontSize(8.5)
          .heightOfString(teamText, { width: WA2 - 10 })
        const managerHeight = doc.font('Helvetica').fontSize(8.5)
          .heightOfString(managerText, { width: WA3 - 10 })

        const rowHeight = opts.group ? TR : Math.max(CMT_H, Math.ceil(Math.max(labelHeight, teamHeight, managerHeight) + 14))

        const FOOTER_SAFE = 30
        if (y + rowHeight > doc.page.height - MARGIN - FOOTER_SAFE) {
          appendCommentsPage()
        }

        ;[[CA1,WA1],[CA2,WA2],[CA3,WA3]].forEach(([x,w]) =>
          doc.rect(x, y, w, rowHeight).fillAndStroke(bg, BORDER))
        doc.font(fn).fontSize(8.5).fillColor(fg)
           .text(label, CA1 + (opts.sub ? 20 : 6), y+5, { width: WA1-10 })

        // c/HR badge in label column
        if (opts.hrBadge) {
          const labelX = CA1 + (opts.sub ? 20 : 6)
          const labelW = doc.font(fn).fontSize(8.5).widthOfString(label)
          const badgeX = labelX + labelW + 4
          const badgeY = y + 4
          const badgeW = 26
          const badgeH = 11
          if (badgeX + badgeW < CA1 + WA1 - 4) {
            doc.rect(badgeX, badgeY, badgeW, badgeH).fill('#1a3a5c')
            doc.font('Helvetica-Bold').fontSize(7).fillColor(WHITE)
               .text('c/HR', badgeX, badgeY + 2, { width: badgeW, align: 'center' })
          }
        }

        doc.font('Helvetica').fontSize(8.5).fillColor(fg)
           .text(teamText, CA2+5, y+5, { width: WA2-10, align: 'justify' })
           .text(managerText, CA3+5, y+5, { width: WA3-10, align: 'justify' })
        y += rowHeight
      }

      commentRow('Productivity', '', '', { group: true, bold: true })
      commentRow('Individual KPI 1 (Job completed as per JD)', getSelfComment('kpi1'), getManagerComment('kpi1'), { sub: true })
      if (pe.isLeadershipRole) {
        commentRow('Leadership (Leadership and people management capabilities)', getSelfComment('leadership'), getManagerComment('leadership'), { sub: true })
      }
      commentRow('Teamwork / Team KPI (Contribution to team KPI targets)', getSelfComment('teamKpi'), getManagerComment('teamKpi'), { sub: true })

      commentRow('Quality', '', '', { group: true, bold: true })
      commentRow('Quality of Work', getSelfComment('qualityOfWork'), getManagerComment('qualityOfWork'), { sub: true })
      commentRow('Accuracy', getSelfComment('accuracy'), getManagerComment('accuracy'), { sub: true })
      commentRow('Customer Satisfaction', getSelfComment('customerSatisfaction'), getManagerComment('customerSatisfaction'), { sub: true })

      commentRow('Professional Behavior', '', '', { group: true, bold: true })
      commentRow('Embrace of MVV (Mission, Vision, Values)', getSelfComment('mvvEmbrace'), getManagerComment('mvvEmbrace'), { sub: true })
      commentRow('Human Relations & General Conduct', getSelfComment('humanRelations'), getManagerComment('humanRelations'), { sub: true })
      commentRow('Adherence to Employee Handbook / CR&R', blankTemplate ? '' : '-', getManagerComment('adherenceCRR'), { sub: true, hrBadge: true })
      commentRow(
        'Overall Comment',
        pe?.employeeComment || (blankTemplate ? '' : '—'),
        pe?.overallComment || (blankTemplate ? '' : '—'),
        { sub: true },
      )

      y += 8

      // ── Sections B–E: Strengths, Progress, Mistakes, Corrections ────────
      drawSectionBESection('SECTION B — Progress Achieved', 'in attaining goals established during the previous rating period, as applicable', pe?.progress || (blankTemplate ? '' : '—'))
      drawSectionBESection('SECTION C — JOB STRENGTHS and SUPERIOR PERFORMANCE', '(For S and A ratings)', pe?.strengths || (blankTemplate ? '' : '—'))
      drawSectionBESection('SECTION D — Areas for Improvement', 'during the period including the impact of such to his work/Department/Company, (For C to E ratings)', pe?.mistakes || (blankTemplate ? '' : '—'))
      drawSectionBESection('SECTION E — Plan Moving Forward', 'established for the next performance period either in terms of performance and/or behaviour.', pe?.corrections || (blankTemplate ? '' : '—'))

      let sectionCode = 70 // 'F'
      if (pe?.evaluator2OverallComment) {
        drawSectionBESection(`Evaluator 2 Overall Comment`, '', pe?.evaluator2OverallComment)
      }
      if (pe?.evaluator3OverallComment) {
        drawSectionBESection(`Evaluator 3 Overall Comment`, '', pe?.evaluator3OverallComment)
      }

      // ── Employee Comment (if present) ─────────────────────────
      if (pe?.acknowledgmentComment && pe.acknowledgmentComment.trim()) {
        drawSectionBESection('Acknowledge Comment', '', pe.acknowledgmentComment)
      }

      y += 8

      // ── Check for page break before acknowledgement ─────────────
      const acknowledgeHeight = 88 // Acknowledgement box + discussion attendees + signatures (Section A has 1 row)
      if (y + acknowledgeHeight > doc.page.height - MARGIN - 40) {
        doc.addPage()
        y = MARGIN
        y = drawPageHeader(`Performance Evaluation — ${empName} — ${typeLabel}`, y)
        y += 14
      }

      // ── Acknowledgement box ────────────────────────────────────
      const ackHasDiscussion = !!pe?.discussionDoneAt || !!pe?.deliberationDiscussionDoneAt
      const ackBoxHeight = ackHasDiscussion ? 60 : 48
      doc.rect(MARGIN, y, CONTENT_W, ackBoxHeight).fillAndStroke('#fffef5', '#d4c5a0')

      // Title
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(NAVY)
         .text('ACKNOWLEDGEMENT', MARGIN + 10, y + 8)

      // First line — "I hereby certify..."
      const ackPrefix = 'I hereby certify that this performance evaluation has been discussed with me on '
      const discussionDate = pe?.discussionDoneAt || pe?.deliberationDiscussionDoneAt
      
      // Format the date
      let ackDateLabel = '______________________'
      if (discussionDate) {
        try {
          const dateObj = discussionDate instanceof Date ? discussionDate : new Date(discussionDate)
          if (!isNaN(dateObj.getTime())) {
            // Format as DD-MMM-YY (e.g., 09-Jul-26)
            const day = String(dateObj.getDate()).padStart(2, '0')
            const month = dateObj.toLocaleString('en-US', { month: 'short' })
            const year = String(dateObj.getFullYear()).slice(-2)
            ackDateLabel = `${day}-${month}-${year}`
          }
        } catch (err) {
          // If date formatting fails, use blank line
        }
      }
      
      doc.font('Helvetica').fontSize(8.5).fillColor(TEXT)
         .text(`${ackPrefix}${ackDateLabel}.`, MARGIN + 10, y + 21, { width: CONTENT_W - 20 })

      // Underline beneath the date — measured after font is set
      const ackPrefixW = doc.widthOfString(ackPrefix)
      const ackDateW   = doc.widthOfString(String(ackDateLabel))
      doc.save()
         .strokeColor(TEXT).lineWidth(0.6)
         .moveTo(MARGIN + 10 + ackPrefixW, y + 29)
         .lineTo(MARGIN + 10 + ackPrefixW + ackDateW, y + 29)
         .stroke()
         .restore()

      // Second line — discussion attendees
      if (ackHasDiscussion) {
        const discussionEvaluator = pe?.discussionDoneBy || pe?.deliberationDiscussionDoneBy || pe?.evaluator1Id
        const attendeesText = `${getPersonNameAndPosition(pe?.employeeId, empName)} (Employee) and ${getPersonNameAndPosition(discussionEvaluator, evaluatorName)} (Evaluator 1)`
        
        doc.font('Helvetica').fontSize(8.5).fillColor(TEXT)
           .text(
             `Discussion completed on ${ackDateLabel}, attended by ` +
             `${attendeesText}.`,
             MARGIN + 10, y + 36, { width: CONTENT_W - 20 }
           )
      } else {
        doc.font('Helvetica').fontSize(8.5).fillColor(MUTED)
           .text('Discussion not yet completed.', MARGIN + 10, y + 36, { width: CONTENT_W - 20 })
      }

      y += ackBoxHeight + 6;

      // ══ DELIBERATION SECTION (if scores differ) ════════════════
      if (scoreDisplay.showBoth) {
        const deliberationBoxHeight = 36
        doc.rect(MARGIN, y, CONTENT_W, deliberationBoxHeight).fillAndStroke('#f5f0e8', '#d4c5a0')

        // Score line — bold, navy
        const showDeliberation = scoreDisplay.deliberationScore != null && scoreDisplay.deliberationScore !== scoreDisplay.evaluatedScore;
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(NAVY)
           .text(
             showDeliberation
               ? `Deliberation Final Score: ${scoreDisplay.deliberationScore}`
               : `Final Score: ${scoreDisplay.evaluatedScore ?? '—'}`,
             MARGIN + 10, y + 8
           )

        // Note line — regular, TEXT (not muted, not blue)
        doc.font('Helvetica-Oblique').fontSize(8).fillColor(TEXT)
           .text(
             'This final score reflects a decision made during management deliberation, which may differ from the originally evaluated score.',
             MARGIN + 10, y + 20, { width: CONTENT_W - 20 }
           )

        y += deliberationBoxHeight + 8
      }

      // ── Signatures page 2 (dynamic based on evaluator count) ──────────────────────────────────────
      const evaluatorCount = pe?.evaluatorCount || 1

      // Row 1 is always the same: Employee, Supervisor/Manager, HR
      const row1Labels = [
        "Employee's Name & Signature + Date",
        'Supervisor / Manager + Date',
        'Check and Noted By (HR) + Date',
      ]
      const row1CellCount = 3
      const row1CellW = Math.round((CONTENT_W - sigCardPad * 2 - sigCellGap * 2) / 3)
      const row1SigLineWidth = Math.max(24, Math.min(row1CellW - 24, sigUnderlineDefault))

      // Calculate row 1 cell positions (same as original)
      const row1ColX = [
        MARGIN + sigCardPad,
        MARGIN + sigCardPad + row1CellW + sigCellGap,
        MARGIN + sigCardPad + (row1CellW + sigCellGap) * 2,
      ]

      // Draw row 1
      row1Labels.forEach((lbl, i) => {
        const cellX = row1ColX[i]
        doc.rect(cellX, y, row1CellW, sigRowH).fillAndStroke(GRAY, BORDER)
        const labelY = y + sigRowH - sigLabelOffset
        const lineW = row1SigLineWidth
        const lineX = cellX + Math.round((row1CellW - lineW) / 2)
        const lineY = labelY - sigLineBottomGap
        doc.moveTo(lineX, lineY).lineTo(lineX + lineW, lineY)
          .strokeColor(TEXT).lineWidth(0.8).stroke()
        doc.font('Helvetica').fontSize(7).fillColor(MUTED)
          .text(lbl, cellX + sigCellPad, labelY, { width: row1CellW - sigCellPad * 2, align: 'center' })
      })

      let currentY = y + sigRowH + sigCellGap

      // Row 2 based on evaluator count
      let row2Labels = []
      if (evaluatorCount >= 3) {
        row2Labels = [
          'Evaluator 2 Name & Signature + Date',
          'Evaluator 3 Name & Signature + Date',
          'Vice President Name & Signature + Date',
        ]
      } else if (evaluatorCount === 2) {
        row2Labels = [
          'Evaluator 2 Name & Signature + Date',
          'Vice President Name & Signature + Date',
        ]
      } else {
        row2Labels = [
          'Vice President Name & Signature + Date',
        ]
      }

      if (row2Labels.length > 0) {
        // Use the same cell width as row 1 for consistency
        const row2CellW = row1CellW
        const row2SigLineWidth = row1SigLineWidth

        // Calculate row 2 cell positions - center them based on number of cells
        const row2ColX = []
        if (row2Labels.length === 1) {
          // Center single cell
          row2ColX.push(MARGIN + sigCardPad + (row1CellW + sigCellGap)) // Center position
        } else if (row2Labels.length === 2) {
          // Two cells: left and right positions
          row2ColX.push(MARGIN + sigCardPad)
          row2ColX.push(MARGIN + sigCardPad + (row1CellW + sigCellGap) * 2)
        } else {
          // Three cells: same as row 1
          row2ColX.push(MARGIN + sigCardPad)
          row2ColX.push(MARGIN + sigCardPad + row1CellW + sigCellGap)
          row2ColX.push(MARGIN + sigCardPad + (row1CellW + sigCellGap) * 2)
        }

        // Draw row 2
        row2Labels.forEach((lbl, i) => {
          const cellX = row2ColX[i]
          doc.rect(cellX, currentY, row2CellW, sigRowH).fillAndStroke(GRAY, BORDER)
          const labelY = currentY + sigRowH - sigLabelOffset
          const lineW = row2SigLineWidth
          const lineX = cellX + Math.round((row2CellW - lineW) / 2)
          const lineY = labelY - sigLineBottomGap
          doc.moveTo(lineX, lineY).lineTo(lineX + lineW, lineY)
            .strokeColor(TEXT).lineWidth(0.8).stroke()
          doc.font('Helvetica').fontSize(7).fillColor(MUTED)
            .text(lbl, cellX + sigCellPad, labelY, { width: row2CellW - sigCellPad * 2, align: 'center' })
        })

        currentY += sigRowH + sigCardPad
      }

      y = currentY + 8

      // ── Add footer to all pages (before ending doc) ────────────────────────────────
      const footerClassification = emp?.classification || (blankTemplate ? '' : '—')
      const pageCount = doc.bufferedPageRange().count
      for (let i = 0; i < pageCount; i++) {
        doc.switchToPage(i)
        // footer separator line at bottom of each page (within safe margin zone)
        // PAGE_H - MARGIN = 797 is the bottom margin boundary, so place at -20 from that
        const footerY = PAGE_H - MARGIN - 20
        doc.moveTo(MARGIN, footerY).lineTo(MARGIN + CONTENT_W, footerY)
          .strokeColor(BORDER).lineWidth(0.5).stroke()
        // footer text: Madison Performance Evaluation — Employee Name | Classification — Page X of Y
        const footerText = `Madison Performance Evaluation — ${empName} | ${footerClassification} — Page ${i + 1} of ${pageCount}`
        doc.font('Helvetica').fontSize(8).fillColor(MUTED)
          .text(footerText, MARGIN, footerY + 4, { width: CONTENT_W, align: 'center', lineGap: 0 })
      }

      return await new Promise((resolve, reject) => {
        doc.on('end', () => {
          const buf = Buffer.concat(chunks)
          const cleanName = ((empName && empName !== 'N/A') ? empName : 'Employee').replace(/\s+/g, '_')
          const cleanType = pe.evaluationType?.replace(/-/g, '_') || 'Evaluation'
          const year = new Date().getFullYear()
          resolve({
            buffer: buf,
            filename: `PE_${cleanName}_${cleanType}_${year}.pdf`,
          })
        })
        doc.on('error', reject)
        doc.end()
      })
  }

export const exportPEPdfController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const pe = await getPerformanceEvaluationById(
        id, req.user.id, req.user.role
      )
      const { buffer, filename } = await renderPerformanceEvaluationPdf(pe)
      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
      res.status(200).send(buffer)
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
      // Authorization: allow if requester is admin/hr OR the assigned evaluator for this PE
      try {
        const pe = await PerformanceEvaluation.findById(id).select('evaluator1Id evaluator2Id evaluator3Id').lean()
        if (!pe) return res.status(404).json({ error: 'Performance evaluation not found' })

        const requesterId = String(req.user?.id)
        const requesterRole = String(req.user?.role ?? '')

        const isAdminOrHr = ['admin', 'super-admin', 'hr'].includes(requesterRole)
        const isEvaluator1 = requesterId && pe.evaluator1Id && requesterId === String(pe.evaluator1Id)
        const isEvaluator2 = requesterId && pe.evaluator2Id && requesterId === String(pe.evaluator2Id)
        const isEvaluator3 = requesterId && pe.evaluator3Id && requesterId === String(pe.evaluator3Id)
        const isAssignedEvaluator = isEvaluator1 || isEvaluator2 || isEvaluator3

        if (!isAdminOrHr && !isAssignedEvaluator) {
          return res.status(403).json({ error: 'Not authorized to send reminders for this evaluation' })
        }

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

export const saveDraftController =
  async (req, res, next) => {
    try {
      const { id } = req.params
      const { formType, data } = req.body
      const userId = req.user.id

      if (!formType || !data) {
        return res.status(400).json({ error: 'formType and data are required' })
      }

      const result = await saveDraft(id, formType, data, userId, req.user.role)

      // Handle warning case (status changed)
      if (result.warning) {
        return res.status(200).json({ success: true, warning: result.warning })
      }

      res.status(200).json({ success: true, data: result.data })
    } catch (err) {
      logger.error(
        `saveDraftController failed: ${err.message} | evaluationId=${req.params?.id} | formType=${req.body?.formType} | status=${err?.status || 400}`
      )
      res.status(err.status || 400).json({ error: err.message || 'Failed to save draft' })
    }
  }

export const deletePEController =
  async (req, res, next) => {
    try {
      const { id } = req.params

      const pe = await PerformanceEvaluation.findById(id)
      if (!pe) {
        return res.status(404).json({ error: 'Performance evaluation not found' })
      }

      // Store employee info for logging
      const employeeId = pe.employeeId
      const evaluationType = pe.evaluationType
      const status = pe.status

      // Delete related notifications (all PE-related notification types)
      const peNotificationTypes = [
        'pe_created', 'pe_submitted', 'pe_rated', 'pe_acknowledged', 'pe_rejected',
        'pe_triggered', 'pe_due_soon', 'pe_acknowledgement_reminder', 'pe_self_rated', 'pe_completed', 'pe_failed',
        'pe_under_review', 'pe_under_review_employee', 'pe_assigned', 'pe_evaluator2_assigned', 'pe_evaluator3_assigned',
        'pe_evaluator3_review', 'pe_hr_review_complete',
        'pe_discussion_scheduled', 'pe_discussion_done', 'pe_disposition',
        'pe_evaluator_override', 'pe_deliberation_override', 'pe_evaluator2_completed',
        'pe_discussion_requested', 'pe_deliberation_discussion_requested',
        'supervisor_rating_reminder', 'evaluator2_rating_reminder', 'evaluator3_rating_reminder',
        'pe_sla_warning_self_rating', 'pe_sla_warning_supervisor_rating',
        'pe_sla_warning_evaluator2', 'pe_sla_warning_evaluator3',
        'pe_sla_warning_acknowledgment', 'pe_sla_warning_discussion',
        'pe_sla_breach_self_rating', 'pe_sla_breach_supervisor_rating',
        'pe_sla_breach_evaluator2', 'pe_sla_breach_evaluator3',
        'pe_sla_breach_acknowledgment', 'pe_sla_breach_discussion'
      ];

      const notificationsDeleted = await Notification.deleteMany({
        $or: [
          { type: { $in: peNotificationTypes }, eventKey: { $regex: String(id) } },
          { type: { $in: peNotificationTypes }, link: { $regex: String(id) } }
        ]
      })

      // Delete related logs
      const logsDeleted = await Log.deleteMany({
        resource: 'PerformanceEvaluation',
        resourceId: String(id)
      })

      // Delete the PE
      await PerformanceEvaluation.findByIdAndDelete(id)

      logActivity(
        req,
        `Performance evaluation deleted: ${id} (Employee: ${employeeId}, Type: ${evaluationType}, Status: ${status}, Notifications: ${notificationsDeleted.deletedCount}, Logs: ${logsDeleted.deletedCount})`,
        'performance',
        id
      )

      clearCache()

      res.status(200).json({
        success: true,
        message: 'Performance evaluation deleted successfully',
        data: {
          id,
          employeeId,
          evaluationType,
          status,
          notificationsDeleted: notificationsDeleted.deletedCount,
          logsDeleted: logsDeleted.deletedCount
        }
      })
    } catch (error) {
      next(error)
    }
  }

export const peNeedsCreateController =
  async (req, res, next) => {
    try {
      const cacheKey = 'performance:needs-create'
      const cached = getCache(cacheKey)
      if (cached) return res.status(200).json(cached)

      const result = await peNeedsCreate()
      const responseData = {
        success: true,
        data: result,
      }

      setCache(cacheKey, responseData, 60)
      res.status(200).json(responseData)
    } catch (error) {
      next(error)
    }
  }
