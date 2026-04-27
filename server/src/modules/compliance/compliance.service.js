export const deactivateRequirement = async (requirementId) => {
  if (!mongoose.Types.ObjectId.isValid(requirementId)) {
    throw createError(400, 'Invalid requirement ID');
  }
  const updated = await ComplianceDocument.findByIdAndUpdate(
    requirementId,
    { isActive: false },
    { new: true }
  );
  if (!updated) throw createError(404, 'Compliance requirement not found');
  return updated;
};

export const reactivateRequirement = async (requirementId) => {
  if (!mongoose.Types.ObjectId.isValid(requirementId)) {
    throw createError(400, 'Invalid requirement ID');
  }
  const updated = await ComplianceDocument.findByIdAndUpdate(
    requirementId,
    { isActive: true },
    { new: true }
  );
  if (!updated) throw createError(404, 'Compliance requirement not found');
  return updated;
};

export const deleteRequirement = async (requirementId) => {
  if (!mongoose.Types.ObjectId.isValid(requirementId)) {
    throw createError(400, 'Invalid requirement ID');
  }
  const deleted = await ComplianceDocument.findByIdAndDelete(requirementId);
  if (!deleted) throw createError(404, 'Compliance requirement not found');
  return deleted;
};
import mongoose from 'mongoose';
import ComplianceDocument from './compliance.model.js';
import ComplianceAssignment from './complianceAssignment.model.js';
import ComplianceSubmission from './complianceSubmission.model.js';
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

const toValidDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const getEmployeeName = (employee) => {
  const first = employee?.personalInfo?.firstName || employee?.personalInfo?.givenName || '';
  const last = employee?.personalInfo?.lastName || employee?.personalInfo?.surname || '';
  const fullName = `${first} ${last}`.trim();
  return fullName || employee?.email || 'Employee';
};

const notifyAssignedEmployee = (employee, requirement, assignment) => {
  const dueLabel = new Date(assignment.dueDate).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  sendEmail({
    to: employee.email,
    subject: `New compliance requirement: ${requirement.title}`,
    html: `<p>Hello ${getEmployeeName(employee)},</p>
      <p>You have a new compliance requirement: <strong>${requirement.title}</strong>.</p>
      <p><strong>Due Date:</strong> ${dueLabel}</p>
      <p>Please upload your document in the employee compliance page.</p>`,
  }).catch((err) => logger.error(`[Compliance] assignment email error: ${err.message}`));

  createNotification(
    employee._id,
    'compliance_assigned',
    'New Compliance Requirement',
    `You have a new compliance requirement: ${requirement.title}. Due: ${dueLabel}.`,
    '/employee/compliance',
    `compliance-assigned-${assignment._id}-${new Date(assignment.dueDate).toISOString().slice(0, 10)}`
  ).catch((err) => logger.error(`[Compliance] assignment notification error: ${err.message}`));
};

const getAssignmentStatus = (assignment, submission) => {
  if (submission?.status === 'compliant') return 'compliant';
  if (submission?.status === 'rejected') return 'rejected';
  if (!submission?.fileUrl) return 'pending';
  return assignment?.status || 'pending';
};

const getAssignmentDetailStatus = (submission) => {
  if (!submission?.fileUrl) return 'not-submitted';
  if (submission?.status === 'compliant') return 'compliant';
  if (submission?.status === 'rejected') return 'rejected';
  return 'pending';
};

const sendReminderToAssignment = async (assignment, requirement, employee) => {
  const dueLabel = new Date(assignment.dueDate).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  await sendEmail({
    to: employee.email,
    subject: `Reminder: ${requirement.title} is due on ${dueLabel}`,
    html: `<p>Hello ${getEmployeeName(employee)},</p>
      <p>Reminder: <strong>${requirement.title}</strong> is due on <strong>${dueLabel}</strong>.</p>
      <p>Please submit your document in the employee compliance page.</p>`,
  });

  await createNotification(
    employee._id,
    'compliance_reminder',
    'Compliance Reminder',
    `Reminder: ${requirement.title} is due on ${dueLabel}. Please submit your document.`,
    '/employee/compliance',
    `compliance-assignment-reminder-${assignment._id}-${new Date().toISOString().slice(0, 10)}`
  );
};

export const createRequirement = async (payload, user) => {
  const title = String(payload.title || '').trim();
  const description = String(payload.description || '').trim();
  const isRecurring = Boolean(payload.isRecurring);
  const recurrenceMonths = Number(payload.recurrenceMonths || 0);

  if (!title) throw createError(400, 'Title is required');
  if (isRecurring && recurrenceMonths <= 0) {
    throw createError(400, 'Recurring requirements must have recurrence months greater than 0');
  }

  const requirement = await ComplianceDocument.create({
    title,
    description,
    isRecurring,
    recurrenceMonths,
    createdBy: user.id,
  });

  return requirement;
};

