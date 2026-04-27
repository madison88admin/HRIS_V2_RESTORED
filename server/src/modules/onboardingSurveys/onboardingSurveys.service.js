import OnboardingSurvey from './onboardingSurveys.model.js';
import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';
import { sendEmail } from '../../utils/email.js';
import { createNotification } from '../notifications/notification.service.js';

const SURVEY_LABELS = {
  'pre-joining': 'Pre-Joining',
  'week-1': 'Week 1',
  '30-day': '30-Day',
  '90-day': '90-Day',
  '120-day': '120-Day',
};

const buildNotificationEventKey = (type, recordId, suffix = '') => {
  const base = `${type}_${recordId}`;
  return suffix ? `${base}_${suffix}` : base;
};

export const getOnboardingSurveys = async ({ employeeId, surveyType, page = 1, limit = 50 } = {}) => {
  try {
    const filter = { };

    if (employeeId) {
      filter.employeeId = employeeId;
    }
    if (surveyType) {
      filter.surveyType = surveyType;
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    const [surveys, total] = await Promise.all([
      OnboardingSurvey.find(filter)
        .populate('employeeId', 'personalInfo.firstName personalInfo.lastName personalInfo.fullName email department positionTitle')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      OnboardingSurvey.countDocuments(filter)
    ]);

    const totalPages = Math.ceil(total / parseInt(limit));

    return {
      data: surveys,
      total,
      page: parseInt(page),
      totalPages,
    };
  } catch (error) {
    logger.error(`getOnboardingSurveys error: ${error.message}`);
    throw error;
  }
};

export const assignSurvey = async ({ employeeId, surveyType, dueDate }) => {
  try {
    const employee = await User.findById(employeeId).select('personalInfo.firstName personalInfo.lastName personalInfo.fullName email');
    
    if (!employee) {
      const err = new Error('Employee not found');
      err.status = 404;
      throw err;
    }

    // Check duplicate
    const existing = await OnboardingSurvey.findOne({ employeeId, surveyType });
    if (existing) {
      const err = new Error('Survey already assigned to this employee for this type');
      err.status = 409;
      throw err;
    }

    const survey = new OnboardingSurvey({
      employeeId,
      surveyType,
      dueDate: new Date(dueDate),
      status: 'pending',
    });

    await survey.save();

    // Send assignment notification to employee
    await notifyOnboardingSurveyAssigned(survey._id);

    logger.info(`Survey assigned: ${surveyType} to ${employee.personalInfo.fullName || employee.email}`);
    
    return survey;
  } catch (error) {
    logger.error(`assignSurvey error: ${error.message}`);
    throw error;
  }
};

export const remindOnboardingSurvey = async ({ surveyId }) => {
  try {
    const survey = await OnboardingSurvey.findById(surveyId)
      .populate('employeeId', 'personalInfo.firstName personalInfo.lastName personalInfo.fullName email')
      .lean();

    if (!survey) {
      const err = new Error('Survey not found');
      err.status = 404;
      throw err;
    }

    if (survey.status === 'submitted') {
      const err = new Error('Cannot remind submitted survey');
      err.status = 400;
      throw err;
    }

    // Rate limit: 1 reminder per day per survey
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const lastReminder = new Date(survey.lastReminderSentAt || 0);
    if (lastReminder >= today) {
      const err = new Error('Reminder already sent today');
      err.status = 429;
      throw err;
    }

    // Send reminder email
    const employee = survey.employeeId;
    await sendEmail({
      to: employee.email,
      subject: `Reminder: ${SURVEY_LABELS[survey.surveyType]} Survey Due`,
      html: `
        <h3>Reminder: ${SURVEY_LABELS[survey.surveyType]} Onboarding Survey</h3>
        <p>Hi ${employee.personalInfo.fullName || employee.personalInfo.firstName || 'there'},</p>
        <p>Your <strong>${SURVEY_LABELS[survey.surveyType]}</strong> onboarding survey is due <strong>${survey.dueDate.toLocaleDateString('en-PH')}</strong>.</p>
        <p>Please complete it through your employee dashboard.</p>
        <p>Thank you,<br/>HR Team</p>
      `,
    });

    // Update last reminder
    await OnboardingSurvey.findByIdAndUpdate(surveyId, {
      lastReminderSentAt: new Date(),
    });

    logger.info(`Reminder sent for survey ${surveyId} to ${employee.email}`);
    
    return survey;
  } catch (error) {
    logger.error(`remindOnboardingSurvey error: ${error.message}`);
    throw error;
  }
};

export const notifyOnboardingSurveyAssigned = async (surveyId) => {
  try {
    const survey = await OnboardingSurvey.findById(surveyId)
      .populate('employeeId', 'personalInfo.fullName email')
      .lean();

    if (!survey) return;

    const employee = survey.employeeId;
    const eventKey = `survey_assigned_${survey._id}`;

    await createNotification(
      employee._id,
      'onboarding_survey_assigned',
      `New Onboarding Survey: ${SURVEY_LABELS[survey.surveyType]}`,
      `Please complete your ${SURVEY_LABELS[survey.surveyType]} survey by ${survey.dueDate.toLocaleDateString('en-PH')}`,
      '/employee/onboarding-surveys',
      eventKey
    );

    logger.info(`Notification sent for assigned survey ${surveyId}`);
  } catch (error) {
    logger.error(`notifyOnboardingSurveyAssigned error: ${error.message}`);
  }
};

