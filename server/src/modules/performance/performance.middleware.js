import PerformanceEvaluation from './performanceEvaluation.model.js'
import User from '../auth/user.model.js'

export const hasAdminOrHrRole = (user) => {
  const normalizedRole = String(user?.role ?? '').trim().toLowerCase()
  const normalizedRoles = Array.isArray(user?.roles)
    ? user.roles.map((role) => String(role ?? '').trim().toLowerCase())
    : []

  return ['admin', 'super-admin', 'hr'].includes(normalizedRole) ||
    normalizedRoles.some((role) => ['admin', 'super-admin', 'hr'].includes(role))
}

const isSupervisorOrManagerTitle = (positionTitle) => {
  if (!positionTitle || typeof positionTitle !== 'string') return false
  const normalized = positionTitle.toLowerCase()
  return normalized.includes('supervisor') || normalized.includes('manager')
}

/**
 * Middleware factory: requireEvaluatorAccess(evaluatorField)
 *
 * Loads the full PE by req.params.id and grants access to:
 *   - HR Admin (role: hr, admin, or super-admin), or
 *   - the user whose ID matches pe[evaluatorField]
 *
 * Attaches req.pe (full lean document) to avoid redundant DB queries in the controller.
 * Returns 404 if PE not found, 403 if caller is neither HR Admin nor the assigned evaluator.
 *
 * Requirements: 13.1, 13.2, 13.8
 */
export const requireEvaluatorAccess = (field) => async (req, res, next) => {
  try {
    const pe = await PerformanceEvaluation.findById(req.params.id).lean()

    if (!pe) {
      return res.status(404).json({ message: 'PE not found' })
    }

    const isHrAdmin = hasAdminOrHrRole(req.user)
    // Support both req.user.id (JWT payload) and req.user._id (Mongoose document)
    const userId = (req.user?._id ?? req.user?.id)?.toString()
    const isEvaluator = pe[field]?.toString() === userId

    if (!isHrAdmin && !isEvaluator) {
      return res.status(403).json({
        message: `Access requires HR Admin or the assigned ${field}`,
      })
    }

    // Cache full PE document for downstream controllers — avoids redundant DB round-trips
    req.pe = pe
    return next()
  } catch (error) {
    return next(error)
  }
}

/**
 * Middleware: requireAnyAssignedEvaluator
 *
 * Allows access to HR Admin or any of the three assigned evaluators (evaluator1Id, evaluator2Id, evaluator3Id).
 * Requires req.pe to be pre-loaded OR loads it from the database using req.params.id.
 * Returns 404 if PE not found, 403 if caller is neither HR Admin nor an assigned evaluator.
 *
 * Requirements: 13.3, 13.8
 */
export const requireAnyAssignedEvaluator = async (req, res, next) => {
  try {
    let pe = req.pe

    // If PE not already loaded, fetch it
    if (!pe) {
      pe = await PerformanceEvaluation.findById(req.params.id).lean()
      if (!pe) {
        return res.status(404).json({ message: 'PE not found' })
      }
      req.pe = pe
    }

    const isHrAdmin = hasAdminOrHrRole(req.user)
    // Support both req.user._id (Mongoose) and req.user.id (JWT payload)
    const userId = (req.user?._id ?? req.user?.id)?.toString()

    // Check if user is one of the assigned evaluators
    const isAssignedEvaluator = [pe.evaluator1Id, pe.evaluator2Id, pe.evaluator3Id]
      .filter(Boolean)
      .map(String)
      .includes(userId)

    if (!isHrAdmin && !isAssignedEvaluator) {
      return res.status(403).json({
        message: 'Access restricted to HR Admin or assigned evaluators',
      })
    }

    return next()
  } catch (error) {
    return next(error)
  }
}

export const requireDiscussionRole = async (req, res, next) => {
  try {
    const isAdmin = hasAdminOrHrRole(req.user)

    // The JWT only carries { id, role, email } — positionTitle is not a token
    // claim, so load the user from the DB to check the title (matches the
    // service-level check in scheduleDiscussion).
    let isSupervisorOrManager = false
    if (!isAdmin) {
      const user = await User.findById(req.user?.id).select('positionTitle').lean()
      isSupervisorOrManager = isSupervisorOrManagerTitle(user?.positionTitle)
    }

    if (isAdmin || isSupervisorOrManager) {
      return next()
    }

    return res.status(403).json({
      message: 'Requires HR Admin, Supervisor, or Manager role'
    })
  } catch (error) {
    next(error)
  }
}
