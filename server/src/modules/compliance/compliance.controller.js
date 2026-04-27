export const deactivateRequirementController = async (req, res, next) => {
  try {
    const requirement = await complianceService.deactivateRequirement(req.params.id);
    logActivity(req, `Compliance requirement deactivated: ${req.params.id}`, 'compliance', req.params.id);
    res.status(200).json({ success: true, data: requirement });
  } catch (error) {
    next(error);
  }
};

export const reactivateRequirementController = async (req, res, next) => {
  try {
    const requirement = await complianceService.reactivateRequirement(req.params.id);
    logActivity(req, `Compliance requirement reactivated: ${req.params.id}`, 'compliance', req.params.id);
    res.status(200).json({ success: true, data: requirement });
  } catch (error) {
    next(error);
  }
};

export const deleteRequirementController = async (req, res, next) => {
  try {
    const requirement = await complianceService.deleteRequirement(req.params.id);
    logActivity(req, `Compliance requirement deleted: ${req.params.id}`, 'compliance', req.params.id);
    res.status(200).json({ success: true, data: requirement });
  } catch (error) {
    next(error);
  }
};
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

export const updateRequirementController = async (req, res, next) => {
  try {
    const requirement = await complianceService.updateRequirement(req.params.id, req.body, req.user);
    logActivity(req, `Compliance requirement updated: ${requirement.title}`, 'compliance', requirement._id);
    res.status(200).json({ success: true, data: requirement });
  } catch (error) {
    next(error);
  }
};

export const getAllRequirementsController = async (req, res, next) => {
  try {
    const showInactive = req.query.showInactive === '1' || req.query.showInactive === 'true';
    const requirements = await complianceService.getAllRequirements(showInactive);
    res.status(200).json({ success: true, data: requirements });
  } catch (error) {
    next(error);
  }
};

export const assignRequirementController = async (req, res, next) => {
  try {
    const assignments = await complianceService.assignRequirement(req.params.id, req.body, req.user);
    logActivity(req, `Compliance requirement assigned: ${req.params.id}`, 'compliance', req.params.id);
    res.status(200).json({ success: true, data: assignments });
  } catch (error) {
    next(error);
  }
};

export const getAllAssignmentsController = async (req, res, next) => {
  try {
    const assignments = await complianceService.getAllAssignments();
    res.status(200).json({ success: true, data: assignments });
  } catch (error) {
    next(error);
  }
};

export const getRequirementAssignmentsController = async (req, res, next) => {
  try {
    const assignments = await complianceService.getRequirementAssignments(req.params.id);
    res.status(200).json({ success: true, data: assignments });
  } catch (error) {
    next(error);
  }
};

export const getRecentSubmissionsController = async (req, res, next) => {
  try {
    const submissions = await complianceService.getRecentSubmissions();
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

export const remindAssignmentController = async (req, res, next) => {
  try {
    const result = await complianceService.remindAssignment(req.params.id);
    logActivity(req, `Compliance reminder sent for assignment: ${req.params.id}`, 'compliance', req.params.id);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const remindAllForRequirementController = async (req, res, next) => {
  try {
    const result = await complianceService.remindAllForRequirement(req.params.id);
    logActivity(req, `Compliance reminders sent for requirement: ${req.params.id}`, 'compliance', req.params.id);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};
