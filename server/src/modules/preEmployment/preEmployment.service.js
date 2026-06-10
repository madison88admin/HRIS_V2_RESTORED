import PreEmployment from './preEmployment.model.js';
import Applicant from '../applications/applicant.model.js';
import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';
import { createNotification } from '../notifications/notification.service.js';
import { clearCache } from '../../utils/cache.js';
import { isDuplicateKeyError } from '../../utils/db.js';

const DEFAULT_ITEMS = [
  { key: 'id-picture', label: 'ID Picture', required: true },
  { key: 'unified-id', label: 'Unified ID (if available)', required: false },
  { key: 'sss-e1-or-id', label: 'SSS E1 or SSS ID', required: true },
  { key: 'pag-ibig-id', label: 'Pag-IBIG ID', required: true },
  { key: 'philhealth-id', label: 'PhilHealth ID', required: true },
  { key: 'employee-information-sheet', label: 'Employee Information Sheet', required: true },
  { key: 'tin-id', label: 'TIN ID', required: true },
  { key: 'police-nbi-clearance', label: 'Police/NBI Clearance', required: true },
  { key: 'school-diploma', label: 'Photocopy of School Diploma', required: true },
  { key: 'transcript-of-records', label: 'Photocopy of Transcript of Records', required: true },
  { key: 'birth-certificate', label: 'Photocopy of Birth Certificate', required: true },
  { key: 'marriage-certificate', label: 'Photocopy of Marriage Certificate', required: true },
  { key: 'certificate-of-employment', label: 'Certificate of Employment from Previous Employer', required: true },
  { key: 'bir-2316', label: 'BIR Form 2316 from Previous Employer', required: true },
  { key: 'pre-employment-medical-exam', label: 'Pre-employment Medical Exam', required: true },
];

const UNIFIED_ID_KEY = 'unified-id';
const GOV_ID_FALLBACK_KEYS = ['sss-e1-or-id', 'pag-ibig-id', 'philhealth-id'];

const LEGACY_KEY_MAP = {
  resume: 'employee-information-sheet',
  'government-ids': 'unified-id',
  medical: 'pre-employment-medical-exam',
  'nbi-clearance': 'police-nbi-clearance',
};

const createError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const buildDefaultItems = () =>
  DEFAULT_ITEMS.map((item) => ({
    ...item,
    status: 'pending',
    documentUrl: '',
    originalName: '',
    adminNote: '',
  }));

const mergeWithCurrentTemplate = (existingItems = []) => {
  const existingMap = new Map();

  (Array.isArray(existingItems) ? existingItems : []).forEach((item) => {
    const normalizedKey = LEGACY_KEY_MAP[item.key] || item.key;
    if (!existingMap.has(normalizedKey)) {
      existingMap.set(normalizedKey, item);
    }
  });

  return DEFAULT_ITEMS.map((templateItem) => {
    const existing = existingMap.get(templateItem.key);
    if (!existing) {
      return {
        ...templateItem,
        status: 'pending',
        documentUrl: '',
        originalName: '',
        adminNote: '',
      };
    }

    return {
      key: templateItem.key,
      label: templateItem.label,
      required: templateItem.required,
      status: existing.status || 'pending',
      documentUrl: existing.documentUrl || '',
      originalName: existing.originalName || '',
      adminNote: existing.adminNote || '',
      approvedBy: existing.approvedBy || '',
      approvedAt: existing.approvedAt,
      rejectedBy: existing.rejectedBy || '',
      rejectedAt: existing.rejectedAt,
      uploadedAt: existing.uploadedAt,
      reviewedAt: existing.reviewedAt,
    };
  });
};

const statusIn = (item, allowed) => item && allowed.includes(item.status);

const governmentIdPathSatisfied = (items, allowedStatuses) => {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const unified = byKey.get(UNIFIED_ID_KEY);
  if (statusIn(unified, allowedStatuses)) return true;

  return GOV_ID_FALLBACK_KEYS.every((key) => statusIn(byKey.get(key), allowedStatuses));
};

const governmentIdHasBlockingRejection = (items) => {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const governmentItems = [UNIFIED_ID_KEY, ...GOV_ID_FALLBACK_KEYS]
    .map((key) => byKey.get(key))
    .filter(Boolean);

  const satisfiedViaApprovedPath = governmentIdPathSatisfied(items, ['approved']);
  if (satisfiedViaApprovedPath) return false;

  return governmentItems.some((item) => item.status === 'rejected');
};

