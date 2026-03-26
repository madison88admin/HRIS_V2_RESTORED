import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';
import { paginate } from '../../utils/paginate.js';
import {
  buildDefaultOnboardingChecklist,
  getOnboardingStatusFromChecklist,
} from './onboardingTemplate.js';
import OnboardingSurvey from './onboardingSurvey.model.js';
import OnboardingCheckin from './onboardingCheckin.model.js';
import { createTraining } from '../training/training.service.js';

/**
 * Derives current onboarding phase from checklist completion.
 * Returns first incomplete phase, or 'complete' if all done.
 * @param {Array} checklist - onboardingChecklist array from user
 * @returns {String} phase name: 'pre-onboarding' | 'onboarding' | 'post-onboarding' | 'complete'
 */
export function deriveCurrentPhase(checklist) {
  const phases = ['pre-onboarding', 'onboarding', 'post-onboarding'];
  for (const phase of phases) {
    const phaseSteps = checklist.filter(s => s.phase === phase);
    if (phaseSteps.length === 0) continue;
    const allDone = phaseSteps.every(s => s.status === 'completed');
    if (!allDone) return phase;
  }
  return 'complete';
}

/**
 * Updates cached onboardingPhase on user after any step completes.
 * Compares derived phase to current cached value; only updates if different.
 * @param {String} userId
 */
export async function updateOnboardingPhase(userId) {
  try {
    const user = await User.findById(userId).select('onboardingChecklist onboardingPhase');
    if (!user) return;
    const newPhase = deriveCurrentPhase(user.onboardingChecklist || []);
    if (newPhase !== user.onboardingPhase) {
      await User.findByIdAndUpdate(userId, { onboardingPhase: newPhase });
      logger.info(`Onboarding phase advanced to '${newPhase}' for user ${userId}`);
    }
  } catch (err) {
    logger.error(`updateOnboardingPhase error: ${err.message}`);
  }
}


/**
 * Mark a single onboarding step as complete.
 * Updates checklist status, completedAt, completedBy, then refreshes phase cache.
 * Idempotent: calling twice on same step returns without error.
 * @param {String} employeeId
 * @param {String} stepKey - checklist step key
 * @param {String} completedBy - userId who marked complete
 * @returns {Object} updated checklist
 */
export async function markStepComplete(employeeId, stepKey, completedBy) {
  try {
    const user = await User.findById(employeeId).select('onboardingChecklist');
    if (!user) throw new Error('Employee not found');

    const step = user.onboardingChecklist?.find(s => s.key === stepKey);
    if (!step) throw new Error(`Step key '${stepKey}' not found`);
    if (step.status === 'completed') return user.onboardingChecklist; // idempotent

    step.status = 'completed';
    step.completedAt = new Date();
    step.completedBy = completedBy;

    const completedCount = user.onboardingChecklist.filter((entry) => entry.status === 'completed').length;
    if (completedCount === 0) {
      user.onboardingStatus = 'pending';
    } else if (completedCount === user.onboardingChecklist.length) {
      user.onboardingStatus = 'completed';
    } else {
      user.onboardingStatus = 'in-progress';
    }

    await user.save();
    await updateOnboardingPhase(employeeId); // refresh cache

    logger.info(`Onboarding step '${stepKey}' completed for ${employeeId}`);
    return user.onboardingChecklist;
  } catch (err) {
    logger.error(`markStepComplete error: ${err.message}`);
    throw err;
  }
}


