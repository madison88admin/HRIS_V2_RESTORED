import {
  getOnboardingSurveys,
  assignSurvey,
  remindOnboardingSurvey,
} from './onboardingSurveys.service.js';
import { logger } from '../../utils/logger.js';

/**
 * @route GET /api/onboardingSurveys
 * @desc Admin/HR fetch all onboarding surveys (assignments and submissions)
 * @access Admin, Super-Admin, HR
 */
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

