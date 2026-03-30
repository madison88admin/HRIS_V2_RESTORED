import Inquiry from './inquiry.model.js';
import { paginate } from '../../utils/paginate.js';
import { sendEmail } from '../../utils/email.js';
import { logger } from '../../utils/logger.js';
import { createNotification } from '../notifications/notification.service.js';
import User from '../auth/user.model.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

export const createInquiry = async (data) => {
  const { name, email, subject, message } = data;

  if (!name || !email || !subject || !message) {
    throw createError(400, 'name, email, subject, and message are required');
  }

  const inquiry = await Inquiry.create({
    name,
    email,
    subject,
    message,
  });

  // Auto-reply must never block inquiry creation.
  try {
    sendEmail({
      to: inquiry.email,
      subject: `We received your inquiry: ${inquiry.subject}`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px">
          <h2 style="color:#1a3a5c;margin:0 0 8px">Thanks for contacting Madison 88</h2>
          <p style="color:#4b5563;line-height:1.6;margin:0 0 12px">
            Hi ${inquiry.name}, we received your message and our team will review it shortly.
          </p>
          <div style="background:#f8f9fa;border-radius:8px;padding:12px;margin:0 0 12px">
            <p style="margin:0 0 4px;font-size:12px;color:#6b7280">Subject</p>
            <p style="margin:0;font-weight:600;color:#1a3a5c">${inquiry.subject}</p>
          </div>
          <p style="color:#6b7280;font-size:12px;margin:0">Madison 88 HR Team</p>
        </div>
      `,
    }).catch((err) => {
      logger.error(`Inquiry auto-reply failed for ${inquiry.email}: ${err.message}`);
    });
  } catch (err) {
    logger.error(`Inquiry auto-reply setup failed for ${inquiry.email}: ${err.message}`);
  }

  // Notify admins and HR of new inquiry — non-blocking, fire-and-forget
  User.find({
    role: { $in: ['admin', 'super-admin', 'hr'] }
  }).select('_id').lean()
    .then(admins =>
      Promise.allSettled(
        admins.map(admin =>
          createNotification(
            admin._id,
            'new_inquiry',
            'New Inquiry Received',
            inquiry.subject,
            '/admin/inquiries',
            'inquiry_update'
          )
        )
      )
    )
    .catch(err =>
      logger.error(`Inquiry admin notification error: ${err.message}`)
    );

  return inquiry;
};

export const getInquiries = async ({ page, limit, status } = {}) => {
  const { skip, limit: pageLimit, page: currentPage } = paginate(page, limit || 20);

  const query = {};
  if (status) {
    query.status = status;
  }

  const [data, total] = await Promise.all([
    Inquiry.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(pageLimit)
      .lean(),
    Inquiry.countDocuments(query),
  ]);

  return {
    data,
    total,
    page: currentPage,
    totalPages: Math.ceil(total / pageLimit),
  };
};

export const updateInquiryStatus = async (id, status) => {
  const allowed = ['unread', 'read', 'archived'];
  if (!allowed.includes(status)) {
    throw createError(400, `Invalid status. Allowed: ${allowed.join(', ')}`);
  }

  const updated = await Inquiry.findByIdAndUpdate(
    id,
    { status },
    { new: true, runValidators: true }
  );

  if (!updated) {
    throw createError(404, 'Inquiry not found');
  }

  return updated;
};
