import InterviewSchedule from './interview.model.js';
import Applicant from '../applications/applicant.model.js';
import Job from '../jobs/job.model.js';
import { logger } from '../../utils/logger.js';
import { sendEmail } from '../../utils/email.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

const DEFAULT_TIMEZONE = process.env.DEFAULT_TIMEZONE ?? 'Asia/Manila';
const DEFAULT_TIME_SLOTS = ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00'];

const toSlot = (dateValue) => {
  const date = new Date(dateValue);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
};

export const getAvailableSlots = async (adminId, month, year) => {
  try {
    const monthNum = Number(month);
    const yearNum = Number(year);

    if (!monthNum || !yearNum || monthNum < 1 || monthNum > 12) {
      throw createError(400, 'Invalid month/year query parameters');
    }

    const startDate = new Date(yearNum, monthNum - 1, 1, 0, 0, 0, 0);
    const endDate = new Date(yearNum, monthNum, 0, 23, 59, 59, 999);

    const query = {
      scheduledAt: { $gte: startDate, $lte: endDate },
      status: { $nin: ['cancelled'] },
    };

    if (adminId) {
      query.adminId = adminId;
    }

    const schedules = await InterviewSchedule.find(query).select('scheduledAt');

    const bookedByDay = {};
    for (const interview of schedules) {
      const date = new Date(interview.scheduledAt);
      const day = date.getDate();
      const slot = toSlot(date);

      if (!bookedByDay[day]) {
        bookedByDay[day] = new Set();
      }
      bookedByDay[day].add(slot);
    }

    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
    const availableTimeSlots = {};
    const availableDates = [];

    for (let day = 1; day <= daysInMonth; day += 1) {
      const bookedSlots = bookedByDay[day] || new Set();
      const openSlots = DEFAULT_TIME_SLOTS.filter((slot) => !bookedSlots.has(slot));

      if (openSlots.length > 0) {
        availableDates.push(day);
      }

      availableTimeSlots[day] = openSlots;
    }

    return { availableDates, availableTimeSlots };
  } catch (error) {
    logger.error(`Get availability error: ${error.message}`);
    throw error;
  }
};

export const createInterview = async ({
  applicantEmail,
  scheduledAt,
  timezone,
  receiverName,
  adminId,
  jobId,
}) => {
  try {
    if (!applicantEmail || !scheduledAt || !receiverName) {
      throw createError(
        400,
        'Missing required fields: applicantEmail, scheduledAt, receiverName'
      );
    }

    const parsedDate = new Date(scheduledAt);
    if (Number.isNaN(parsedDate.getTime())) {
      throw createError(400, 'Invalid scheduledAt value');
    }

    // Resolve applicantId from email and validate stage — silent fail if not found
    let applicantId = undefined;
    try {
      const applicant = await Applicant.findOne({
        email: { $regex: new RegExp(`^${applicantEmail}$`, 'i') },
      })
        .select('_id stage')
        .lean();
      
      if (applicant) {
        applicantId = applicant._id;
        
        // Stage gate: only allow interview scheduling for candidates at 'interview', 'offer', or 'hired' stages
        const validStages = ['interview', 'offer', 'hired'];
        if (!validStages.includes(applicant.stage)) {
          throw createError(
            400,
            'Applicant must be at Interview stage or beyond to schedule an interview'
          );
        }
      }
    } catch (e) {
      if (e.status) {
        // Re-throw application errors (like stage validation)
        throw e;
      }
      logger.warn(`Could not resolve applicantId for ${applicantEmail}`);
    }

    const interview = new InterviewSchedule({
      applicantEmail,
      receiverName,
      scheduledAt: parsedDate,
      timezone: timezone || DEFAULT_TIMEZONE,
      adminId: adminId || undefined,
      jobId: jobId || undefined,
      applicantId: applicantId || undefined,
      status: 'scheduled',
    });

    await interview.save();

    // Send interview scheduling email (non-blocking, fire-and-forget)
    try {
      // Fetch applicant email from Applicant record for reliability
      let recipientEmail = applicantEmail;
      if (applicantId && !recipientEmail) {
        const applicant = await Applicant.findById(applicantId).select('email').lean();
        if (applicant?.email) {
          recipientEmail = applicant.email;
        }
      }

      if (recipientEmail && parsedDate) {
        const formattedDate = parsedDate.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        const formattedTime = parsedDate.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });

        const subject = 'Your Interview Has Been Scheduled';
        const timezoneDisplay = timezone || DEFAULT_TIMEZONE;
        const defaultTeamsNote = interview.meetingLink
          ? '<p><strong>Note:</strong> Please use Microsoft Teams and create an account to attend the interview.</p>'
          : '';
        const html = `
          <h2>${subject}</h2>
          <p>Hi ${receiverName || 'Candidate'},</p>
          <p>Your interview has been scheduled. Please see the details below:</p>
          <ul>
            <li><strong>Date:</strong> ${formattedDate}</li>
            <li><strong>Time:</strong> ${formattedTime} (${timezoneDisplay})</li>
          </ul>
          ${interview.meetingLink ? `<p><strong>Meeting Link:</strong> <a href="${interview.meetingLink}">${interview.meetingLink}</a></p>` : ''}
          ${interview.notes ? `<p><strong>Notes:</strong> ${interview.notes}</p>` : defaultTeamsNote}
          <p>Please confirm your attendance and prepare accordingly.</p>
          <p>Contact HR if you have any questions.</p>
        `;

        await sendEmail({
          to: recipientEmail,
          subject,
          html,
        });
      }
    } catch (emailErr) {
      logger.error(
        `Interview scheduling email failed: ${emailErr.message}`
      );
      // Non-blocking: do not throw or rollback interview creation
    }

    return interview;
  } catch (error) {
    logger.error(`Create interview error: ${error.message}`);
    throw error;
  }
};

