import mongoose from 'mongoose';
import { PrivacyPolicy, PrivacyConsent } from './privacy.model.js';
import User from '../auth/user.model.js';
import { logger } from '../../utils/logger.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

const DEFAULT_PRIVACY_POLICY = `Madison 88 Privacy Policy

Last updated: August 28, 2025

INTRODUCTION

This Privacy Policy meticulously outlines the framework by which Madison 88 collects, utilizes, stores, and safeguards personal and sensitive information throughout the entire applicant, recruitment, and employment lifecycle. This policy reflects our steadfast commitment to upholding the highest standards of data protection across all jurisdictions where we operate, including the Philippines, the United States, and Indonesia, ensuring compliance with relevant legal and regulatory requirements.

INFORMATION WE COLLECT

We may collect the following categories of information during your engagement with Madison 88's application and employment processes. The collection of this data is strictly limited to what is necessary for our legitimate business and human resources purposes.

Personal Identifiers: This includes foundational information such as your full name, residential address, email address, and phone number. We also collect demographic data, date of birth, and government-issued identification numbers (e.g., social security numbers, passport numbers) to verify identity and comply with legal mandates.

Professional Background: Comprehensive data related to your professional qualifications, including your resume or curriculum vitae (CV), a formal cover letter, detailed employment history, educational qualifications and transcripts, and any relevant professional certifications or licenses.

Recruitment Data: Information generated during the recruitment and assessment process, such as detailed interview notes, the results of aptitude or skills assessments, your stated job preferences, and your salary expectations.

Sensitive Information: We may, where permissible by law and with your explicit consent, collect certain sensitive data. This includes your citizenship or nationality for work authorization purposes, health-related information (e.g., medical certificates, accommodation requests) to ensure workplace safety and manage benefits, and other demographic data for diversity and inclusion reporting.

Reference and Background Checks: As part of our due diligence, we collect information from third-party verification services and professional references to validate your background and credentials. This process is conducted with your prior consent and in full compliance with applicable laws.

System Usage Data: To ensure the security and functionality of our internal systems, we may collect activity logs from our Human Resource Information System (HRIS). This includes data on how you interact with our platforms for legitimate administrative and security purposes.

Legal Compliance Data: We collect and process any information specifically required to comply with mandatory legal obligations, including labor laws, immigration regulations, and tax reporting requirements in the jurisdictions where we operate.

HOW WE USE YOUR INFORMATION

Your personal and sensitive data is used for legitimate, specified, and transparent business and human resources purposes. Each use case is directly linked to the objectives of a fair and effective recruitment process and the subsequent management of employment.

Evaluating Suitability for Roles: We meticulously evaluate your qualifications, skills, and professional experience to determine your suitability for current or future roles within Madison 88.

Communication and Engagement: Your information is used to communicate with you effectively throughout every stage of the recruitment process, including scheduling interviews, providing updates, and extending job offers.

Background and Reference Validation: We use your data to conduct thorough background and reference checks to confirm the accuracy of the information you have provided.

Legal and Regulatory Compliance: We utilize your data to fulfill all legal and regulatory obligations, including reporting requirements, and to respond to legal inquiries or law enforcement requests. This ensures our operations remain compliant with the laws of the Philippines, the United States, and Indonesia.

Employment Record Management and Benefits Administration: For successful candidates, your information is used to establish and manage your official employment record, administer payroll and benefits, and ensure a seamless onboarding experience.

Process Improvement and Analytics: We may use anonymized or aggregated data to analyze and improve the effectiveness of our recruitment, hiring, and HR processes. This enables us to refine our practices and enhance the overall candidate and employee experience.

Data Security and Incident Response: Your information is used to maintain the security and integrity of our systems. In the event of a security breach or legal inquiry, we use your data to investigate, respond to, and mitigate any potential harm in accordance with our legal obligations.

DATA SHARING

We may share your data with select entities to facilitate our business operations and to fulfill legal obligations, all while maintaining the highest level of security and confidentiality.

Authorized Madison 88 Personnel and Affiliates: Your information is shared on a need-to-know basis with authorized employees and affiliates who require access to perform their duties related to your application or employment.

Third-Party Service Providers: We engage trusted third-party service providers to assist with specific functions, such as conducting background checks, managing our Human Resource Information System (HRIS), and providing technical support. These providers are contractually bound to process data only for the purposes we specify and to maintain its confidentiality and security.

Government Agencies or Regulators: Your data may be shared with government agencies, regulatory bodies, or law enforcement authorities when legally mandated or to comply with a valid court order or legal process.

International Entities: In our global operations, your data may be transferred across jurisdictions. Madison 88 implements appropriate safeguards to protect your information during these cross-border transfers, ensuring that the recipient entities are held to data protection standards comparable to those in your home jurisdiction.

DATA RETENTION

We retain your information for a reasonable period following the conclusion of your application or employment. The specific duration of retention is determined by the nature of the data and the purpose of its retention, which includes:

Legal and Regulatory Compliance: We retain data for as long as required to comply with applicable laws, statutes of limitations, and record-keeping obligations.

Future Opportunities: We may retain your information to consider you for future employment opportunities, unless you have requested its deletion.

Legal Claims and Defense: Data may be retained for a necessary period to defend against potential legal claims or to pursue our legal rights.

Process Improvement: Anonymized data may be retained indefinitely to analyze and improve our recruitment and HR practices, provided it no longer contains personally identifiable information.

YOUR RIGHTS

Depending on your jurisdiction and the applicable data protection laws, you may be entitled to exercise certain rights concerning your personal data. Madison 88 is committed to facilitating the exercise of these rights, which may include:

Right to Access and Review: You have the right to request and receive a copy of the personal data we hold about you.

Right to Rectification or Erasure: You may request the correction of inaccurate or incomplete data, or the deletion of your personal data under certain conditions.

Right to Withdraw Consent: You have the right to withdraw your consent to data processing at any time, where consent is the basis for that processing.

Right to Object: You may object to the processing of your personal data for specific purposes, such as direct marketing.

Right to Lodge a Complaint: You have the right to file a complaint with the relevant data protection authority in your jurisdiction if you believe your privacy rights have been violated.

COMPLIANCE WITH APPLICABLE LAWS

Madison 88 is committed to compliance with all applicable data protection laws in the Philippines (Data Privacy Act of 2012), the United States (various federal and state laws including the Colorado Privacy Act), and Indonesia (Personal Data Protection Law No. 27 of 2022). Our policies and procedures are designed to ensure that your personal data is processed in accordance with these frameworks.

For questions or to exercise your rights regarding your personal data, please contact our IT Security at it.d@madison88.com.`;