export const updateRequirement = async (requirementId, payload) => {
  if (!mongoose.Types.ObjectId.isValid(requirementId)) {
    throw createError(400, 'Invalid requirement ID');
  }

  const title = String(payload.title || '').trim();
  const description = String(payload.description || '').trim();
  const isRecurring = Boolean(payload.isRecurring);
  const recurrenceMonths = Number(payload.recurrenceMonths || 0);

  if (!title) throw createError(400, 'Title is required');
  if (isRecurring && recurrenceMonths <= 0) {
    throw createError(400, 'Recurring requirements must have recurrence months greater than 0');
  }

  const updated = await ComplianceDocument.findByIdAndUpdate(
    requirementId,
    {
      title,
      description,
      isRecurring,
      recurrenceMonths,
    },
    { new: true, runValidators: true }
  );

  if (!updated) throw createError(404, 'Compliance requirement not found');
  return updated;
};

export const assignRequirement = async (requirementId, payload, user) => {
  if (!mongoose.Types.ObjectId.isValid(requirementId)) {
    throw createError(400, 'Invalid requirement ID');
  }

  const requirement = await ComplianceDocument.findById(requirementId).lean();
  if (!requirement) throw createError(404, 'Compliance requirement not found');

  const employeesPayload = Array.isArray(payload.employees) ? payload.employees : [];
  if (employeesPayload.length === 0) {
    throw createError(400, 'At least one employee assignment is required');
  }

  const defaultDueDate = toValidDate(payload.defaultDueDate);
  const employeeIds = employeesPayload
    .map((item) => item?.employeeId)
    .filter((id) => mongoose.Types.ObjectId.isValid(id));

  if (employeeIds.length === 0) {
    throw createError(400, 'Valid employeeId values are required');
  }

  const employees = await User.find({
    _id: { $in: employeeIds },
    role: 'employee',
    isActive: true,
  })
    .select('_id email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .lean();

  if (employees.length === 0) {
    throw createError(404, 'No active employees found for assignment');
  }

  const employeeById = new Map(employees.map((employee) => [String(employee._id), employee]));
  const operations = [];

  for (const item of employeesPayload) {
    const employeeId = String(item?.employeeId || '');
    if (!employeeById.has(employeeId)) continue;

    const overrideDueDate = toValidDate(item?.dueDate);
    const dueDate = overrideDueDate || defaultDueDate;

    if (!dueDate) {
      throw createError(400, 'Each assignment needs a dueDate or a valid defaultDueDate');
    }

    operations.push({
      updateOne: {
        filter: {
          complianceDocumentId: requirement._id,
          employeeId,
        },
        update: {
          $set: {
            dueDate,
          },
          $setOnInsert: {
            complianceDocumentId: requirement._id,
            employeeId,
            status: 'pending',
            createdBy: user.id,
          },
        },
        upsert: true,
      },
    });
  }

  if (operations.length === 0) {
    throw createError(400, 'No valid employees to assign');
  }

  await ComplianceAssignment.bulkWrite(operations, { ordered: false });

  const assignedEmployeeIds = operations.map((op) => String(op.updateOne.filter.employeeId));
  const assignments = await ComplianceAssignment.find({
    complianceDocumentId: requirement._id,
    employeeId: { $in: assignedEmployeeIds },
  }).lean();

  assignments.forEach((assignment) => {
    const employee = employeeById.get(String(assignment.employeeId));
    if (!employee?.email) return;
    notifyAssignedEmployee(employee, requirement, assignment);
  });

  return assignments;
};

export const getAllRequirements = async (showInactive = false) => {
  const filter = showInactive ? {} : { isActive: { $ne: false } };
  return ComplianceDocument.find(filter)
    .populate('createdBy', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .sort({ createdAt: -1 })
    .lean();
};

export const getAllAssignments = async () => {
  const assignments = await ComplianceAssignment.find({})
    .populate('employeeId', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .populate('complianceDocumentId', 'title description isRecurring recurrenceMonths')
    .populate('createdBy', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname role')
    .sort({ createdAt: -1 })
    .lean();

  if (!assignments.length) return [];

  const assignmentIds = assignments.map((assignment) => assignment._id);
  const submissions = await ComplianceSubmission.find({
    complianceAssignmentId: { $in: assignmentIds },
  })
    .populate('reviewedBy', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname role')
    .sort({ submittedAt: -1, updatedAt: -1 })
    .lean();

  const latestByAssignment = new Map();
  submissions.forEach((submission) => {
    const key = String(submission.complianceAssignmentId);
    if (!latestByAssignment.has(key)) {
      latestByAssignment.set(key, submission);
    }
  });

  return assignments.map((assignment) => {
    const latestSubmission = latestByAssignment.get(String(assignment._id)) || null;
    return {
      ...assignment,
      status: getAssignmentStatus(assignment, latestSubmission),
      latestSubmission,
    };
  });
};

export const getRequirementAssignments = async (requirementId) => {
  if (!mongoose.Types.ObjectId.isValid(requirementId)) {
    throw createError(400, 'Invalid requirement ID');
  }

  const requirement = await ComplianceDocument.findById(requirementId)
    .select('title description isRecurring recurrenceMonths')
    .lean();

  if (!requirement) throw createError(404, 'Compliance requirement not found');

  const assignments = await ComplianceAssignment.find({ complianceDocumentId: requirementId })
    .populate('employeeId', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .sort({ dueDate: 1, createdAt: -1 })
    .lean();

  if (!assignments.length) return [];

  const assignmentIds = assignments.map((assignment) => assignment._id);
  const submissions = await ComplianceSubmission.find({
    complianceAssignmentId: { $in: assignmentIds },
  })
    .populate('reviewedBy', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname role')
    .sort({ submittedAt: -1, updatedAt: -1 })
    .lean();

  const latestByAssignment = new Map();
  submissions.forEach((submission) => {
    const key = String(submission.complianceAssignmentId);
    if (!latestByAssignment.has(key)) {
      latestByAssignment.set(key, submission);
    }
  });

  return assignments.map((assignment) => {
    const latestSubmission = latestByAssignment.get(String(assignment._id)) || null;
    return {
      ...assignment,
      requirement,
      status: getAssignmentDetailStatus(latestSubmission),
      latestSubmission: latestSubmission
        ? {
            _id: latestSubmission._id,
            fileUrl: latestSubmission.fileUrl || '',
            submittedAt: latestSubmission.submittedAt || null,
            rejectionReason: latestSubmission.rejectionReason || '',
            reviewedBy: latestSubmission.reviewedBy || null,
            reviewedAt: latestSubmission.reviewedAt || null,
          }
        : null,
    };
  });
};

export const getRecentSubmissions = async () => {
  return ComplianceSubmission.find({})
    .populate('employeeId', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .populate('reviewedBy', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname role')
    .populate('complianceDocumentId', 'title description isRecurring recurrenceMonths')
    .populate('complianceAssignmentId', 'dueDate status')
    .sort({ submittedAt: -1, createdAt: -1 })
    .lean();
};

export const getEmployeeCompliance = async (employeeId) => {
  const assignments = await ComplianceAssignment.find({ employeeId })
    .populate('complianceDocumentId', 'title description isRecurring recurrenceMonths')
    .sort({ dueDate: 1, createdAt: -1 })
    .lean();

  if (!assignments.length) return [];

  const assignmentIds = assignments.map((assignment) => assignment._id);
  const submissions = await ComplianceSubmission.find({
    complianceAssignmentId: { $in: assignmentIds },
  }).lean();

  const submissionByAssignment = new Map(
    submissions.map((submission) => [String(submission.complianceAssignmentId), submission])
  );

  return assignments.map((assignment) => {
    const requirement = assignment.complianceDocumentId;
    const submission = submissionByAssignment.get(String(assignment._id));

    return {
      complianceDocumentId: requirement?._id,
      complianceAssignmentId: assignment._id,
      title: requirement?.title || 'Compliance Requirement',
      description: requirement?.description || '',
      dueDate: assignment.dueDate,
      isRecurring: Boolean(requirement?.isRecurring),
      recurrenceMonths: Number(requirement?.recurrenceMonths || 0),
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
  if (!mongoose.Types.ObjectId.isValid(documentId)) {
    throw createError(400, 'Invalid requirement ID');
  }

  const requirement = await ComplianceDocument.findById(documentId).lean();
  if (!requirement) throw createError(404, 'Compliance requirement not found');

  const assignment = await ComplianceAssignment.findOne({
    complianceDocumentId: requirement._id,
    employeeId,
  }).lean();

  if (!assignment) {
    throw createError(403, 'You are not assigned to this compliance requirement');
  }

  const fileUrl = String(payload.fileUrl || '').trim();
  if (!fileUrl) throw createError(400, 'fileUrl is required');

  const submission = await ComplianceSubmission.findOneAndUpdate(
    { complianceAssignmentId: assignment._id },
    {
      $set: {
        complianceDocumentId: requirement._id,
        employeeId,
        fileUrl,
        status: 'pending',
        rejectionReason: '',
        submittedAt: new Date(),
      },
      $setOnInsert: {
        complianceAssignmentId: assignment._id,
      },
    },
    { upsert: true, new: true, runValidators: true }
  ).lean();

  await ComplianceAssignment.findByIdAndUpdate(assignment._id, {
    $set: { status: 'pending' },
  });

  const employee = await User.findById(employeeId)
    .select('_id email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .lean();

  User.find({ role: { $in: ['admin', 'super-admin', 'hr'] } })
    .select('_id email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .lean()
    .then((admins) => {
      Promise.allSettled(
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
      ).catch((err) => logger.error(`[Compliance] submission admin email error: ${err.message}`));

      return Promise.allSettled(
        admins.map((admin) =>
          createNotification(
            admin._id,
            'compliance_submission',
            'Compliance Submission Received',
            `${getEmployeeName(employee)} submitted a document for ${requirement.title}`,
            '/admin/compliance',
            `compliance-submission-${submission._id}-${admin._id}`
          )
        )
      );
    })
    .catch((err) => logger.error(`[Compliance] submission admin notification error: ${err.message}`));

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

  const requirement = await ComplianceDocument.findById(submission.complianceDocumentId).lean();
  if (!requirement) throw createError(404, 'Compliance requirement not found');

  const assignment = await ComplianceAssignment.findById(submission.complianceAssignmentId);
  if (!assignment) throw createError(404, 'Compliance assignment not found');

  submission.status = status;
  submission.reviewedAt = new Date();
  submission.reviewedBy = reviewer.id;
  submission.rejectionReason = status === 'rejected' ? rejectionReason : '';

  if (status === 'compliant' && requirement.isRecurring && requirement.recurrenceMonths > 0) {
    submission.nextDueDate = addMonths(assignment.dueDate, requirement.recurrenceMonths);
  }

  await submission.save();

  assignment.status = status;
  await assignment.save();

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
    `compliance-review-${submission._id}-${status}`
  ).catch((err) => logger.error(`[Compliance] review notification error: ${err.message}`));

  return submission.toObject();
};

export const remindAssignment = async (assignmentId) => {
  if (!mongoose.Types.ObjectId.isValid(assignmentId)) {
    throw createError(400, 'Invalid assignment ID');
  }

  const assignment = await ComplianceAssignment.findById(assignmentId)
    .populate('employeeId', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .populate('complianceDocumentId', 'title')
    .lean();

  if (!assignment) throw createError(404, 'Compliance assignment not found');

  const latestSubmission = await ComplianceSubmission.findOne({ complianceAssignmentId: assignment._id })
    .sort({ submittedAt: -1, updatedAt: -1 })
    .lean();

  const status = getAssignmentDetailStatus(latestSubmission);
  if (status === 'compliant') {
    throw createError(400, 'Cannot send reminder for compliant assignment');
  }

  await sendReminderToAssignment(assignment, assignment.complianceDocumentId, assignment.employeeId);

  return {
    sent: true,
    assignmentId: assignment._id,
    employeeId: assignment.employeeId?._id,
  };
};

export const remindAllForRequirement = async (requirementId) => {
  if (!mongoose.Types.ObjectId.isValid(requirementId)) {
    throw createError(400, 'Invalid requirement ID');
  }

  const requirement = await ComplianceDocument.findById(requirementId)
    .select('title')
    .lean();

  if (!requirement) throw createError(404, 'Compliance requirement not found');

  const assignments = await ComplianceAssignment.find({ complianceDocumentId: requirementId })
    .populate('employeeId', 'email personalInfo.firstName personalInfo.lastName personalInfo.givenName personalInfo.surname')
    .lean();

  if (!assignments.length) {
    return { sent: 0 };
  }

  const assignmentIds = assignments.map((assignment) => assignment._id);
  const submissions = await ComplianceSubmission.find({
    complianceAssignmentId: { $in: assignmentIds },
  })
    .sort({ submittedAt: -1, updatedAt: -1 })
    .lean();

  const latestByAssignment = new Map();
  submissions.forEach((submission) => {
    const key = String(submission.complianceAssignmentId);
    if (!latestByAssignment.has(key)) {
      latestByAssignment.set(key, submission);
    }
  });

  const targets = assignments.filter((assignment) => {
    const latestSubmission = latestByAssignment.get(String(assignment._id));
    return getAssignmentDetailStatus(latestSubmission) !== 'compliant';
  });

  await Promise.allSettled(
    targets.map((assignment) =>
      sendReminderToAssignment(assignment, requirement, assignment.employeeId)
    )
  );

  return { sent: targets.length };
};
