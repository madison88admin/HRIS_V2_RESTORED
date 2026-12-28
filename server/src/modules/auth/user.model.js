import mongoose from 'mongoose';
import bcryptjs from 'bcryptjs';
import { encrypt } from '../../utils/encrypt.js';

/**
 * MODEL POLICY - Madison 88 HRIS
 *
 * User is the SINGLE source of truth for all identity,
 * profile, government IDs, and payroll account data.
 *
 * Rules:
 * - All auth/reports/profile queries -> User model only
 * - Employee model (if it exists) -> extension-only
 *   stores: jobHistory, promotions, disciplinary records
 *   NEVER duplicates: personalInfo, govIds, payroll
 * - seed.js may reference Employee for legacy seeding only
 *   - never import Employee in runtime service files
 * - Always use User.sanitizeUser() before sending to client
 * - Always use .select('+password') only in auth flows
 */

const encryptedFieldRegex = /^[a-f0-9]{32}:[a-f0-9]+$/i;

const shouldEncrypt = (value) => {
  if (!value || typeof value !== 'string') {
    return false;
  }
  return !encryptedFieldRegex.test(value);
};

// Exported so consumers (e.g. getEmployees filter) stay in sync with the model enum.
// If a new status is added here, filter guards that import this will automatically pick it up.
export const EMPLOYMENT_STATUS_VALUES = ['probationary', 'regular', 'terminated', 'fixed-term', 'active', 'inactive'];
export const EMPLOYMENT_COUNTRY_VALUES = ['Philippines', 'USA', 'Indonesia', 'China', 'Taiwan'];

const userSchema = new mongoose.Schema(
  {
    supabaseUid: String,
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ['super-admin', 'admin', 'hr', 'employee', 'applicant'],
      default: 'applicant',
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: false,
    },
    isFormerEmployee: {
      type: Boolean,
      default: false,
    },
    // Soft archive keeps the employee and PE history while removing the account
    // from active workflows. Archive operations are silent (no employee email).
    isArchived: { type: Boolean, default: false, index: true },
    archivedAt: Date,
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    archivedPreviousIsActive: Boolean,
    terminatedAt: Date,

    // Employment Info (canonical)
    employmentInfo: {
      hireDate: { type: Date },
      department: { type: String },
      classification: {
        type: String,
        enum: ['Regular', 'Probationary', 'Contractual', 'Fixed Term', 'Intern'],
      },
      position: { type: String },
    },

    // Onboarding lifecycle (Sprint 0 addition)
    status: {
      type: String,
      enum: EMPLOYMENT_STATUS_VALUES,
      default: 'probationary',
      index: true,
    },

    onboardingPhase: {
      type: String,
      enum: ['pre-onboarding', 'onboarding', 'post-onboarding', 'complete'],
      default: 'pre-onboarding',
    },

    pip: {
      active: { type: Boolean, default: false },
      triggeredAt: Date,
      peId: { type: mongoose.Schema.Types.ObjectId, ref: 'PerformanceEvaluation' },
      outcome: { type: String, enum: ['pass', 'fail', null], default: null },
      resolvedAt: Date,
    },

    nopa: {
      issuedAt: Date,
      peId: { type: mongoose.Schema.Types.ObjectId, ref: 'PerformanceEvaluation' },
      regularizationDate: Date,
    },

    idp: {
      createdAt: Date,
      createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      goals: [
        {
          goal: String,
          targetDate: Date,
          status: { type: String, enum: ['pending', 'in-progress', 'completed'], default: 'pending' },
        },
      ],
    },

    countryOfEmployment: {
      type: String,
      enum: EMPLOYMENT_COUNTRY_VALUES,
    },
    // Legacy employment fields retained temporarily for compatibility.
    positionTitle: String,
    classification: String,
    dateOfEmployment: Date,
    // positionTitle moved to employmentInfo.position
    department: String,
    directSupervisor: String,
    reportsTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    companyName: String,
    source: {
      type: String,
      enum: ['Direct', 'PESO', 'Referral', 'LinkedIn', 'JobStreet', 'Other', ''],
      default: 'Direct',
    },

    // Personal Info
    personalInfo: {
      firstName: String,
      middleName: String,
      lastName: String,
      suffix: String,
      dateOfBirth: String,
      sex: String,
      civilStatus: String,
      religion: String,
      nationality: String,
    },

    // Contact Info
    contactInfo: {
      personalEmail: String,
      companyEmail: String,
      mainContactNo: String,
      emergencyContactNo: String,
      address: {
        addressLine: String,
        city: String,
        province: String,
        zipCode: String,
        country: String,
      },
    },

    // Educational Background
    education: {
      schoolName: String,
      attainment: {
        type: String,
        enum: ['High School', 'Vocational', 'Associate', "Bachelor's", "Master's", 'Doctoral'],
      },
      course: String,
      yearGraduated: String,
    },

    // Emergency Contact
    emergencyContact: {
      name: String,
      relationship: String,
      contact: String,
      address: {
        addressLine: String,
        city: String,
        province: String,
        zipCode: String,
        country: String,
      },
    },

    // HMO
    hmoInfo: {
      provider: String,
      cardNumber: String,
      dependents: [String],
      bloodType: {
        type: String,
        enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', "I don't know"],
      },
      bloodDonationConsent: Boolean,
    },

    // Government IDs
    governmentIds: {
      ssn: String,
      tin: String,
      sss: String,
      pagIbig: String,
      philhealth: String,
    },

    // Payroll
    payrollInfo: {
      bankName: String,
      accountNumber: String,
      basicSalary: String,
      accountName: String,
      accountType: String,
      bankBranch: String,
    },

    // Password Reset (for migration invites and future password reset)
    resetPasswordToken: String,
    resetPasswordExpires: Date,

    // Licenses
    licenses: [
      {
        name: String,
        dateObtained: String,
      },
    ],

    // Profile Picture
    profilePicUrl: {
      type: String,
      default: '',
    },

    // Documents
    documents: [
      {
        label:      { type: String },
        docType:    { type: String },
        url:        { type: String },
        filePath:   { type: String },
        fileName:   { type: String },
        fileSize:   { type: Number },
        mimeType:   { type: String },
        uploadedAt: { type: Date, default: Date.now },
        // legacy fields kept for backward compat
        originalName: { type: String },
        type:         { type: String },
      },
    ],

    // Saved Jobs
    savedJobs: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Job' }],

    // Hire flow fields
    resumeUrl:        { type: String, default: null },
    applicantId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Applicant', default: null },
    onboardingStatus: { type: String, enum: ['pending', 'in-progress', 'completed'], default: 'pending' },
    atmApplicationSubmittedAt: { type: Date, default: null },
    hmoEnrolledAt: { type: Date, default: null },
    onboardingChecklist: [
      {
        key: { type: String, required: true },
        title: { type: String, required: true },
        ownerRole: { type: String, enum: ['admin', 'hr', 'it', 'employee'], required: true },
        phase: { type: String, enum: ['pre-onboarding', 'onboarding', 'post-onboarding'], default: 'onboarding' },
        stepOrder: { type: Number, default: 0 },
        status: { type: String, enum: ['pending', 'completed'], default: 'pending' },
        dueInDays: { type: Number, default: 0 },
        completedAt: { type: Date, default: null },
        completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        completionNote: { type: String, default: '' },
      },
    ],

    // Employee self-service preferences
    notificationPreferences: {
      announcements: { type: Boolean, default: true },
      trainingReminders: { type: Boolean, default: true },
      hrUpdates: { type: Boolean, default: true },
    },

    // Evaluator Assignment Configuration
    isEvaluator: {
      type: Boolean,
      default: false,
      index: true,
    },

    // Explicit leadership-role override. null = auto-detect from the evaluator
    // pool (isEvaluator); set true/false to force the Leadership KPI either way.
    // Required for evaluators who are NOT leaders (e.g. rank-and-file employees
    // assigned to evaluate a peer): set to false so their own PE stays standard.
    isLeadershipRole: {
      type: Boolean,
      default: null,
    },

    evaluatorAssignment: {
      slot1: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      slot2: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      slot3: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
    },

    // Bulk-import tracking (migrate-legacy-employees.js). Must be declared here
    // or Mongoose strict mode silently drops them on create/updateOne.
    migrationRunId: String,
    migrationCreatedAt: Date,
    migrationPatchedAt: Date,
  },
  { timestamps: true }
);