const calculateOverallStatus = (items, currentStatus = null) => {
  const safeItems = Array.isArray(items) ? items : [];

  if (safeItems.length === 0 && currentStatus === 'approved') {
    return 'approved';
  }

  const requiredItems = safeItems.filter(
    (item) => item.required && !GOV_ID_FALLBACK_KEYS.includes(item.key)
  );
  const approvedCount = requiredItems.filter((item) => item.status === 'approved').length;
  const submittedOrApprovedCount = requiredItems.filter((item) => ['submitted', 'approved'].includes(item.status)).length;
  const hasBlockingRejection = requiredItems.some((item) => item.status === 'rejected') || governmentIdHasBlockingRejection(safeItems);

  if (requiredItems.length === 0) return 'not-started';

  if (
    requiredItems.every((item) => item.status === 'approved')
    && governmentIdPathSatisfied(safeItems, ['approved'])
  ) {
    return 'approved';
  }

  if (
    requiredItems.every((item) => item.status === 'submitted' || item.status === 'approved')
    && governmentIdPathSatisfied(safeItems, ['submitted', 'approved'])
  ) {
    return 'under-review';
  }

  if (hasBlockingRejection) {
    if (approvedCount >= Math.max(0, requiredItems.length - 1)) {
      return 'under-review';
    }
    return submittedOrApprovedCount > 0 ? 'under-review' : 'in-progress';
  }

  const govHasProgress = [UNIFIED_ID_KEY, ...GOV_ID_FALLBACK_KEYS].some((key) => {
    const item = safeItems.find((entry) => entry.key === key);
    return statusIn(item, ['submitted', 'approved']);
  });

  if (requiredItems.some((item) => item.status === 'submitted' || item.status === 'approved') || govHasProgress) {
    return 'in-progress';
  }

  return 'not-started';
};

const syncChecklistToCurrentTemplate = async (record) => {
  if (!record) return record;

  if (record.overallStatus === 'approved' && (!record.items || record.items.length === 0)) {
    return record;
  }

  const mergedItems = mergeWithCurrentTemplate(record.items);
  const changed = JSON.stringify(record.items || []) !== JSON.stringify(mergedItems);

  if (changed) {
    record.items = mergedItems;
    record.overallStatus = calculateOverallStatus(mergedItems, record.overallStatus);
    await record.save();
  }

  return record;
};

export const ensureChecklist = async (userId) => {
  try {
    let record = await PreEmployment.findOne({ userId });

    if (!record) {
      record = await PreEmployment.create({
        userId,
        overallStatus: 'not-started',
        items: buildDefaultItems(),
      });
    }

    await syncChecklistToCurrentTemplate(record);

    return record;
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      // Concurrent request already created the record — fetch and return it
      const existing = await PreEmployment.findOne({ userId });
      if (existing) {
        await syncChecklistToCurrentTemplate(existing);
        return existing;
      }
      const e = new Error('A pre-employment record for this user already exists.');
      e.status = 409;
      throw e;
    }
    logger.error(`Ensure pre-employment checklist error: ${error.message}`);
    throw error;
  }
};

export const getMyChecklist = async (userId) => {
  try {
    return await ensureChecklist(userId);
  } catch (error) {
    logger.error(`Get my pre-employment checklist error: ${error.message}`);
    throw error;
  }
};

export const submitChecklistItem = async (userId, itemKey, { documentUrl, originalName }) => {
  try {
    if (!documentUrl) {
      throw createError(400, 'documentUrl is required');
    }

    const record = await ensureChecklist(userId);
    const item = record.items.find((entry) => entry.key === itemKey);

    if (!item) {
      throw createError(404, 'Checklist item not found');
    }

    item.documentUrl = documentUrl;
    item.originalName = originalName || item.originalName || '';
    item.status = 'submitted';
    item.uploadedAt = new Date();
    item.reviewedAt = undefined;
    item.adminNote = '';
    item.approvedBy = '';
    item.approvedAt = undefined;
    item.rejectedBy = '';
    item.rejectedAt = undefined;
    record.overallStatus = calculateOverallStatus(record.items, record.overallStatus);

    await record.save();
    return record;
  } catch (error) {
    logger.error(`Submit pre-employment item error: ${error.message}`);
    throw error;
  }
};

export const getAllChecklists = async () => {
  try {
    const records = await PreEmployment.find({})
      .populate('userId', 'email personalInfo.firstName personalInfo.lastName personalInfo.fullName role')
      .sort({ updatedAt: -1 });

    for (const record of records) {
      // Bring all legacy records to latest checklist template on admin load.
      await syncChecklistToCurrentTemplate(record);
    }

    const userIds = records
      .map((record) => record.userId?._id)
      .filter(Boolean);

    if (userIds.length === 0) {
      return records;
    }

    const applications = await Applicant.find({ userId: { $in: userIds } })
      .populate('jobId', 'title')
      .select('userId jobId stage createdAt')
      .sort({ createdAt: -1 })
      .lean();

    const latestByUser = new Map();
    applications.forEach((application) => {
      const key = application.userId?.toString();
      if (key && !latestByUser.has(key)) {
        latestByUser.set(key, application);
      }
    });

    return records.map((record) => {
      const userId = record.userId?._id?.toString();
      const application = userId ? latestByUser.get(userId) : null;
      const position = application?.jobId?.title || '';
      return {
        ...record.toObject(),
        position,
      };
    });
  } catch (error) {
    logger.error(`Get all pre-employment checklists error: ${error.message}`);
    throw error;
  }
};