export const getInterviews = async (filters = {}) => {
  try {
    const query = {};

    if (filters.status) {
      query.status = filters.status;
    } else {
      query.status = { $in: ['pending', 'scheduled', 'rescheduled'] };
    }

    if (filters.jobId) query.jobId = filters.jobId;
    if (filters.applicantId) query.applicantId = filters.applicantId;

    const interviews = await InterviewSchedule.find(query)
      .populate('applicantId', 'fullName email stage')
      .populate('jobId', 'title department')
      .populate('adminId', 'email personalInfo')
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    return interviews;
  } catch (error) {
    logger.error(`Get interviews error: ${error.message}`);
    throw error;
  }
};

export const updateInterviewStatus = async (interviewId, status) => {
  try {
    const validStatuses = ['pending', 'scheduled', 'completed', 'cancelled', 'rescheduled'];
    if (!validStatuses.includes(status)) {
      throw createError(400, `Invalid status. Must be one of: ${validStatuses.join(', ')}`);
    }

    const updated = await InterviewSchedule.findByIdAndUpdate(
      interviewId,
      { status },
      { new: true, runValidators: true }
    );

    if (!updated) {
      throw createError(404, 'Interview not found');
    }

    return updated;
  } catch (error) {
    logger.error(`Update interview status error: ${error.message}`);
    throw error;
  }
};

export const scheduleInterview = async (interviewId, { scheduledAt, timezone, meetingLink, notes }) => {
  try {
    if (!scheduledAt) {
      throw createError(400, 'scheduledAt is required');
    }

    const parsedDate = new Date(scheduledAt);
    if (Number.isNaN(parsedDate.getTime())) {
      throw createError(400, 'Invalid scheduledAt value');
    }

    const updated = await InterviewSchedule.findByIdAndUpdate(
      interviewId,
      {
        scheduledAt: parsedDate,
        timezone: timezone || DEFAULT_TIMEZONE,
        meetingLink: meetingLink || null,
        notes: notes || null,
        status: 'scheduled',
      },
      { new: true, runValidators: true }
    )
      .populate('applicantId', 'fullName email stage')
      .populate('jobId', 'title department')
      .populate('adminId', 'email personalInfo')
      .lean();

    if (!updated) {
      throw createError(404, 'Interview not found');
    }

    // Send interview scheduling email (non-blocking, fire-and-forget)
    try {
      // Get applicant email from populated applicantId or fallback to applicantEmail field
      let recipientEmail = null;
      if (updated.applicantId?.email) {
        recipientEmail = updated.applicantId.email;
      } else if (updated.applicantEmail) {
        recipientEmail = updated.applicantEmail;
      }

      if (recipientEmail && updated.scheduledAt) {
        const formattedDate = updated.scheduledAt.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        const formattedTime = updated.scheduledAt.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });

        const subject = 'Your Interview Has Been Scheduled';
        const timezoneDisplay = updated.timezone || DEFAULT_TIMEZONE;
        const defaultTeamsNote = updated.meetingLink
          ? '<p><strong>Note:</strong> Please use Microsoft Teams to attend the interview.</p>'
          : '';
        const html = `
          <h2>${subject}</h2>
          <p>Hi ${updated.receiverName || 'Candidate'},</p>
          <p>Your interview has been scheduled. Please see the details below:</p>
          <ul>
            <li><strong>Date:</strong> ${formattedDate}</li>
            <li><strong>Time:</strong> ${formattedTime} (${timezoneDisplay})</li>
          </ul>
          ${updated.meetingLink ? `<p><strong>Meeting Link:</strong> <a href="${updated.meetingLink}">${updated.meetingLink}</a></p>` : ''}
          ${updated.notes ? `<p><strong>Notes:</strong> ${updated.notes}</p>` : defaultTeamsNote}
          <p>Please confirm your attendance and prepare accordingly.</p>
          <p>Contact HR if you have any questions.</p>
        `;

        await sendEmail({
          to: recipientEmail,
          subject,
          html,
        });
      }
    } catch (emailErr) {
      logger.error(
        `Interview scheduling email failed: ${emailErr.message}`
      );
      // Non-blocking: do not throw or rollback interview update
    }

    return updated;
  } catch (error) {
    logger.error(`Schedule interview error: ${error.message}`);
    throw error;
  }
};