export async function submitSurvey({ employeeId, surveyType, rating, responses = {} }) {
  try {
    const survey = await OnboardingSurvey.findOneAndUpdate(
      { employeeId, surveyType },
      {
        $set: {
          rating,
          responses,
          submittedAt: new Date(),
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    return survey;
  } catch (error) {
    logger.error(`submitSurvey error: ${error.message}`);
    throw error;
  }
}

export async function submitPreJoiningSurvey({ employeeId, rating, responses = {} }) {
  const survey = await submitSurvey({ employeeId, surveyType: 'pre-joining', rating, responses });
  await markStepComplete(employeeId, 'pre-joining-feedback', employeeId);
  return survey;
}

export async function submitWeek1Survey({ employeeId, rating, responses = {} }) {
  return submitSurvey({ employeeId, surveyType: 'week-1', rating, responses });
}

export async function recordWeeklyCheckin({ employeeId, week, notes = '', recordedBy }) {
  try {
    const safeWeek = Number(week);
    if (!Number.isInteger(safeWeek) || safeWeek < 1 || safeWeek > 4) {
      const err = new Error('week must be an integer from 1 to 4');
      err.status = 400;
      throw err;
    }

    const checkin = await OnboardingCheckin.findOneAndUpdate(
      { employeeId, week: safeWeek },
      {
        $set: {
          notes,
          recordedBy,
          recordedAt: new Date(),
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    return checkin;
  } catch (error) {
    logger.error(`recordWeeklyCheckin error: ${error.message}`);
    throw error;
  }
}

export async function createDepartmentalTraining({ employeeId, courseName, provider, completedBy }) {
  try {
    const record = await createTraining({
      employeeId,
      courseName,
      provider: provider || 'Madison 88 Internal',
      completedAt: new Date(),
      status: 'completed',
    });

    await markStepComplete(employeeId, 'dept-training-tracking', completedBy);
    return record;
  } catch (error) {
    logger.error(`createDepartmentalTraining error: ${error.message}`);
    throw error;
  }
}

export async function recordAtmApplication({ employeeId, completedBy }) {
  try {
    await User.findByIdAndUpdate(employeeId, { atmApplicationSubmittedAt: new Date() });
    await markStepComplete(employeeId, 'atm-application', completedBy);
  } catch (error) {
    logger.error(`recordAtmApplication error: ${error.message}`);
    throw error;
  }
}

export async function completeHROrientationSubItem({ employeeId, item, completedBy }) {
  try {
    const allowedItems = ['businessIntroduction', 'employeeHandbook', 'officeSystems'];
    if (!allowedItems.includes(item)) {
      const err = new Error(`item must be one of: ${allowedItems.join(', ')}`);
      err.status = 400;
      throw err;
    }

    if (item === 'businessIntroduction') {
      await markStepComplete(employeeId, 'business-introduction', completedBy);
    }
    if (item === 'employeeHandbook') {
      await markStepComplete(employeeId, 'employee-handbook', completedBy);
    }

    const user = await User.findById(employeeId).select('onboardingChecklist');
    if (!user) {
      const err = new Error('Employee not found');
      err.status = 404;
      throw err;
    }

    const businessDone = user.onboardingChecklist?.find((s) => s.key === 'business-introduction')?.status === 'completed';
    const handbookDone = user.onboardingChecklist?.find((s) => s.key === 'employee-handbook')?.status === 'completed';
    const officeDone = item === 'officeSystems';

    if (businessDone && handbookDone && officeDone) {
      await markStepComplete(employeeId, 'hr-orientation', completedBy);
    }

    return { businessDone, handbookDone, officeDone };
  } catch (error) {
    logger.error(`completeHROrientationSubItem error: ${error.message}`);
    throw error;
  }
}
const buildOnboardingFilter = ({ status = '', department = '', search = '' } = {}) => {
  const filter = { role: 'employee' };

  if (status) {
    filter.onboardingStatus = status;
  }

  if (department && department !== 'All Departments') {
    filter.department = department;
  }

  if (search && String(search).trim()) {
    const searchTerm = String(search).trim();
    filter.$or = [
      { 'personalInfo.firstName': { $regex: searchTerm, $options: 'i' } },
      { 'personalInfo.lastName': { $regex: searchTerm, $options: 'i' } },
      { 'personalInfo.fullName': { $regex: searchTerm, $options: 'i' } },
      { email: { $regex: searchTerm, $options: 'i' } },
      { department: { $regex: searchTerm, $options: 'i' } },
      { positionTitle: { $regex: searchTerm, $options: 'i' } },
    ];
  }

  return filter;
};

export const getOnboardingOverview = async (query = {}) => {
  try {
    const {
      status = '',
      department = '',
      search = '',
      page = 1,
      limit = 20,
    } = query;

    const filter = buildOnboardingFilter({ status, department, search });
    const { skip, limit: pageLimit, page: currentPage } = paginate(page, limit);

    const [rows, total] = await Promise.all([
      User.find(filter)
        .select(
          '_id personalInfo.firstName personalInfo.lastName personalInfo.fullName email department positionTitle onboardingStatus onboardingChecklist createdAt'
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(pageLimit)
        .lean(),
      User.countDocuments(filter),
    ]);

    const employees = rows.map((row) => {
      const checklist = Array.isArray(row.onboardingChecklist) ? row.onboardingChecklist : [];
      const totalChecklistItems = checklist.length;
      const completedChecklistItems = checklist.filter((item) => item.status === 'completed').length;
      const completionPercent = totalChecklistItems > 0
        ? Math.round((completedChecklistItems / totalChecklistItems) * 100)
        : 0;

      return {
        _id: row._id,
        fullName: row?.personalInfo?.fullName
          || `${row?.personalInfo?.firstName || ''} ${row?.personalInfo?.lastName || ''}`.trim()
          || row.email,
        email: row.email,
        department: row.department || '',
        positionTitle: row.positionTitle || '',
        onboardingStatus: row.onboardingStatus || 'pending',
        checklist,
        checklistTotal: totalChecklistItems,
        checklistCompleted: completedChecklistItems,
        completionPercent,
      };
    });

    const totalPages = Math.ceil(total / pageLimit) || 1;

    return {
      employees,
      total,
      page: currentPage,
      totalPages,
    };
  } catch (error) {
    logger.error(`getOnboardingOverview error: ${error.message}`);
    throw error;
  }
};

export const getOnboardingSummary = async (query = {}) => {
  try {
    const {
      department = '',
      search = '',
    } = query;

    const filter = buildOnboardingFilter({ department, search });
    const [total, pending, inProgress, completed] = await Promise.all([
      User.countDocuments(filter),
      User.countDocuments({ ...filter, onboardingStatus: 'pending' }),
      User.countDocuments({ ...filter, onboardingStatus: 'in-progress' }),
      User.countDocuments({ ...filter, onboardingStatus: 'completed' }),
    ]);

    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      total,
      pending,
      inProgress,
      completed,
      completionRate,
    };
  } catch (error) {
    logger.error(`getOnboardingSummary error: ${error.message}`);
    throw error;
  }
};

export const updateOnboardingChecklistItem = async ({ employeeId, key, status, actorId }) => {
  try {
    const allowedStatuses = ['pending', 'completed'];
    if (!allowedStatuses.includes(status)) {
      const err = new Error(`Invalid status. Must be one of: ${allowedStatuses.join(', ')}`);
      err.status = 400;
      throw err;
    }

    const employee = await User.findOne({ _id: employeeId, role: 'employee' });
    if (!employee) {
      const err = new Error('Employee not found');
      err.status = 404;
      throw err;
    }

    const checklist = Array.isArray(employee.onboardingChecklist) ? employee.onboardingChecklist : [];
    const item = checklist.find((entry) => entry.key === key);

    if (!item) {
      const err = new Error('Onboarding checklist item not found');
      err.status = 404;
      throw err;
    }

    item.status = status;
    if (status === 'completed') {
      item.completedAt = new Date();
      item.completedBy = actorId || null;
    } else {
      item.completedAt = null;
      item.completedBy = null;
    }

    const completedCount = checklist.filter((entry) => entry.status === 'completed').length;
    if (completedCount === 0) {
      employee.onboardingStatus = 'pending';
    } else if (completedCount === checklist.length) {
      employee.onboardingStatus = 'completed';
    } else {
      employee.onboardingStatus = 'in-progress';
    }

    await employee.save();

    return {
      employeeId: employee._id,
      onboardingStatus: employee.onboardingStatus,
      checklist: employee.onboardingChecklist,
    };
  } catch (error) {
    logger.error(`updateOnboardingChecklistItem error: ${error.message}`);
    throw error;
  }
};

const mergeChecklistWithTemplate = (existingChecklist = []) => {
  const template = buildDefaultOnboardingChecklist();
  const byKey = new Map(
    (Array.isArray(existingChecklist) ? existingChecklist : []).map((item) => [item.key, item])
  );

  return template.map((templateItem) => {
    const existing = byKey.get(templateItem.key);
    if (!existing) return templateItem;

    return {
      ...templateItem,
      status: existing.status || 'pending',
      completedAt: existing.completedAt || null,
      completedBy: existing.completedBy || null,
      dueInDays: Number.isFinite(existing.dueInDays) ? existing.dueInDays : templateItem.dueInDays,
    };
  });
};

export const backfillOnboardingChecklistTemplate = async () => {
  try {
    const employees = await User.find({ role: 'employee' })
      .select('_id onboardingChecklist onboardingStatus')
      .lean();

    let updated = 0;

    for (const employee of employees) {
      const mergedChecklist = mergeChecklistWithTemplate(employee.onboardingChecklist);
      const mergedKeys = mergedChecklist.map((item) => item.key).join('|');
      const existingKeys = (Array.isArray(employee.onboardingChecklist) ? employee.onboardingChecklist : [])
        .map((item) => item.key)
        .join('|');

      const nextStatus = getOnboardingStatusFromChecklist(mergedChecklist);
      const hasChanged = mergedKeys !== existingKeys || nextStatus !== employee.onboardingStatus;

      if (hasChanged) {
        await User.updateOne(
          { _id: employee._id },
          {
            $set: {
              onboardingChecklist: mergedChecklist,
              onboardingStatus: nextStatus,
            },
          }
        );
        updated += 1;
      }
    }

    return {
      scanned: employees.length,
      updated,
      skipped: employees.length - updated,
    };
  } catch (error) {
    logger.error(`backfillOnboardingChecklistTemplate error: ${error.message}`);
    throw error;
  }
};




