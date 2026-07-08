import TrainingRecord from './training.model.js'
import User from '../auth/user.model.js'
import { logger } from '../../utils/logger.js'
import { paginate } from '../../utils/paginate.js'
import { createNotification } from '../notifications/notification.service.js'
import { sendEmail } from '../../utils/email.js'

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const notifyTrainingExpiry = (
  employeeId,
  courseName,
  expiresAt
) => {
  if (!employeeId || !expiresAt) return

  try {
    const expiryDate = new Date(expiresAt)

    createNotification(
      employeeId,
      'training_expiry_warning',
      'Training Certificate Expiring Soon',
      `${courseName} expires on ${expiryDate.toLocaleDateString('en-PH')}`,
      '/employee/training',
      `training_expiry_warning_${employeeId}_${courseName.replace(/\s+/g, '_')}_${expiryDate.toISOString().slice(0, 10)}`
    ).catch(err =>
      logger.error(
        `Training expiry notification error: ${err.message}`
      )
    )

    Promise.resolve()
      .then(async () => {
        const employee = await User.findById(employeeId)
          .select('personalInfo email')
          .lean()

        if (!employee?.email) return

        const employeeName =
          employee.personalInfo?.fullName ??
          `${employee.personalInfo?.firstName ?? ''} ${employee.personalInfo?.lastName ?? ''}`.trim() ??
          employee.email

        const msPerDay = 24 * 60 * 60 * 1000
        const daysRemaining = Math.max(
          0,
          Math.ceil((expiryDate.getTime() - Date.now()) / msPerDay)
        )

        await sendEmail({
          to: employee.email,
          subject: 'Training Certificate Expiring Soon',
          html: `
            <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
              <h2 style="color:#1a3a5c">Training Certificate Expiring Soon</h2>
              <p style="color:#4b5563;line-height:1.6">Dear ${employeeName},</p>
              <p style="color:#4b5563;line-height:1.6">One of your training certificates is nearing expiry.</p>
              <p style="color:#4b5563;line-height:1.6"><strong>Course Name:</strong> ${courseName}</p>
              <p style="color:#4b5563;line-height:1.6"><strong>Expiry Date:</strong> ${expiryDate.toLocaleDateString('en-PH', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}</p>
              <p style="color:#4b5563;line-height:1.6"><strong>Days Remaining:</strong> ${daysRemaining}</p>
              <p style="color:#4b5563;line-height:1.6">Please coordinate with HR for renewal guidance if needed.</p>
              <a href="${process.env.FRONTEND_URL}/employee/training" style="display:inline-block;background:#185FA5;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Open Training Module</a>
              <p style="color:#9ca3af;font-size:12px;margin-top:24px">Madison 88 HR Team</p>
            </div>
          `,
        })
      })
      .catch(err =>
        logger.error(
          `Training expiry email error: ${err.message}`
        )
      )
  } catch (err) {
    logger.error(
      `Training expiry notification setup error: ${err.message}`
    )
  }
}

