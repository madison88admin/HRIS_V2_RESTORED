import mongoose from 'mongoose';
import { ComplianceDocument, ComplianceSubmission } from './compliance.model.js';
import User from '../auth/user.model.js';
import { sendEmail } from '../../utils/email.js';
import { createNotification } from '../notifications/notification.service.js';
import { logger } from '../../utils/logger.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

const addMonths = (date, months) => {
  const next = new Date(date);
  next.setMonth(next.getMonth() + months);
  return next;
};

const getEmployeeName = (employee) => {
  const first = employee?.personalInfo?.firstName || employee?.personalInfo?.givenName || '';
  const last = employee?.personalInfo?.lastName || employee?.personalInfo?.surname || '';
  const fullName = `${first} ${last}`.trim();
  return fullName || employee?.email || 'Employee';
};

const getEligibleEmployees = async (ids = null) => {
  const query = {
    role: 'employee',
    isActive: true,
    $or: [{ terminatedAt: null }, { terminatedAt: { $exists: false } }],
  };

  if (Array.isArray(ids) && ids.length > 0) {
    query._id = { $in: ids };
  }

  return User.find(query)
    .select('_id email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .lean();
};

const resolveRequirementEmployees = async (requirement) => {
  if (!requirement) return [];

  if (requirement.assignedTo === 'all') {
    return getEligibleEmployees();
  }

  if (!Array.isArray(requirement.assignedTo) || requirement.assignedTo.length === 0) {
    return [];
  }

  return getEligibleEmployees(requirement.assignedTo);
};

const sendRequirementAssignedEmails = async (requirement, employees) => {
  const due = new Date(requirement.dueDate).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  await Promise.allSettled(
    employees.map((employee) =>
      sendEmail({
        to: employee.email,
        subject: `New compliance requirement: ${requirement.title}`,
        html: `<p>Hello ${getEmployeeName(employee)},</p>
          <p>A new compliance requirement has been assigned to you:</p>
          <ul>
            <li><strong>Title:</strong> ${requirement.title}</li>
            <li><strong>Due Date:</strong> ${due}</li>
          </ul>
          <p>Please upload your document in the employee compliance page.</p>`,
      })
    )
  );
};

const sendSubmissionNotificationsToAdmins = async (requirement, employee) => {
  const admins = await User.find({ role: { $in: ['admin', 'super-admin', 'hr'] } })
    .select('email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname role')
    .lean();

  await Promise.allSettled(
    admins.map((admin) =>
      sendEmail({
        to: admin.email,
        subject: `Compliance submission received: ${requirement.title}`,
        html: `<p>Hello ${getEmployeeName(admin)},</p>
          <p>${getEmployeeName(employee)} submitted a compliance document.</p>
          <ul>
            <li><strong>Requirement:</strong> ${requirement.title}</li>
            <li><strong>Employee:</strong> ${getEmployeeName(employee)}</li>
          </ul>
          <p>Please review it in the admin compliance page.</p>`,
      })
    )
  );
};

const ensurePendingSubmissions = async (requirement, employees) => {
  if (!employees.length) return;

  const bulk = employees.map((employee) => ({
    updateOne: {
      filter: { complianceDocumentId: requirement._id, employeeId: employee._id },
      update: {
        $setOnInsert: {
          complianceDocumentId: requirement._id,
          employeeId: employee._id,
          status: 'pending',
        },
      },
      upsert: true,
    },
  }));

  await ComplianceSubmission.bulkWrite(bulk, { ordered: false });
};

const maybeCreateNextCycleRequirement = async (requirement) => {
  if (!requirement?.isRecurring || !requirement.recurrenceMonths) return;

  const employees = await resolveRequirementEmployees(requirement);
  if (!employees.length) return;

  const employeeIds = employees.map((e) => e._id);
  const submissions = await ComplianceSubmission.find({
    complianceDocumentId: requirement._id,
    employeeId: { $in: employeeIds },
  })
    .select('status')
    .lean();

  const hasIncomplete = submissions.length < employeeIds.length || submissions.some((s) => s.status !== 'compliant');
  if (hasIncomplete) return;

  const nextDueDate = addMonths(requirement.dueDate, requirement.recurrenceMonths);

  const existing = await ComplianceDocument.findOne({
    title: requirement.title,
    createdBy: requirement.createdBy,
    dueDate: nextDueDate,
  })
    .select('_id')
    .lean();

  if (existing) return;

  const nextCycle = await ComplianceDocument.create({
    title: requirement.title,
    description: requirement.description,
    isRecurring: requirement.isRecurring,
    recurrenceMonths: requirement.recurrenceMonths,
    dueDate: nextDueDate,
    assignedTo: requirement.assignedTo,
    createdBy: requirement.createdBy,
  });

  await ensurePendingSubmissions(nextCycle, employees);

  await Promise.allSettled(
    employees.map((employee) =>
      sendEmail({
        to: employee.email,
        subject: `New compliance cycle: ${nextCycle.title}`,
        html: `<p>Hello ${getEmployeeName(employee)},</p>
          <p>A new cycle for <strong>${nextCycle.title}</strong> has been created.</p>
          <p><strong>Due Date:</strong> ${new Date(nextCycle.dueDate).toLocaleDateString('en-US')}</p>
          <p>Please upload your document in the employee compliance page.</p>`,
      })
    )
  );

  User.find({ _id: { $in: employees.map((e) => e._id) } })
    .select('_id')
    .lean()
    .then((emps) =>
      Promise.allSettled(
        emps.map((emp) =>
          createNotification(
            emp._id,
            'compliance_next_cycle',
            'New Compliance Cycle',
            `A new cycle for ${nextCycle.title} has been created`,
            '/employee/compliance',
            `compliance-next-cycle-${nextCycle._id}-${emp._id}`
          )
        )
      )
    )
    .catch((err) => logger.error(`[Compliance] next cycle notification error: ${err.message}`));
};

const sendDueSoonReminders = async (requirements) => {
  if (!requirements.length) return;

  const now = new Date();
  const sevenDays = new Date();
  sevenDays.setDate(sevenDays.getDate() + 7);

  const dueSoon = requirements.filter((requirement) => {
    const dueDate = new Date(requirement.dueDate);
    return dueDate >= now && dueDate <= sevenDays;
  });

  for (const requirement of dueSoon) {
    const employees = await resolveRequirementEmployees(requirement);
    if (!employees.length) continue;

    const submissions = await ComplianceSubmission.find({
      complianceDocumentId: requirement._id,
      employeeId: { $in: employees.map((e) => e._id) },
    })
      .select('employeeId status')
      .lean();

    const byEmployee = new Map(submissions.map((submission) => [String(submission.employeeId), submission]));

    const remindTargets = employees.filter((employee) => {
      const submission = byEmployee.get(String(employee._id));
      return !submission || submission.status !== 'compliant';
    });

    await Promise.allSettled(
      remindTargets.map((employee) =>
        sendEmail({
          to: employee.email,
          subject: `Reminder: ${requirement.title} is due soon`,
          html: `<p>Hello ${getEmployeeName(employee)},</p>
            <p>This is a reminder that <strong>${requirement.title}</strong> is due on <strong>${new Date(requirement.dueDate).toLocaleDateString('en-US')}</strong>.</p>
            <p>Please upload your document in the employee compliance page.</p>`,
        })
      )
    );

    User.find({ _id: { $in: remindTargets.map((e) => e._id) } })
      .select('_id')
      .lean()
      .then((emps) =>
        Promise.allSettled(
          emps.map((emp) =>
            createNotification(
              emp._id,
              'compliance_reminder',
              'Compliance Due Soon',
              `Reminder: ${requirement.title} is due on ${new Date(requirement.dueDate).toLocaleDateString('en-US')}`,
              '/employee/compliance',
              `compliance-reminder-${requirement._id}-${emp._id}`
            )
          )
        )
      )
      .catch((err) => logger.error(`[Compliance] reminder notification error: ${err.message}`));
  }
};

const runComplianceAutomation = async () => {
  const requirements = await ComplianceDocument.find({}).select('_id').lean();
  if (!requirements.length) return;

  const fullRequirements = await ComplianceDocument.find({ _id: { $in: requirements.map((r) => r._id) } }).lean();

  await sendDueSoonReminders(fullRequirements);
  await Promise.allSettled(fullRequirements.map((requirement) => maybeCreateNextCycleRequirement(requirement)));
};

export const createRequirement = async (payload, user) => {
  const title = String(payload.title || '').trim();
  const description = String(payload.description || '').trim();
  const dueDate = payload.dueDate ? new Date(payload.dueDate) : null;
  const isRecurring = Boolean(payload.isRecurring);
  const recurrenceMonths = Number(payload.recurrenceMonths || 0);

  if (!title) throw createError(400, 'Title is required');
  if (!dueDate || Number.isNaN(dueDate.getTime())) throw createError(400, 'Valid due date is required');
  if (isRecurring && recurrenceMonths <= 0) {
    throw createError(400, 'Recurring requirements must have recurrence months greater than 0');
  }

  let assignedTo = 'all';
  if (Array.isArray(payload.assignedTo) && payload.assignedTo.length > 0) {
    const ids = payload.assignedTo
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    assignedTo = ids.length ? ids : 'all';
  }

  const requirement = await ComplianceDocument.create({
    title,
    description,
    isRecurring,
    recurrenceMonths,
    dueDate,
    assignedTo,
    createdBy: user.id,
  });

  const employees = await resolveRequirementEmployees(requirement);
  await ensurePendingSubmissions(requirement, employees);

  sendRequirementAssignedEmails(requirement, employees)
    .catch((err) => logger.error(`[Compliance] requirement assignment notification/email error: ${err.message}`));

  User.find({ _id: { $in: employees.map((e) => e._id) } })
    .select('_id')
    .lean()
    .then((emps) =>
      Promise.allSettled(
        emps.map((emp) =>
          createNotification(
            emp._id,
            'compliance_assigned',
            'New Compliance Requirement',
            `You have been assigned: ${requirement.title}`,
            '/employee/compliance',
            `compliance-assigned-${requirement._id}-${emp._id}`
          )
        )
      )
    )
    .catch((err) => logger.error(`[Compliance] assignment notification error: ${err.message}`));

  return requirement;
};

export const getAllRequirements = async () => {
  runComplianceAutomation().catch((err) => logger.error(`[Compliance] automation error: ${err.message}`));

  const requirements = await ComplianceDocument.find({})
    .populate('createdBy', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .sort({ dueDate: 1, createdAt: -1 })
    .lean();

  if (!requirements.length) return [];

  const submissions = await ComplianceSubmission.find({
    complianceDocumentId: { $in: requirements.map((r) => r._id) },
  })
    .populate('employeeId', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .populate('reviewedBy', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname role')
    .lean();

  const byRequirement = new Map();
  submissions.forEach((submission) => {
    const key = String(submission.complianceDocumentId);
    if (!byRequirement.has(key)) byRequirement.set(key, []);
    byRequirement.get(key).push(submission);
  });

  return Promise.all(requirements.map(async (requirement) => {
    const requirementEmployees = await resolveRequirementEmployees(requirement);
    const requirementSubmissions = byRequirement.get(String(requirement._id)) || [];
    const compliant = requirementSubmissions.filter((submission) => submission.status === 'compliant').length;
    const rejected = requirementSubmissions.filter((submission) => submission.status === 'rejected').length;
    const pending = Math.max(requirementEmployees.length - compliant - rejected, 0);

    return {
      ...requirement,
      counts: {
        compliant,
        pending,
        rejected,
        total: requirementEmployees.length,
      },
    };
  }));
};

export const getRequirementSubmissions = async (requirementId) => {
  const requirement = await ComplianceDocument.findById(requirementId).lean();
  if (!requirement) throw createError(404, 'Compliance requirement not found');

  const employees = await resolveRequirementEmployees(requirement);
  const submissions = await ComplianceSubmission.find({ complianceDocumentId: requirement._id })
    .populate('employeeId', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .populate('reviewedBy', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname role')
    .lean();

  const byEmployee = new Map(submissions.map((submission) => [String(submission.employeeId?._id || submission.employeeId), submission]));

  return employees.map((employee) => {
    const submission = byEmployee.get(String(employee._id));
    if (!submission) {
      return {
        _id: `virtual-${requirement._id}-${employee._id}`,
        complianceDocumentId: requirement._id,
        employeeId: employee,
        status: 'pending',
        fileUrl: '',
        submittedAt: null,
        reviewedAt: null,
        reviewedBy: null,
        rejectionReason: '',
      };
    }

    return submission;
  });
};

export const getEmployeeCompliance = async (employeeId) => {
  runComplianceAutomation().catch((err) => logger.error(`[Compliance] automation error: ${err.message}`));

  const allOrAssigned = await ComplianceDocument.find({
    $or: [
      { assignedTo: 'all' },
      { assignedTo: new mongoose.Types.ObjectId(employeeId) },
    ],
  })
    .sort({ dueDate: 1, createdAt: -1 })
    .lean();

  if (!allOrAssigned.length) return [];

  const submissions = await ComplianceSubmission.find({
    employeeId,
    complianceDocumentId: { $in: allOrAssigned.map((doc) => doc._id) },
  }).lean();

  const byRequirement = new Map(submissions.map((submission) => [String(submission.complianceDocumentId), submission]));

  return allOrAssigned.map((requirement) => {
    const submission = byRequirement.get(String(requirement._id));

    return {
      complianceDocumentId: requirement._id,
      title: requirement.title,
      description: requirement.description,
      dueDate: requirement.dueDate,
      isRecurring: requirement.isRecurring,
      recurrenceMonths: requirement.recurrenceMonths,
      submission: submission || {
        status: 'pending',
        fileUrl: '',
        submittedAt: null,
        reviewedAt: null,
        rejectionReason: '',
        nextDueDate: null,
      },
    };
  });
};

export const submitDocument = async (documentId, employeeId, payload) => {
  const requirement = await ComplianceDocument.findById(documentId).lean();
  if (!requirement) throw createError(404, 'Compliance requirement not found');

  const isAssignedToAll = requirement.assignedTo === 'all';
  const isDirectlyAssigned = Array.isArray(requirement.assignedTo)
    && requirement.assignedTo.some((id) => String(id) === String(employeeId));

  if (!isAssignedToAll && !isDirectlyAssigned) {
    throw createError(403, 'You are not assigned to this compliance requirement');
  }

  const fileUrl = String(payload.fileUrl || '').trim();
  if (!fileUrl) throw createError(400, 'fileUrl is required');

  const submission = await ComplianceSubmission.findOneAndUpdate(
    { complianceDocumentId: requirement._id, employeeId },
    {
      $set: {
        fileUrl,
        status: 'pending',
        rejectionReason: '',
        submittedAt: new Date(),
      },
      $setOnInsert: {
        complianceDocumentId: requirement._id,
        employeeId,
      },
    },
    { upsert: true, new: true, runValidators: true }
  ).lean();

  const employee = await User.findById(employeeId)
    .select('_id email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .lean();

  sendSubmissionNotificationsToAdmins(requirement, employee)
    .catch((err) => logger.error(`[Compliance] submission admin notification error: ${err.message}`));

  User.find({ role: { $in: ['admin', 'super-admin', 'hr'] } })
    .select('_id')
    .lean()
    .then((admins) =>
      Promise.allSettled(
        admins.map((admin) =>
          createNotification(
            admin._id,
            'compliance_submission',
            'Compliance Submission Received',
            `${getEmployeeName(employee)} submitted a document for ${requirement.title}`,
            '/admin/compliance',
            `compliance-submission-${requirement._id}-${employee._id}`
          )
        )
      )
    )
    .catch((err) => logger.error(`[Compliance] submission notification error: ${err.message}`));

  return submission;
};

export const reviewSubmission = async (submissionId, payload, reviewer) => {
  const status = String(payload.status || '').trim();
  if (!['compliant', 'rejected'].includes(status)) {
    throw createError(400, 'Status must be compliant or rejected');
  }

  const rejectionReason = String(payload.rejectionReason || '').trim();
  if (status === 'rejected' && !rejectionReason) {
    throw createError(400, 'Rejection reason is required when rejecting a submission');
  }

  const submission = await ComplianceSubmission.findById(submissionId);
  if (!submission) throw createError(404, 'Compliance submission not found');

  submission.status = status;
  submission.reviewedAt = new Date();
  submission.reviewedBy = reviewer.id;
  submission.rejectionReason = status === 'rejected' ? rejectionReason : '';

  const requirement = await ComplianceDocument.findById(submission.complianceDocumentId).lean();
  if (!requirement) throw createError(404, 'Compliance requirement not found');

  if (status === 'compliant' && requirement.isRecurring && requirement.recurrenceMonths > 0) {
    submission.nextDueDate = addMonths(requirement.dueDate, requirement.recurrenceMonths);
  }

  await submission.save();

  const notificationTitle = status === 'compliant' ? 'Compliance Approved' : 'Compliance Rejected';
  const notificationMessage = status === 'compliant'
    ? `Your document for ${requirement.title} has been approved.`
    : `Your document for ${requirement.title} has been rejected. Reason: ${rejectionReason}`;

  createNotification(
    submission.employeeId,
    'compliance_review',
    notificationTitle,
    notificationMessage,
    '/employee/compliance',
    `compliance-review-${submission._id}`
  ).catch((err) => logger.error(`[Compliance] review notification error: ${err.message}`));

  if (status === 'compliant' && requirement.isRecurring && requirement.recurrenceMonths > 0) {
    maybeCreateNextCycleRequirement(requirement)
      .catch((err) => logger.error(`[Compliance] recurring cycle creation error: ${err.message}`));
  }

  return submission.toObject();
};