userSchema.pre('save', async function preSave(next) {
  try {
    this.employmentInfo = this.employmentInfo || {};

    // Keep canonical employmentInfo populated from legacy fields during transition.
    if (!this.employmentInfo.department && this.department) {
      this.employmentInfo.department = this.department;
    }
    if (!this.employmentInfo.position && this.positionTitle) {
      this.employmentInfo.position = this.positionTitle;
    }
    if (!this.employmentInfo.classification && this.classification) {
      this.employmentInfo.classification = this.classification;
    }
    if (!this.employmentInfo.hireDate && this.dateOfEmployment) {
      this.employmentInfo.hireDate = this.dateOfEmployment;
    }

    if (this.isModified('password')) {
      this.password = await bcryptjs.hash(this.password, 10);
    }

    const encryptedPaths = [
      'personalInfo.dateOfBirth',
      'contactInfo.mainContactNo',
      'contactInfo.emergencyContactNo',
      'emergencyContact.contact',
      'governmentIds.ssn',
      'governmentIds.tin',
      'governmentIds.sss',
      'governmentIds.pagIbig',
      'governmentIds.philhealth',
      'payrollInfo.accountNumber',
      'payrollInfo.basicSalary',
    ];

    for (const path of encryptedPaths) {
      if (!this.isModified(path)) {
        continue;
      }

      const value = this.get(path);
      if (shouldEncrypt(value)) {
        this.set(path, encrypt(value));
      }
    }

    next();
  } catch (error) {
    next(error);
  }
});

userSchema.methods.comparePassword = async function comparePassword(plainPassword) {
  return bcryptjs.compare(plainPassword, this.password);
};

userSchema.index({ role: 1, onboardingStatus: 1 });
userSchema.index({ role: 1, department: 1 });
userSchema.index({ role: 1, 'employmentInfo.department': 1 });
userSchema.index({ role: 1, createdAt: -1 });

export default mongoose.model('User', userSchema);
       
