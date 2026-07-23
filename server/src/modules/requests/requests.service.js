import Request from './request.model.js';
import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';
import { sendEmail } from '../../utils/email.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

export const createRequest = async (
  userId,
  { type, subject, message, date, priority }
) => {
  try {
    if (!type || !subject || !message)
      throw createError(400, 'type, subject and message are required');

    const employee = await User.findOne({
      _id: userId,
      role: 'employee',
    }).select('isActive terminatedAt').lean();

    if (!employee)
      throw createError(404, 'Employee not found');

    if (!employee.isActive || employee.terminatedAt)
      throw createError(
        400,
        'Inactive or terminated employees cannot submit requests'
      );

    const request = await Request.create({
      userId,
      type,
      subject: subject.trim(),
      message: message.trim(),
      date: date ? new Date(date) : undefined,
      priority: priority || 'normal',
    });
    return request;
  } catch (error) {
    logger.error(`Create request error: ${error.message}`);
    throw error;
  }
};

export const getMyRequests = async (userId, type) => {
  try {
    const query = { userId };
    if (type) query.type = type;
    return await Request.find(query).sort({ createdAt: -1 });
  } catch (error) {
    logger.error(`Get my requests error: ${error.message}`);
    throw error;
  }
};

export const getAllRequests = async ({ type, status }) => {
  try {
    const query = {};
    if (type) query.type = type;
    if (status) query.status = status;
    return await Request.find(query)
      .populate('userId', 'email personalInfo.firstName personalInfo.surname')
      .sort({ createdAt: -1 });
  } catch (error) {
    logger.error(`Get all requests error: ${error.message}`);
    throw error;
  }
};

export const updateRequestStatus = async (
  requestId,
  { status, adminNote, reviewer }
) => {
  try {
    const validStatuses = ['pending', 'reviewed', 'approved', 'rejected'];
    if (!validStatuses.includes(status))
      throw createError(400, 'Invalid status');

    const reviewerName = reviewer?.personalInfo?.fullName
      || [reviewer?.personalInfo?.firstName, reviewer?.personalInfo?.lastName].filter(Boolean).join(' ')
      || reviewer?.email
      || reviewer?.id
      || '';
    const reviewerRole = reviewer?.role || '';

    const updated = await Request.findByIdAndUpdate(
      requestId,
      {
        status,
        ...(adminNote ? { adminNote } : {}),
        ...(status === 'approved'
          ? { approvedBy: reviewerName, approvedByRole: reviewerRole, approvedAt: new Date() }
          : {}),
      },
      { new: true, runValidators: true }
    );
    if (!updated) throw createError(404, 'Request not found');

    // Send status notification emails (non-blocking, fire-and-forget)
    if (status === 'approved' || status === 'rejected') {
      try {
        // Fetch full request with user details
        const fullRequest = await Request.findById(requestId).populate(
          'userId',
          'email personalInfo.firstName personalInfo.surname'
        );

        if (fullRequest && fullRequest.userId?.email) {
          const userName =
            fullRequest.userId.personalInfo?.firstName ||
            fullRequest.userId.personalInfo?.surname ||
            'Employee';
          const typeLabel =
            fullRequest.type.charAt(0).toUpperCase() +
            fullRequest.type.slice(1);
          const subject =
            status === 'approved'
              ? 'Your Request Has Been Approved'
              : 'Your Request Has Been Denied';

          const adminNoteSection = fullRequest.adminNote
            ? `<p><strong>Admin Notes:</strong> ${fullRequest.adminNote}</p>`
            : '';
          const approvalSection = fullRequest.approvedBy
            ? `<p><strong>Approved By:</strong> ${fullRequest.approvedBy}${fullRequest.approvedAt ? ` on ${new Date(fullRequest.approvedAt).toLocaleString()}` : ''}</p>`
            : '';

          const html = `
            <h2>${subject}</h2>
            <p>Hi ${userName},</p>
            <p>Your request has been reviewed and ${status}.</p>
            <ul>
              <li><strong>Request Type:</strong> ${typeLabel}</li>
              <li><strong>Subject:</strong> ${fullRequest.subject}</li>
              <li><strong>Status:</strong> ${status.charAt(0).toUpperCase() + status.slice(1)}</li>
            </ul>
            ${adminNoteSection}
            ${approvalSection}
            <p>Please contact HR if you have any questions about this decision.</p>
          `;

          await sendEmail({
            to: fullRequest.userId.email,
            subject,
            html,
          });
        }
      } catch (emailErr) {
        logger.error(
          `Request status email failed for request ${requestId}: ${emailErr.message}`
        );
        // Non-blocking: do not throw or rollback status update
      }
    }

    return updated;
  } catch (error) {
    logger.error(`Update request error: ${error.message}`);
    throw error;
  }
};
