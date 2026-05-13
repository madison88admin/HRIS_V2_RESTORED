import {
  getOnboardingSurveys,
  assignSurvey,
  remindOnboardingSurvey,
} from './onboardingSurveys.service.js';
import { submitPreJoiningSurvey, submitWeek1Survey, submit30DaySurvey, submit90DaySurvey, submit120DaySurvey } from '../onboarding/onboarding.service.js';
import { logger } from '../../utils/logger.js';

/**
 * @route POST /api/onboardingSurveys/submit
 * @desc Employee submits onboarding survey (unified endpoint)
 * @access Employee, Admin, Super-Admin, HR
 */
export const submitSurveyController = async (req, res) => {
  try {
    const { surveyType, rating, responses = {} } = req.body;

    if (!surveyType || rating === undefined) {
      return res.status(400).json({ error: 'surveyType and rating are required' });
    }

    let result;
    switch (surveyType) {
      case 'pre-joining':
        result = await submitPreJoiningSurvey({
          employeeId: req.user.id,
          rating,
          responses
        });
        break;
      case 'week-1':
        result = await submitWeek1Survey({
          employeeId: req.user.id,
          rating,
          responses
        });
        break;
      case '30-day':
        result = await submit30DaySurvey(req.user.id, { rating, responses });
        break;
      case '90-day':
        result = await submit90DaySurvey(req.user.id, { rating, responses });
        break;
      case '120-day':
        result = await submit120DaySurvey(req.user.id, { rating, responses });
        break;
      default:
        return res.status(400).json({ error: 'Invalid survey type' });
    }

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    logger.error(`Submit survey error: ${err.message}`);
    return res.status(err.status || 500).json({ error: err.message || 'Failed to submit survey' });
  }
};
export const getOnboardingSurveysController = async (req, res) => {
  try {
    const { employeeId, surveyType, page = 1, limit = 50 } = req.query;
    const result = await getOnboardingSurveys({ employeeId, surveyType, page, limit });
    return res.status(200).json({
      success: true,
      data: result.data,
      total: result.total,
      page: result.page,
      totalPages: result.totalPages,
    });
  } catch (err) {
    logger.error(`Get onboarding surveys error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to fetch onboarding surveys' });
  }
};

/**
 * @route POST /api/onboardingSurveys/assign
 * @desc Admin assigns onboarding survey to employee
 * @access Admin, Super-Admin, HR
 */
export const assignSurveyController = async (req, res) => {
  try {
    const { employeeId, surveyType, dueDate } = req.body;
    if (!employeeId || !surveyType || !dueDate) {
      return res.status(400).json({ error: 'employeeId, surveyType, and dueDate are required' });
    }
    
    const survey = await assignSurvey({ employeeId, surveyType, dueDate });
    
    return res.status(201).json({ 
      success: true, 
      data: survey 
    });
  } catch (err) {
    logger.error(`Assign survey error: ${err.message}`);
    return res.status(err.status || 500).json({ error: err.message || 'Failed to assign survey' });
  }
};

/**
 * @route POST /api/onboardingSurveys/:id/remind
 * @desc Send reminder for onboarding survey
 * @access Admin, Super-Admin, HR
 */
export const remindOnboardingSurveyController = async (req, res) => {
  try {
    const survey = await remindOnboardingSurvey({ surveyId: req.params.id });
    return res.status(200).json({
      success: true,
      data: survey,
    });
  } catch (err) {
    logger.error(`Remind onboarding survey error: ${err.message}`);
    return res.status(err.status || 500).json({ error: err.message || 'Failed to send reminder' });
  }
};