/**
 * Get the current active privacy policy
 */
export const getCurrentPolicy = async () => {
  const policy = await PrivacyPolicy.findOne({ isActive: true }).sort({
    effectiveDate: -1,
  });
  if (!policy) {
    // Auto-create default policy if none exists instead of throwing 404
    return await ensureDefaultPolicy();
  }
  return policy;
};

/**
 * Update/create a new privacy policy version
 * Deactivates all other versions
 */
export const updatePolicy = async (data, adminId) => {
  if (!data.content || !data.version) {
    throw createError(400, 'Content and version are required');
  }

  // Deactivate all existing policies
  await PrivacyPolicy.updateMany({ isActive: true }, { isActive: false });

  // Create new policy
  const newPolicy = await PrivacyPolicy.create({
    content: data.content,
    version: data.version,
    effectiveDate: data.effectiveDate || new Date(),
    updatedBy: adminId,
    isActive: true,
  });

  return newPolicy;
};

/**
 * Record user consent to a policy
 */
export const recordConsent = async (userId, policyId, policyVersion, ipAddress, consentType = 'login') => {
  if (!mongoose.Types.ObjectId.isValid(userId) || !mongoose.Types.ObjectId.isValid(policyId)) {
    throw createError(400, 'Invalid userId or policyId');
  }

  const consent = await PrivacyConsent.create({
    userId,
    policyId,
    policyVersion,
    ipAddress,
    consentType,
  });

  return consent;
};

/**
 * Check if user has agreed to the current policy version
 */
export const hasUserAgreedToCurrentPolicy = async (userId) => {
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw createError(400, 'Invalid userId');
  }

  const currentPolicy = await getCurrentPolicy();

  const consent = await PrivacyConsent.findOne({
    userId,
    policyVersion: currentPolicy.version,
  });

  return !!consent;
};

/**
 * Get all consents with populated user info and filters
 */
export const getAllConsents = async (filters = {}) => {
  const query = {};

  if (filters.policyVersion) {
    query.policyVersion = filters.policyVersion;
  }

  if (filters.consentType) {
    query.consentType = filters.consentType;
  }

  if (filters.startDate || filters.endDate) {
    query.agreedAt = {};
    if (filters.startDate) {
      query.agreedAt.$gte = new Date(filters.startDate);
    }
    if (filters.endDate) {
      query.agreedAt.$lte = new Date(filters.endDate);
    }
  }

  const consents = await PrivacyConsent.find(query)
.populate('userId', 'email personalInfo role')
    .sort({ agreedAt: -1 });

  return consents;
};

/**
 * Get all consents for a specific user
 */
export const getUserConsents = async (userId) => {
  const consents = await PrivacyConsent.find({ userId })
    .populate('policyId', 'version effectiveDate')
    .sort({ agreedAt: -1 });

  return consents;
};

/**
 * Get all policy history (admin only)
 * Returns all versions sorted by creation date desc
 */
export const getPolicyHistory = async () => {
  return await PrivacyPolicy.find({})
.populate('updatedBy', 'email personalInfo role')
    .sort({ createdAt: -1 });
};

/**
 * Restore policy as new version (admin only)
 */
export const restorePolicyAsNew = async (policyId, adminId, newVersion, effectiveDate) => {
  if (!mongoose.Types.ObjectId.isValid(policyId)) {
    throw createError(400, 'Invalid policyId');
  }

  const oldPolicy = await PrivacyPolicy.findById(policyId);
  if (!oldPolicy) {
    throw createError(404, 'Policy version not found');
  }

  // Deactivate current active
  await PrivacyPolicy.updateMany({ isActive: true }, { isActive: false });

  // Create restored version
  const restored = await PrivacyPolicy.create({
    content: oldPolicy.content,
    version: newVersion,
    effectiveDate: new Date(effectiveDate),
    updatedBy: adminId,
    isActive: true,
  });

  return restored;
};

/**
 * Ensure default policy exists on first run
 */
export const ensureDefaultPolicy = async () => {

  const existingPolicy = await PrivacyPolicy.findOne();
  if (existingPolicy) return existingPolicy;

  logger.info('[Privacy] Creating default privacy policy');

  const defaultPolicy = await PrivacyPolicy.create({
    content: DEFAULT_PRIVACY_POLICY,
    version: '1.0',
    effectiveDate: new Date(),
    updatedBy: null, // System-generated
    isActive: true,
  });

  return defaultPolicy;
};

export default {
  getCurrentPolicy,
  updatePolicy,
  recordConsent,
  hasUserAgreedToCurrentPolicy,
  getAllConsents,
  getUserConsents,
  ensureDefaultPolicy,
};
