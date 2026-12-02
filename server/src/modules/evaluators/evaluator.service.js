import User from '../auth/user.model.js'
import { logger } from '../../utils/logger.js'
import { sendEmail } from '../../utils/email.js'

const getDisplayName = (user, fallback = 'User') => {
  const firstName = user?.personalInfo?.firstName?.trim?.() || ''
  const lastName = user?.personalInfo?.lastName?.trim?.() || ''
  const composed = `${firstName} ${lastName}`.trim()
  if (composed) return composed
  const fullName = user?.personalInfo?.fullName?.trim?.() || ''
  return fullName || user?.email || fallback
}

const getAbsoluteAppUrl = (pathOrUrl) => {
  if (!pathOrUrl) return process.env.FRONTEND_URL || ''
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl
  const baseUrl = String(process.env.FRONTEND_URL || '').replace(/\/+$/, '')
  const path = String(pathOrUrl).startsWith('/') ? pathOrUrl : `/${pathOrUrl}`
  return `${baseUrl}${path}`
}

/**
 * Get all users marked as evaluators with their slot assignments
 */
export const getEvaluators = async () => {
  try {
    const evaluators = await User.find({ isEvaluator: true })
      .select('_id email personalInfo employmentInfo positionTitle department evaluatorAssignment isActive isEvaluator isLeadershipRole')
      .lean()
    
    return evaluators
  } catch (error) {
    logger.error('Error fetching evaluators:', error)
    throw error
  }
}

/**
 * Get evaluator assignment for a specific employee
 */
export const getEmployeeEvaluatorAssignment = async (employeeId) => {
  try {
    const employee = await User.findById(employeeId)
      .select('_id evaluatorAssignment')
      .lean()
    
    if (!employee) {
      throw Object.assign(
        new Error('Employee not found'),
        { status: 404 }
      )
    }
    
    return employee.evaluatorAssignment || { slot1: null, slot2: null, slot3: null }
  } catch (error) {
    logger.error('Error fetching employee evaluator assignment:', error)
    throw error
  }
}

/**
 * Mark an employee as an evaluator
 */
export const addEvaluator = async (userId) => {
  try {
    const user = await User.findById(userId)
    
    if (!user) {
      throw Object.assign(
        new Error('User not found'),
        { status: 404 }
      )
    }
    
    if (!user.isActive || user.terminatedAt) {
      throw Object.assign(
        new Error('Cannot mark inactive or terminated employee as evaluator'),
        { status: 400 }
      )
    }
    
    if (user.isEvaluator) {
      throw Object.assign(
        new Error('User is already marked as an evaluator'),
        { status: 409 }
      )
    }
    
    user.isEvaluator = true
    await user.save()
    
    return user
  } catch (error) {
    logger.error('Error adding evaluator:', error)
    throw error
  }
}

/**
 * Set the explicit leadership-role override for an evaluator.
 *
 * @param {string} userId
 * @param {boolean|null} isLeadershipRole - true = Leadership KPI on next PE,
 *   false = standard factors, null = auto-detect (evaluator pool => leadership)
 */
export const updateEvaluatorLeadership = async (userId, isLeadershipRole) => {
  try {
    const user = await User.findById(userId)

    if (!user) {
      throw Object.assign(
        new Error('User not found'),
        { status: 404 }
      )
    }

    if (!user.isEvaluator) {
      throw Object.assign(
        new Error('User is not marked as an evaluator'),
        { status: 409 }
      )
    }

    user.isLeadershipRole = isLeadershipRole === null ? null : !!isLeadershipRole
    await user.save()

    return user
  } catch (error) {
    logger.error('Error updating evaluator leadership:', error)
    throw error
  }
}


/**
 * Remove evaluator status from a user
 */
export const removeEvaluator = async (userId) => {
  try {
    const user = await User.findById(userId)
    
    if (!user) {
      throw Object.assign(
        new Error('User not found'),
        { status: 404 }
      )
    }
    
    if (!user.isEvaluator) {
      throw Object.assign(
        new Error('User is not marked as an evaluator'),
        { status: 409 }
      )
    }
    
    user.isEvaluator = false
    // Reset the leadership pin to Auto: once out of the pool the pin is
    // meaningless, and a stale true would silently add the Leadership KPI to
    // the next PE even after re-adding the user later.
    user.isLeadershipRole = null
    // Keep the user's own evaluatorAssignment intact: leaving the pool as an
    // evaluator is unrelated to who evaluates them, and wiping it would break
    // the auto-populate of their own next PE (evaluator1Id required).
    await user.save()
    
    // Clear this evaluator from all other employee assignments
    await User.updateMany(
      { 
        'evaluatorAssignment.slot1': userId 
      },
      { $set: { 'evaluatorAssignment.slot1': null } }
    )
    await User.updateMany(
      { 
        'evaluatorAssignment.slot2': userId 
      },
      { $set: { 'evaluatorAssignment.slot2': null } }
    )
    await User.updateMany(
      { 
        'evaluatorAssignment.slot3': userId 
      },
      { $set: { 'evaluatorAssignment.slot3': null } }
    )
    
    return user
  } catch (error) {
    logger.error('Error removing evaluator:', error)
    throw error
  }
}