// ── Get all training records (admin) ─────────────
export const getAllTraining = async (query = {}) => {
  try {
    const {
      search = '',
      status = '',
      employeeId = '',
      page = 1,
      limit = 20,
    } = query

    const filter = {}
    if (status)     filter.status = status
    if (employeeId) filter.employeeId = employeeId

    if (search.trim()) {
      const escapedSearch = escapeRegex(search.trim())
      filter.$or = [
        { courseName: { $regex: escapedSearch, $options: 'i' } },
        { provider:   { $regex: escapedSearch, $options: 'i' } },
      ]
    }

    const { skip, limit: lim, page: p } = paginate(page, limit)

    const [records, total] = await Promise.all([
      TrainingRecord.find(filter)
        .populate(
          'employeeId',
          'email personalInfo.givenName personalInfo.firstName personalInfo.lastName personalInfo.fullName name department'
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(lim)
        .lean(),
      TrainingRecord.countDocuments(filter),
    ])

    return {
      records,
      pagination: {
        total,
        page: p,
        limit: lim,
        totalPages: Math.ceil(total / lim),
        hasNextPage: p < Math.ceil(total / lim),
        hasPrevPage: p > 1,
      }
    }
  } catch (error) {
    logger.error(`getAllTraining error: ${error.message}`)
    throw error
  }
}

// ── Get single record ─────────────────────────────
export const getTrainingById = async (id) => {
  try {
    const record = await TrainingRecord.findById(id)
      .populate(
        'employeeId',
        'personalInfo.fullName email department'
      )
      .lean()
    if (!record)
      throw Object.assign(
        new Error('Training record not found'),
        { status: 404 }
      )
    return record
  } catch (error) {
    logger.error(`getTrainingById error: ${error.message}`)
    throw error
  }
}

// ── Create training record ────────────────────────
export const createTraining = async (data) => {
  try {
    const {
      employeeId,
      courseName,
      provider,
      completedAt,
      certUrl,
      expiresAt,
      status = 'in-progress',
    } = data

    // Verify employee exists
    const employee = await User.findById(employeeId)
      .select('personalInfo.fullName email role isActive terminatedAt')
      .lean()
    if (!employee)
      throw Object.assign(
        new Error('Employee not found'),
        { status: 404 }
      )

    // Check employee is active and not terminated
    if (!employee.isActive || employee.terminatedAt)
      throw Object.assign(
        new Error('Cannot assign training to an inactive or terminated employee'),
        { status: 400 }
      )

    const record = await TrainingRecord.create({
      employeeId,
      courseName,
      provider,
      completedAt: completedAt
        ? new Date(completedAt) : null,
      certUrl,
      expiresAt: expiresAt
        ? new Date(expiresAt) : null,
      status,
    })

    // Notify employee — fire and forget
    createNotification(
      employeeId,
      'training_assigned',
      'Training Assigned',
      `You have been assigned a training: ${courseName}${
        expiresAt
          ? `. Complete by ${new Date(expiresAt)
              .toLocaleDateString('en-PH')}`
          : ''
      }.`,
      '/employee/training',
      `training_assigned_${employeeId}_${record._id}`
    ).catch(err =>
      logger.error(
        `Training notification error: ${err.message}`
      )
    )

    logger.info(
      `Training record created: ${courseName} ` +
      `for employee ${employeeId}`
    )

    notifyTrainingExpiry(
      employeeId,
      courseName,
      record.expiresAt
    )

    return record
  } catch (error) {
    logger.error(`createTraining error: ${error.message}`)
    throw error
  }
}

// ── Update training record ────────────────────────
export const updateTraining = async (id, data) => {
  try {
    const record = await TrainingRecord
      .findByIdAndUpdate(
        id,
        {
          ...data,
          completedAt: data.completedAt
            ? new Date(data.completedAt) : undefined,
          expiresAt: data.expiresAt
            ? new Date(data.expiresAt) : undefined,
        },
        { new: true, runValidators: true }
      )
      .lean()

    if (!record)
      throw Object.assign(
        new Error('Training record not found'),
        { status: 404 }
      )

    logger.info(`Training record updated: ${id}`)

    notifyTrainingExpiry(
      record.employeeId,
      record.courseName,
      record.expiresAt
    )

    return record
  } catch (error) {
    logger.error(`updateTraining error: ${error.message}`)
    throw error
  }
}

// ── Delete training record ────────────────────────
export const deleteTraining = async (id) => {
  try {
    const record = await TrainingRecord
      .findByIdAndDelete(id)
      .lean()
    if (!record)
      throw Object.assign(
        new Error('Training record not found'),
        { status: 404 }
      )
    logger.info(`Training record deleted: ${id}`)
    return record
  } catch (error) {
    logger.error(`deleteTraining error: ${error.message}`)
    throw error
  }
}

// ── Mark training complete ────────────────────────
export const markTrainingComplete = async (
  id, certUrl
) => {
  try {
    const record = await TrainingRecord
      .findByIdAndUpdate(
        id,
        {
          status: 'completed',
          completedAt: new Date(),
          ...(certUrl ? { certUrl } : {}),
        },
        { new: true }
      )
      .lean()

    if (!record)
      throw Object.assign(
        new Error('Training record not found'),
        { status: 404 }
      )

    logger.info(`Training marked complete: ${id}`)
    return record
  } catch (error) {
    logger.error(
      `markTrainingComplete error: ${error.message}`
    )
    throw error
  }
}

// ── Check expiring soon (within 30 days) ─────────
export const getExpiringTraining = async () => {
  try {
    const now = new Date()
    const in30 = new Date(
      now.getTime() + 30 * 24 * 60 * 60 * 1000
    )
    return await TrainingRecord.find({
      status: { $ne: 'completed' },
      expiresAt: { $gte: now, $lte: in30 },
    })
      .populate('employeeId', 'email personalInfo.givenName personalInfo.firstName personalInfo.lastName personalInfo.fullName name department')
      .lean()
  } catch (error) {
    logger.error(
      `getExpiringTraining error: ${error.message}`
    )
    throw error
  }
}
