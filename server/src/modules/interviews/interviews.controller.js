import * as interviewService from './interviews.service.js';
import { createNotification } from '../notifications/notification.service.js';
import { logActivity } from '../../middleware/activityLogger.js';
import { logger } from '../../utils/logger.js';
import { clearCache } from '../../utils/cache.js';
import Applicant from '../applications/applicant.model.js';
import InterviewSchedule from './interview.model.js';

export const getAvailabilityController = async (req, res, next) => {
  try {
    const { adminId, month, year } = req.query;

    const availability = await interviewService.getAvailableSlots(adminId, month, year);

    res.status(200).json({
      success: true,
      data: availability,
    });
  } catch (error) {
    next(error);
  }
};

export const createInterviewController = async (req, res, next) => {
  try {
    const { applicantEmail, scheduledAt, timezone, receiverName, jobId } = req.body;

    const interview = await interviewService.createInterview({
      applicantEmail,
      scheduledAt,
      timezone,
      receiverName,
      adminId: req.user.id,
      jobId,
    });

    // Notify applicant user account of interview scheduling (silent fail)
    try {
      if (interview.applicantId) {
        const applicant = await Applicant.findById(interview.applicantId)
          .select('userId')
          .lean();

        if (applicant?.userId) {
        const interviewDate = new Date(interview.scheduledAt).toLocaleDateString('en-US', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        await createNotification(
          applicant.userId,
          'interview_scheduled',
          'Interview Scheduled',
          `Your interview is scheduled for ${interviewDate}`,
          '/applicant/applications',
          `interview_scheduled_${applicant.userId}_${interview._id}`
        );
        }
      }
    } catch (notifErr) {
      logger.error('Notification error:', notifErr);
    }

    logActivity(req, `Interview scheduled for: ${interview.candidateName ?? interview._id}`, 'interview', interview._id);

    clearCache();
    res.status(201).json({
      success: true,
      message: 'Interview booked successfully',
      data: interview,
    });
  } catch (error) {
    next(error);
  }
};

export const getInterviewsController = async (req, res, next) => {
  try {
    const interviews = await interviewService.getInterviews(req.query);

    res.status(200).json(interviews);
  } catch (error) {
    next(error);
  }
};

export const updateInterviewStatusController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({ error: 'status is required' });
    }

    const interview = await interviewService.updateInterviewStatus(id, status);

    logActivity(req, `Interview status changed to ${status}: ${id}`, 'interview', id);

    clearCache();
    res.status(200).json({
      success: true,
      message: 'Interview status updated successfully',
      data: interview,
    });
  } catch (error) {
    next(error);
  }
};

export const scheduleInterviewController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { scheduledAt, timezone, meetingLink, notes } = req.body;

    const interview = await interviewService.scheduleInterview(id, {
      scheduledAt,
      timezone,
      meetingLink,
      notes,
    });

    clearCache();
    res.status(200).json({
      success: true,
      message: 'Interview scheduled successfully',
      data: interview,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyInterviewsController = async (req, res) => {
  try {
    const userId = req.user.id;

    // Find the applicant record for this user
    const applicant = await Applicant.findOne({ userId })
      .select('_id')
      .lean();

    // If no applicant record, return empty array
    if (!applicant) {
      return res.status(200).json({
        success: true,
        data: [],
      });
    }

    const interviews = await InterviewSchedule.find({
      applicantId: applicant._id,
    })
      .populate('jobId', 'title department')
      .sort({ scheduledAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: interviews,
    });
  } catch (err) {
    logger.error('Get my interviews error:', err);
    return res.status(500).json({
      error: 'Failed to fetch interviews',
    });
  }
};
