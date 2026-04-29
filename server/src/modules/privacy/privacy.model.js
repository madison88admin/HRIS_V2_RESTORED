import mongoose from 'mongoose';

/**
 * PrivacyPolicy Schema
 * Stores the official privacy policy versions
 */
const privacyPolicySchema = new mongoose.Schema(
  {
    content: {
      type: String,
      required: true,
    },
    version: {
      type: String,
      required: true,
      unique: true,
    },
    effectiveDate: {
      type: Date,
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

/**
 * PrivacyConsent Schema
 * Records user consent to privacy policies
 */
const privacyConsentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    policyVersion: {
      type: String,
      required: true,
    },
    policyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PrivacyPolicy',
      required: true,
    },
    agreedAt: {
      type: Date,
      default: Date.now,
    },
    ipAddress: String,
    consentType: {
      type: String,
      enum: ['login', 'onboarding'],
      default: 'login',
    },
  },
  { timestamps: true }
);

export const PrivacyPolicy = mongoose.model('PrivacyPolicy', privacyPolicySchema);
export const PrivacyConsent = mongoose.model('PrivacyConsent', privacyConsentSchema);

export default { PrivacyPolicy, PrivacyConsent };