export const reviewChecklistItem = async (recordId, itemKey, { status, adminNote, reviewer }) => {
  try {
    if (!['approved', 'rejected'].includes(status)) {
      throw createError(400, 'status must be approved or rejected');
    }

    if (status === 'rejected' && !adminNote?.trim()) {
      throw createError(400, 'Rejection note is required');
    }

    const record = await PreEmployment.findById(recordId)
      .populate('userId', 'email personalInfo.firstName personalInfo.lastName personalInfo.fullName role');

    if (!record) {
      throw createError(404, 'Pre-employment record not found');
    }

    await syncChecklistToCurrentTemplate(record);

    const item = record.items.find((entry) => entry.key === itemKey);

    if (!item) {
      throw createError(404, 'Checklist item not found');
    }

    if (status === 'approved' && !item.documentUrl) {
      throw createError(400, 'Cannot approve item without uploaded document');
    }

    const prevOverallStatus = record.overallStatus;
    const reviewedAt = new Date();
    const reviewerEmail = reviewer?.email || reviewer?.id || '';

    item.status = status;
    item.adminNote = adminNote?.trim() || '';
    item.reviewedAt = reviewedAt;

    if (status === 'approved') {
      item.approvedBy = reviewerEmail;
      item.approvedAt = reviewedAt;
      item.rejectedBy = '';
      item.rejectedAt = undefined;
    } else {
      item.rejectedBy = reviewerEmail;
      item.rejectedAt = reviewedAt;
      item.approvedBy = '';
      item.approvedAt = undefined;
    }

    record.overallStatus = calculateOverallStatus(record.items, record.overallStatus);

    await record.save();

    clearCache();

    if (status === 'rejected') {
      createNotification(
        record.userId,
        'preemployment_item_rejected',
        'Pre-employment item needs attention',
        `${item.label} was rejected${item.adminNote ? `: ${item.adminNote}` : ''}`,
        '/applicant/pre-employment',
        `preemployment_item_rejected_${record.userId}_${record._id}_${item.key}`
      ).catch((notifErr) =>
        logger.error(`Pre-employment rejection notification failed: ${notifErr.message}`)
      );
    }

    // Cross-module event: if pre-employment is no longer approved, undo dependent onboarding items
    if (prevOverallStatus === 'approved' && record.overallStatus !== 'approved') {
      import('../onboarding/onboarding.service.js')
        .then(async ({ updateOnboardingChecklistItem }) => {
          const onboardingResetKeys = ['document-requirements', 'm88-email-it-request'];
          await Promise.allSettled(
            onboardingResetKeys.map((key) => (
              updateOnboardingChecklistItem({
                employeeId: record.userId?._id?.toString(),
                key,
                status: 'pending',
                actor: reviewer,
              })
            ))
          );
        })
        .catch((syncErr) =>
          logger.error(`Pre-employment -> onboarding rejection sync failed: ${syncErr.message}`)
        );
    }

    // Cross-module event: when pre-employment overallStatus transitions to approved
    if (prevOverallStatus !== 'approved' && record.overallStatus === 'approved') {
      // Notify Admin/HR/Super
      User.find({ role: { $in: ['admin', 'super-admin', 'hr'] }, isActive: true })
        .select('_id')
        .lean()
        .then((admins) =>
          Promise.allSettled(
            admins.map((admin) =>
              createNotification(
                admin._id,
                'preemployment_approved',
                'Pre-employment fully approved',
                `Pre-employment checklist is approved for ${record.userId?.personalInfo?.fullName || record.userId?.email || 'employee'}`,
                '/admin/onboarding',
                `preemployment_approved_${record.userId?._id}`
              )
            )
          )
        )
        .catch((notifErr) =>
          logger.error(`Pre-employment admin notification failed: ${notifErr.message}`)
        );

      // Notify employee
      createNotification(
        record.userId,
        'preemployment_reviewed',
        'Your pre-employment was approved',
        'All pre-employment requirements are approved. Onboarding can proceed.',
        '/employee/onboarding',
        `preemployment_reviewed_${record.userId}_${record._id}`
      ).catch((notifErr) =>
        logger.error(`Pre-employment employee notification failed: ${notifErr.message}`)
      );

      // Optional: mark onboarding step complete if exists
      import('../onboarding/onboarding.service.js')
        .then(async ({ markStepComplete }) => {
          const user = await User.findById(record.userId)
            .select('onboardingChecklist')
            .lean();

          const hasDocumentRequirementsStep = Array.isArray(user?.onboardingChecklist) &&
            user.onboardingChecklist.some((step) => step.key === 'document-requirements');

          if (!hasDocumentRequirementsStep) return;

          return markStepComplete(
            record.userId,
            'document-requirements',
            record.userId?.toString()
          );
        })
        .catch((syncErr) =>
          logger.error(`Pre-employment -> onboarding sync failed: ${syncErr.message}`)
        );
    }

    return record;
  } catch (error) {
    logger.error(`Review pre-employment item error: ${error.message}`);
    throw error;
  }
};