/**
 * Clear all assignments for an inactive evaluator
 * This should be called when an evaluator becomes inactive
 */
export const clearInactiveEvaluatorAssignments = async (userId) => {
  try {
    await User.updateMany(
      { 
        'evaluatorAssignment.slot1': userId 
      },
      { $set: { 'evaluatorAssignment.slot1': null } }
    )
    await User.updateMany(
      { 
        'evaluatorAssignment.slot2': userId 
      },
      { $set: { 'evaluatorAssignment.slot2': null } }
    )
    await User.updateMany(
      { 
        'evaluatorAssignment.slot3': userId 
      },
      { $set: { 'evaluatorAssignment.slot3': null } }
    )
    
    logger.info(`Cleared assignments for inactive evaluator: ${userId}`)
  } catch (error) {
    logger.error('Error clearing inactive evaluator assignments:', error)
    throw error
  }
}

/**
 * Update evaluator slot assignment for an employee
 */
export const updateEvaluatorAssignment = async (employeeId, slot, evaluatorId) => {
  try {
    // Validate slot
    const validSlots = ['slot1', 'slot2', 'slot3']
    if (!validSlots.includes(slot)) {
      throw Object.assign(
        new Error('Invalid slot. Must be slot1, slot2, or slot3'),
        { status: 400 }
      )
    }
    
    // Fetch employee
    const employee = await User.findById(employeeId)
    
    if (!employee) {
      throw Object.assign(
        new Error('Employee not found'),
        { status: 404 }
      )
    }
    
    // If evaluatorId is null, clear the slot
    if (!evaluatorId) {
      employee.evaluatorAssignment = employee.evaluatorAssignment || {}
      employee.evaluatorAssignment[slot] = null
      await employee.save()
      return employee
    }
    
    // Validate evaluator exists and is marked as evaluator
    const evaluator = await User.findById(evaluatorId)
    
    if (!evaluator) {
      throw Object.assign(
        new Error('Evaluator not found'),
        { status: 404 }
      )
    }
    
    if (!evaluator.isEvaluator) {
      throw Object.assign(
        new Error('User is not marked as an evaluator'),
        { status: 400 }
      )
    }
    
    if (!evaluator.isActive || evaluator.terminatedAt) {
      throw Object.assign(
        new Error('Cannot assign inactive or terminated evaluator'),
        { status: 400 }
      )
    }
    
    // Prevent self-assignment
    if (employeeId.toString() === evaluatorId.toString()) {
      throw Object.assign(
        new Error('Employee cannot evaluate themselves'),
        { status: 400 }
      )
    }
    
    // Prevent duplicate assignment (same evaluator in multiple slots for same employee)
    const currentAssignment = employee.evaluatorAssignment || {}
    const evaluatorIdStr = evaluatorId.toString()
    
    for (const [slotName, slotEvaluatorId] of Object.entries(currentAssignment)) {
      if (slotName !== slot && slotEvaluatorId && slotEvaluatorId.toString() === evaluatorIdStr) {
        throw Object.assign(
          new Error('Evaluator is already assigned to another slot for this employee'),
          { status: 409 }
        )
      }
    }
    
    // Update the slot
    employee.evaluatorAssignment = employee.evaluatorAssignment || {}
    const previousEvaluatorId = employee.evaluatorAssignment[slot]
    employee.evaluatorAssignment[slot] = evaluatorId
    await employee.save()

    // This assignment is configuration-level (not a live PE stage), so make
    // that explicit in the email and include the employee's full name. The
    // active PE workflow sends the stage-specific "your turn" email later.
    const evaluatorEmail = evaluator.email || evaluator.contactInfo?.companyEmail || evaluator.contactInfo?.personalEmail
    if (evaluatorEmail && String(previousEvaluatorId || '') !== String(evaluatorId)) {
      const roleLabel = slot === 'slot1' ? 'Evaluator 1 (Supervisor)' : slot === 'slot2' ? 'Evaluator 2' : 'Evaluator 3'
      Promise.resolve(sendEmail({
        to: evaluatorEmail,
        subject: `Evaluator assignment: ${getDisplayName(employee, 'Employee')}`,
        html: `
          <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
            <h2 style="color:#1a3a5c">Evaluator assignment updated</h2>
            <p style="color:#4b5563;line-height:1.6">Hello ${getDisplayName(evaluator, 'Evaluator')},</p>
            <p style="color:#4b5563;line-height:1.6">You have been assigned as <strong>${roleLabel}</strong> for <strong>${getDisplayName(employee, 'Employee')}</strong>.</p>
            <p style="color:#4b5563;line-height:1.6">No action is required yet. When a performance evaluation is opened and reaches your stage, you will receive a separate notification with the evaluation period and a direct review link.</p>
            <a href="${getAbsoluteAppUrl('/employee/performance')}" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">View performance assignments</a>
            <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
          </div>
        `,
      })).catch((error) => logger.warn(`Failed to send evaluator assignment email: ${error.message}`))
    }
    
    return employee
  } catch (error) {
    logger.error('Error updating evaluator assignment:', error)
    throw error
  }
}
