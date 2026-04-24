import { logActivity } from '../../middleware/activityLogger.js';
import * as complianceService from './compliance.service.js';

export const createRequirementController = async (req, res, next) => {
  try {
    const requirement = await complianceService.createRequirement(req.body, req.user);
    logActivity(req, `Compliance requirement created: ${requirement.title}`, 'compliance', requirement._id);
    res.status(201).json({ success: true, data: requirement });
  } catch (error) {
    next(error);
  }
};

export const getAllRequirementsController = async (req, res, next) => {
  try {
    const requirements = await complianceService.getAllRequirements();
    res.status(200).json({ success: true, data: requirements });
  } catch (error) {
    next(error);
  }
};

export const getRequirementSubmissionsController = async (req, res, next) => {
  try {
    const submissions = await complianceService.getRequirementSubmissions(req.params.id);
    res.status(200).json({ success: true, data: submissions });
  } catch (error) {
    next(error);
  }
};

export const getEmployeeComplianceController = async (req, res, next) => {
  try {
    const records = await complianceService.getEmployeeCompliance(req.user.id);
    res.status(200).json({ success: true, data: records });
  } catch (error) {
    next(error);
  }
};

export const submitDocumentController = async (req, res, next) => {
  try {
    const submission = await complianceService.submitDocument(req.params.id, req.user.id, req.body);
    logActivity(req, `Compliance document submitted: ${req.params.id}`, 'compliance', submission._id);
    res.status(201).json({ success: true, data: submission });
  } catch (error) {
    next(error);
  }
};

export const reviewSubmissionController = async (req, res, next) => {
  try {
    const reviewed = await complianceService.reviewSubmission(req.params.id, req.body, req.user);
    logActivity(req, `Compliance submission reviewed: ${req.params.id} (${reviewed.status})`, 'compliance', reviewed._id);
    res.status(200).json({ success: true, data: reviewed });
  } catch (error) {
    next(error);
  }
};
