import { logActivity } from '../../middleware/activityLogger.js';
import * as privacyService from './privacy.service.js';

/**
 * GET /privacy/policy
 * Get current active privacy policy
 */
export const getPolicyController = async (req, res, next) => {
  try {
    const policy = await privacyService.getCurrentPolicy();
    res.status(200).json({ success: true, data: policy });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /privacy/policy
 * Update privacy policy (admin/hr only)
 */
export const updatePolicyController = async (req, res, next) => {
  try {
    const policy = await privacyService.updatePolicy(req.body, req.user.id);
    logActivity(
      req,
      `Privacy policy updated to version ${policy.version}`,
      'privacy',
      policy._id
    );
    res.status(200).json({ success: true, data: policy });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /privacy/consent
 * Record user consent to privacy policy
 */
export const recordConsentController = async (req, res, next) => {
  try {
    const { policyId, policyVersion, consentType } = req.body;

    if (!policyId || !policyVersion) {
      const error = new Error('policyId and policyVersion are required');
      error.status = 400;
      throw error;
    }

    const ipAddress = req.ip || req.connection.remoteAddress || '';
    const consent = await privacyService.recordConsent(
      req.user.id,
      policyId,
      policyVersion,
      ipAddress,
      consentType || 'login'
    );

    logActivity(
      req,
      `Privacy policy consent recorded for version ${policyVersion}`,
      'privacy',
      consent._id
    );

    res.status(201).json({ success: true, data: consent });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /privacy/consent
 * Get all consents (admin/hr only)
 */
export const getConsentsController = async (req, res, next) => {
  try {
    const filters = {
      policyVersion: req.query.policyVersion,
      consentType: req.query.consentType,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
    };

    const consents = await privacyService.getAllConsents(filters);
    res.status(200).json({ success: true, data: consents });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /privacy/consent/me
 * Check if current user has agreed to current policy
 */
export const checkUserConsentController = async (req, res, next) => {
  try {
    const hasAgreed = await privacyService.hasUserAgreedToCurrentPolicy(
      req.user.id
    );
    const currentPolicy = await privacyService.getCurrentPolicy();

    res.status(200).json({
      success: true,
      data: {
        hasAgreed,
        currentPolicyVersion: currentPolicy.version,
        currentPolicyId: currentPolicy._id,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /privacy/consent/me/history
 * Get current user's consent history
 */
export const getUserConsentHistoryController = async (req, res, next) => {
  try {
    const consents = await privacyService.getUserConsents(req.user.id);
    res.status(200).json({ success: true, data: consents });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /privacy/policy/history (admin only)
 * Get all policy versions history
 */
export const getPolicyHistoryController = async (req, res, next) => {
  try {
    const history = await privacyService.getPolicyHistory();
    res.status(200).json({ success: true, data: history });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /privacy/policy/restore (admin only)
 * Restore old policy as new active version
 */
export const restorePolicyController = async (req, res, next) => {
  try {
    const { policyId, newVersion, effectiveDate } = req.body;
    if (!policyId || !newVersion || !effectiveDate) {
      const error = new Error('policyId, newVersion, and effectiveDate required');
      error.status = 400;
      throw error;
    }
    const restored = await privacyService.restorePolicyAsNew(policyId, req.user.id, newVersion, effectiveDate);
    logActivity(
      req,
      `Privacy policy restored to new version ${newVersion}`,
      'privacy',
      restored._id
    );
    res.status(200).json({ success: true, data: restored });
  } catch (error) {
    next(error);
  }
};

export default {
  getPolicyController,
  updatePolicyController,
  recordConsentController,
  getConsentsController,
  checkUserConsentController,
  getUserConsentHistoryController,
  getPolicyHistoryController,
  restorePolicyController,
};

