import Applicant from './applicant.model.js';
import Job from '../jobs/job.model.js';
import User from '../auth/user.model.js';
import InterviewSchedule from '../interviews/interviewSchedule.model.js';
import PreEmployment from '../preEmployment/preEmployment.model.js';
import {
  buildDefaultOnboardingChecklist,
  getOnboardingStatusFromChecklist,
} from '../onboarding/onboardingTemplate.js';
import { logger } from '../../utils/logger.js';
import { sendRejectionEmail, sendWelcomeEmail } from '../../utils/email.js';
import { decryptSilently } from '../../utils/encrypt.js';

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

// Helper: convert email-like fullName to a proper name
const normalizeFullName = (fullName, email) => {
  // If fullName is empty, null, or is an email address, extract from email
  if (!fullName || typeof fullName !== 'string' || fullName.includes('@')) {
    const emailParts = email.split('@')[0];
    return emailParts
      .split(/[._-]/)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }
  return fullName;
};

const getApplicantNameParts = (applicantData = {}) => {
  let firstName =
    applicantData.firstName ??
    applicantData.givenName ??
    applicantData.personalInfo?.firstName ??
    applicantData.personalInfo?.givenName ??
    '';

  let lastName =
    applicantData.lastName ??
    applicantData.surname ??
    applicantData.personalInfo?.lastName ??
    applicantData.personalInfo?.surname ??
    '';

  const rawFullName = String(applicantData.fullName || '').trim();

  if ((!firstName || !lastName) && rawFullName) {
    const parts = rawFullName.split(/\s+/).filter(Boolean);
    if (!firstName && parts.length > 0) {
      firstName = parts[0];
    }
    if (!lastName && parts.length > 1) {
      lastName = parts.slice(1).join(' ');
    }
  }

  const fallbackFullName = [firstName, lastName].filter(Boolean).join(' ').trim();

  return {
    firstName: String(firstName || '').trim(),
    lastName: String(lastName || '').trim(),
    fullName: normalizeFullName(applicantData.fullName || fallbackFullName, applicantData.email || ''),
  };
};

// Helper: decrypt phone if it's in encrypted format (contains ':')
const decryptPhoneIfNeeded = (phone, applicantId) => {
  if (!phone || typeof phone !== 'string') return phone;
  if (!phone.includes(':')) return phone;

  try {
    const decryptedPhone = decryptSilently(phone);
    if (!decryptedPhone) {
      logger.error(`Failed to decrypt application field: document=${applicantId || 'unknown'}, field=phone`);
      return null;
    }

    return decryptedPhone;
  } catch (err) {
    logger.error(`Failed to decrypt application field: document=${applicantId || 'unknown'}, field=phone, error=${err.message}`);
    return null;
  }
};

const COMPANY_EMAIL_DOMAIN =
  String(process.env.COMPANY_EMAIL_DOMAIN ?? 'madison88.io').trim() ||
  'madison88.io';

const normalizeEmailPart = (value) => {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return '';

  return raw
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9.]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '');
};

const getNamePartsForCompanyEmail = (applicant, user) => {
  const profile = user?.personalInfo ?? {};

  const firstName =
    profile.firstName ??
    profile.givenName ??
    applicant?.firstName ??
    applicant?.givenName ??
    applicant?.fullName?.split(' ')[0] ??
    '';

  const lastName =
    profile.lastName ??
    profile.surname ??
    applicant?.lastName ??
    applicant?.surname ??
    applicant?.fullName?.split(' ').slice(1).join(' ') ??
    '';

  return {
    first: normalizeEmailPart(firstName),
    last: normalizeEmailPart(lastName),
  };
};

const generateUniqueCompanyEmail = async (applicant, user) => {
  const { first, last } = getNamePartsForCompanyEmail(applicant, user);

  const baseLocal = [first, last].filter(Boolean).join('.') || 'employee';
  let suffix = 1;

  while (true) {
    const localPart = suffix === 1 ? baseLocal : `${baseLocal}${suffix}`;
    const candidate = `${localPart}@${COMPANY_EMAIL_DOMAIN}`;
    const escapedCandidate = escapeRegex(candidate);

    const existing = await User.findOne({
      'contactInfo.companyEmail': { $regex: new RegExp(`^${escapedCandidate}$`, 'i') }
    })
      .select('_id')
      .lean();

    if (!existing || String(existing._id) === String(user?._id)) {
      return candidate;
    }

    suffix += 1;
  }
};

// Check for duplicate application by jobId and userId
export const getApplicationDuplicate = async ({ jobId, userId }) => {
  try {
    const existing = await Applicant.findOne({
      jobId,
      userId,
    });
    return existing;
  } catch (error) {
    logger.error(`Check duplicate application error: ${error.message}`);
    throw error;
  }
};

// Submit application for a job (public or authenticated)
export const submitApplication = async (jobId, applicantData, resumeUrl = null) => {
  try {
    // Validate job exists and is active
    const job = await Job.findById(jobId);
    if (!job) {
      throw createError(404, 'Job not found');
    }
    if (job.status !== 'active') {
      throw createError(400, 'This job is no longer accepting applications');
    }

    // Check for duplicate application (same email + job)
    const existingApp = await Applicant.findOne({
      email: applicantData.email,
      jobId,
    });
    if (existingApp) {
      throw createError(409, 'You have already applied for this job');
    }

    const applicantName = getApplicantNameParts(applicantData);

    // Create applicant with all fields
    const applicant = new Applicant({
      jobId,
      fullName: applicantName.fullName,
      email: applicantData.email,
      phone: applicantData.phone || '',
      coverLetter: applicantData.coverLetter || '',
      resumeUrl: resumeUrl || applicantData.resumeUrl || '',
      userId: applicantData.userId,   // required for authenticated submissions
      stage: 'applied',
    });

    // Initialize stage history
    applicant.stageHistory.push({
      stage: 'applied',
      changedAt: new Date(),
      changedBy: 'system',
      notes: 'Initial application submission',
    });

    await applicant.save();
    logger.info(`New application: ${applicantData.email} for job ${jobId}`);

    return applicant;
  } catch (error) {
    logger.error(`Submit application error: ${error.message}`);
    throw error;
  }
};

// Get all applications (admin view) with pagination and filtering
export const getApplications = async (filters = {}, pagination = {}) => {
  try {
    const { jobId, stage, search, email, page = 1, limit = 20 } = {
      ...filters,
      ...pagination,
    };

    const query = {};
    if (jobId) query.jobId = jobId;
    if (stage) query.stage = stage;
    if (search) {
      const escapedSearch = escapeRegex(search);
      query.$or = [
        { fullName: { $regex: escapedSearch, $options: 'i' } },
        { email: { $regex: escapedSearch, $options: 'i' } },
      ];
    }
    if (email) {
      query.email = email.toLowerCase();
    }

    const total = await Applicant.countDocuments(query);
    let data = await Applicant.aggregate([
      { $match: query },
      { $sort: { createdAt: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      {
        $lookup: {
          from: 'jobs',
          localField: 'jobId',
          foreignField: '_id',
          as: 'jobId',
          pipeline: [{ $project: { title: 1, department: 1 } }],
        },
      },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'userProfile',
          pipeline: [{ $project: { 'personalInfo.firstName': 1, 'personalInfo.lastName': 1, 'personalInfo.givenName': 1, 'personalInfo.surname': 1 } }],
        },
      },
      {
        $addFields: {
          jobId: { $arrayElemAt: ['$jobId', 0] },
          userProfile: { $arrayElemAt: ['$userProfile', 0] },
        },
      },
      {
        $addFields: {
          // Use user profile name if available, supporting both firstName/lastName and givenName/surname.
          displayName: {
            $let: {
              vars: {
                profileFirstName: {
                  $ifNull: [
                    '$userProfile.personalInfo.firstName',
                    '$userProfile.personalInfo.givenName',
                  ],
                },
                profileLastName: {
                  $ifNull: [
                    '$userProfile.personalInfo.lastName',
                    '$userProfile.personalInfo.surname',
                  ],
                },
              },
              in: {
                $cond: [
                  { $ne: ['$$profileFirstName', null] },
                  {
                    $trim: {
                      input: {
                        $concat: [
                          '$$profileFirstName',
                          ' ',
                          { $ifNull: ['$$profileLastName', ''] },
                        ],
                      },
                    },
                  },
                  '$fullName',
                ],
              },
            },
          },
        },
      },
      {
        $project: {
          jobId: 1,
          fullName: '$displayName',
          email: 1,
          phone: 1,
          coverLetter: 1,
          resumeUrl: 1,
          userId: 1,
          stage: 1,
          status: 1,
          notes: 1,
          stageHistory: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    ]);

    // Decrypt phone numbers and normalize fullNames since aggregation bypasses schema hooks
    data = data.map((applicant) => ({
      ...applicant,
      fullName: normalizeFullName(applicant.fullName, applicant.email),
      phone: decryptPhoneIfNeeded(applicant.phone, applicant._id),
    }));

    return {
      data,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  } catch (error) {
    logger.error(`Get applications error: ${error.message}`);
    throw error;
  }
};

export const findCandidateByEmail = async (email) => {
  try {
    if (!email) {
      return null;
    }

    const applicant = await Applicant.findOne({ email: email.toLowerCase() })
      .select('fullName email createdAt')
      .sort({ createdAt: -1 });

    return applicant;
  } catch (error) {
    logger.error(`Find candidate by email error: ${error.message}`);
    throw error;
  }
};

// Get single applicant by ID
export const getApplicationById = async (applicantId) => {
  try {
    const applicant = await Applicant.findById(applicantId).populate(
      'jobId',
      'title department'
    );

    if (!applicant) {
      throw createError(404, 'Application not found');
    }

    return applicant;
  } catch (error) {
    logger.error(`Get application error: ${error.message}`);
    throw error;
  }
};

// Update applicant stage and record history
export const updateStage = async (
  applicantId,
  newStage,
  adminId,
  adminName,
  notes = ''
) => {
  try {
    const validStages = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];
    if (!validStages.includes(newStage)) {
      throw createError(400, `Invalid stage. Must be one of: ${validStages.join(', ')}`);
    }

    const applicant = await Applicant.findById(applicantId);
    if (!applicant) {
      throw createError(404, 'Application not found');
    }

    if (newStage === applicant.stage) {
      return applicant;
    }

    const VALID_TRANSITIONS = {
      applied: ['screening', 'rejected'],
      screening: ['interview', 'rejected'],
      interview: ['offer', 'rejected'],
      offer: ['hired', 'rejected'],
      hired: [],
      rejected: [],
    };
    const allowedNext = VALID_TRANSITIONS[applicant.stage] ?? [];
    if (!allowedNext.includes(newStage)) {
      throw createError(
        400,
        `Invalid transition: cannot move from "${applicant.stage}" to "${newStage}". Allowed: ${allowedNext.join(', ') || 'none (terminal stage)'}`
      );
    }

    // Add to stage history
    applicant.stageHistory.push({
      stage: newStage,
      changedAt: new Date(),
      changedBy: adminName || adminId,
      notes: notes || '',
    });

    // Update stage
    applicant.stage = newStage;

    // -- INTERVIEW SCHEDULE LIFECYCLE STANDARD ---------------------------------
    // interviewSchedule records are tied to the applicant's current stage.
    //
    // Stage -> interview:
    //   Check for any ACTIVE record (status: pending/scheduled/rescheduled).
    //   If none exists -> create a new record with status: pending.
    //   If one already exists -> do nothing (preserve existing schedule).
    //   This prevents duplicate records when an applicant is re-staged to interview.
    //
    // Stage -> applied or screening:
    //   Cancel all active interview records for this applicant.
    //   This cleans up stale records from the Interviews tab.
    //
    // Stage -> rejected:
    //   Cancel all active interview records for this applicant.
    //
    // Stage -> offer or hired:
    //   Do NOT touch interview records. They are kept as audit history.
    //
    // Active = status is one of: pending, scheduled, rescheduled
    // Inactive = status is one of: cancelled, completed
    // -------------------------------------------------------------------------

    if (newStage === 'interview') {
      const existingActive = await InterviewSchedule.findOne({
        applicantId: applicant._id,
        status: { $in: ['pending', 'scheduled', 'rescheduled'] },
      }).lean();

      if (!existingActive) {
        await InterviewSchedule.create({
          applicantId: applicant._id,
          jobId: applicant.jobId,
          adminId,
          status: 'pending',
          scheduledAt: null,
          timezone: null,
          meetingLink: null,
          notes: '',
        });
      }
    }

    if (newStage === 'applied' || newStage === 'screening') {
      await InterviewSchedule.updateMany(
        {
          applicantId: applicant._id,
          status: { $in: ['pending', 'scheduled', 'rescheduled'] },
        },
        { $set: { status: 'cancelled' } }
      );
    }

    if (newStage === 'rejected') {
      await InterviewSchedule.updateMany(
        {
          applicantId: applicant._id,
          status: { $in: ['pending', 'scheduled', 'rescheduled'] },
        },
        { $set: { status: 'cancelled' } }
      );
    }

    // If hired, mark as employee and remove TTL
    if (newStage === 'hired') {
      // SINGLE HIRE PATH — only triggered here when stage === 'hired'
      // Do not add employee activation logic anywhere else.
      // Pre-employment gate — mirrors hireApplicant() validation
        applicant.hiredAt = new Date();
      const linkedUser = applicant.userId
        ? await User.findById(applicant.userId)
        : await User.findOne({ email: applicant.email });
      if (!linkedUser)
        throw createError(
          404,
          'No user account found for this applicant. Applicant must have registered before hiring.'
        );

      const preEmp = await PreEmployment.findOne({ userId: linkedUser._id }).lean();
      if (!preEmp)
        throw createError(
          400,
          'Pre-employment checklist not found. Applicant must complete pre-employment requirements before hiring.'
        );

      if (preEmp.overallStatus !== 'approved') {
        const pending = (preEmp.items || [])
          .filter((item) => item.required && item.status !== 'approved')
          .map((item) => item.label);
        const detail = pending.length ? `: ${pending.join(', ')}` : '';
        throw createError(400, `Pre-employment requirements not fully approved${detail}`);
      }

      applicant.isEmployee = true;
      applicant.deletedAt = undefined; // Removes TTL

      // Try userId first (most reliable)
      let userToActivate = applicant.userId
        ? await User.findById(applicant.userId)
        : null

      // Fallback to email lookup (case-insensitive)
      if (!userToActivate) {
        const escapedApplicantEmail = escapeRegex(applicant.email);
        userToActivate = await User.findOne({
          email: {
            $regex: new RegExp(`^${escapedApplicantEmail}$`, 'i')
          }
        })
      }

      // If still no user — create one for guest applicants
      if (!userToActivate) {
        const tempPassword =
          Math.random().toString(36).slice(-8) +
          Math.random().toString(36).slice(-4).toUpperCase() +
          '!8'

        userToActivate = await User.create({
          email: applicant.email,
          password: tempPassword,
          role: 'employee',
          isVerified: true,
          isActive: true,
          status: 'active',
          personalInfo: {
            firstName: getApplicantNameParts(applicant).firstName,
            lastName: getApplicantNameParts(applicant).lastName,
            fullName: normalizeFullName(applicant.fullName, applicant.email),
          },
        })

        logger.info(
          `New User created for guest applicant: ${applicant.email}`
        )
      } else {
        // Activate existing user
        await User.findByIdAndUpdate(userToActivate._id, {
          isVerified: true,
          isActive: true,
          role: 'employee',
          status: 'active',
        })
      }

      // Link applicant.userId to the activated user
      if (!applicant.userId) {
        await Applicant.findByIdAndUpdate(
          applicant._id,
          { userId: userToActivate._id }
        )
      }

      // ════════════════════════════════════════
      // STEP 1 — Copy application data to User profile
      // ════════════════════════════════════════
      let generatedCompanyEmail = null;

      try {
        const userIdForHire = applicant.userId || userToActivate?._id;
        const hiredUser = userIdForHire
          ? await User.findById(userIdForHire)
          : null;
        if (hiredUser) {
          const updates = {};

          generatedCompanyEmail = await generateUniqueCompanyEmail(applicant, hiredUser);
          updates['contactInfo.companyEmail'] = generatedCompanyEmail;

          // Copy phone if exists on application
          if (applicant.phone) {
            updates['contactInfo.mainContactNo'] = applicant.phone;
          }

          // Copy resume to documents array
          if (applicant.resumeUrl) {
            if (!updates.$push) updates.$push = {};
            updates.$push.documents = {
              url: applicant.resumeUrl,
              originalName: 'Application Resume',
              type: 'resume',
              uploadedAt: new Date(),
            };
          }

          // Set employment info from job
          const job = applicant.jobId
            ? await Job.findById(applicant.jobId).select('title department')
            : null;
          if (job) {
            // Set both root-level and nested paths for compatibility
            const employmentInfo = {
              ...(hiredUser.employmentInfo?.toObject?.() || hiredUser.employmentInfo || {}),
              department: job.department,
              position: job.title,
              hireDate: hiredUser.employmentInfo?.hireDate || hiredUser.dateOfEmployment || new Date(),
              classification: hiredUser.employmentInfo?.classification || hiredUser.classification || 'Probationary',
            };

            updates.department = job.department;
            updates.positionTitle = job.title;
            updates.employmentInfo = employmentInfo;
          } else {
            logger.warn(
              `[HIRE] Job lookup failed for applicant ${applicant._id} ` +
              `(jobId: ${applicant.jobId ?? 'none'}). ` +
              'department and positionTitle will NOT be stamped on user profile.'
            );
          }

          const hasApprovedPreEmployment = preEmp?.overallStatus === 'approved';

          // Auto-create onboarding checklist at hire time if missing.
          // This avoids manual checklist creation and standardizes onboarding kickoff.
          if (!Array.isArray(hiredUser.onboardingChecklist) || hiredUser.onboardingChecklist.length === 0) {
            const autoCompleteKeys = [];
            if (generatedCompanyEmail) autoCompleteKeys.push('company-email-auto-assign');
            if (hasApprovedPreEmployment) autoCompleteKeys.push('document-requirements');

            const seededChecklist = buildDefaultOnboardingChecklist({
              autoCompleteKeys,
              completedBy: adminId || null,
            });
            updates.onboardingChecklist = seededChecklist;
            updates.onboardingStatus = getOnboardingStatusFromChecklist(seededChecklist);
          } else if (hasApprovedPreEmployment) {
            // Keep existing checklist aligned: approved pre-employment means document requirements are complete.
            const existingChecklist = Array.isArray(hiredUser.onboardingChecklist) ? hiredUser.onboardingChecklist : [];
            const syncedChecklist = existingChecklist.map((entry) => {
              if (entry.key !== 'document-requirements') return entry;
              if (entry.status === 'completed') return entry;
              return {
                ...entry,
                status: 'completed',
                completedAt: new Date(),
                completedBy: adminId || null,
              };
            });

            const changed = syncedChecklist.some((entry, index) => entry.status !== existingChecklist[index]?.status);
            if (changed) {
              updates.onboardingChecklist = syncedChecklist;
              updates.onboardingStatus = getOnboardingStatusFromChecklist(syncedChecklist);
            }
          }

          // Keep pre-employment state aligned at hire time to avoid stale rejected labels.
          if (preEmp?.overallStatus !== 'approved' && preEmp?._id) {
            await PreEmployment.findByIdAndUpdate(preEmp._id, {
              $set: { overallStatus: 'approved' },
            });
            logger.info(
              `PreEmployment status updated to "approved" for user ${userIdForHire}`
            );
          }

          // Stamp lifecycle values on hire without overwriting existing classification.
          updates.employmentStatus = 'probationary';
          updates.dateOfEmployment = new Date();
          if (!hiredUser.classification) {
            updates.classification = 'Probationary';
          }

          // Apply all updates
          if (Object.keys(updates).length > 0) {
            await User.findByIdAndUpdate(userIdForHire, updates, { new: true });
            logger.info(`Hire data copied to user profile: ${userIdForHire}`);
          }
        }
      } catch (profileErr) {
        logger.error(`Failed to copy hire data to user profile: ${profileErr.message}`);
        // Don't throw — hire continues even if profile update fails
      }

      // ════════════════════════════════════════
      // STEP 2 — Send Brevo welcome email
      // ════════════════════════════════════════
      try {
        const refreshedUser = await User.findById(userToActivate._id);
        const companyEmail =
          generatedCompanyEmail ??
          refreshedUser?.contactInfo?.companyEmail ??
          userToActivate?.contactInfo?.companyEmail ??
          'To be assigned by HR';
        await sendWelcomeEmail(refreshedUser ?? userToActivate, companyEmail);
      } catch (emailErr) {
        // Don't fail the hire if email fails — just log it.
        logger.error(`Welcome email failed: ${emailErr.message}`);
      }

      // ════════════════════════════════════════
      // STEP 3 — Verify applicant TTL is removed
      // ════════════════════════════════════════
      try {
        await Applicant.findByIdAndUpdate(applicant._id, {
          isEmployee: true,
          $unset: { deletedAt: '' },
        });
        logger.info(`Applicant TTL removed: ${applicant._id}`);
      } catch (ttlErr) {
        logger.error(`Failed to remove applicant TTL: ${ttlErr.message}`);
        // Don't throw — hire continues even if TTL update fails
      }

      // ════════════════════════════════════════
      // STEP 4 — Sync job slotsFilled and auto-close when capacity is reached
      // ════════════════════════════════════════
      try {
        if (applicant.jobId) {
          const persistedHiredCount = await Applicant.countDocuments({
            jobId: applicant.jobId,
            $or: [{ stage: 'hired' }, { status: 'hired' }],
          });
          const hiredCount = persistedHiredCount + 1;

          const job = await Job.findById(applicant.jobId).select('slots status').lean();
          if (!job) {
            logger.warn(`Job not found for slot sync: ${applicant.jobId}`);
          } else {
            const totalSlots = Number(job.slots) || 0;
            const shouldClose = hiredCount >= totalSlots && totalSlots > 0;

            logger.info(
              `[STEP4] Job slot sync reached for applicant ${applicant._id}: hiredCount=${hiredCount}, totalSlots=${totalSlots}, shouldClose=${shouldClose}`
            );

            await Job.findByIdAndUpdate(
              applicant.jobId,
              {
                slotsFilled: hiredCount,
                ...(shouldClose ? { status: 'closed', closedAt: new Date() } : {}),
              },
              { new: false }
            );
          }
        }
      } catch (slotErr) {
        logger.error(`Job slot sync failed for applicant ${applicant._id}: ${slotErr.message}`);
        // Non-blocking by design: do not fail or rollback hire.
      }
    }

    await applicant.save();
    logger.info(`Applicant ${applicantId} moved to ${newStage} stage`);

    // Send rejection email and capture failures explicitly.
    if (newStage === 'rejected') {
      try {
        const job = applicant.jobId
          ? await Job.findById(applicant.jobId).select('title').lean()
          : null;
        await sendRejectionEmail(
          applicant,
          job?.title ?? 'the position'
        );
      } catch (err) {
        logger.error(`Rejection email error: ${err.message}`);
      }
    }

    return applicant;
  } catch (error) {
    logger.error(`Update stage error: ${error.message}`);
    throw error;
  }
};

// Add note to application
export const addNote = async (applicantId, text, adminId, adminName) => {
  try {
    const applicant = await Applicant.findById(applicantId);
    if (!applicant) {
      throw createError(404, 'Application not found');
    }

    applicant.notes.push({
      text,
      createdBy: adminName || adminId,
      createdAt: new Date(),
    });

    await applicant.save();
    logger.info(`Note added to applicant ${applicantId}`);

    return applicant;
  } catch (error) {
    logger.error(`Add note error: ${error.message}`);
    throw error;
  }
};

// Delete application (hard delete for GDPR)
export const deleteApplication = async (applicantId) => {
  try {
    const applicant = await Applicant.findByIdAndDelete(applicantId);
    if (!applicant) {
      throw createError(404, 'Application not found');
    }

    logger.info(`Applicant ${applicantId} deleted`);
    return applicant;
  } catch (error) {
    logger.error(`Delete application error: ${error.message}`);
    throw error;
  }
};

// Get applications grouped by stage (for ATS dashboard)
export const getApplicationsByStage = async (jobId = null) => {
  try {
    const query = jobId ? { jobId } : {};

    const pipeline = [
      { $match: query },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'userProfile',
          pipeline: [{ $project: { 'personalInfo.firstName': 1, 'personalInfo.lastName': 1, 'personalInfo.givenName': 1, 'personalInfo.surname': 1 } }],
        },
      },
      {
        $addFields: {
          userProfile: { $arrayElemAt: ['$userProfile', 0] },
          // Use user profile name if available, supporting both firstName/lastName and givenName/surname.
          displayName: {
            $let: {
              vars: {
                profileFirstName: {
                  $ifNull: [
                    '$userProfile.personalInfo.firstName',
                    '$userProfile.personalInfo.givenName',
                  ],
                },
                profileLastName: {
                  $ifNull: [
                    '$userProfile.personalInfo.lastName',
                    '$userProfile.personalInfo.surname',
                  ],
                },
              },
              in: {
                $cond: [
                  { $ne: ['$$profileFirstName', null] },
                  {
                    $trim: {
                      input: {
                        $concat: [
                          '$$profileFirstName',
                          ' ',
                          { $ifNull: ['$$profileLastName', ''] },
                        ],
                      },
                    },
                  },
                  '$fullName',
                ],
              },
            },
          },
        },
      },
      {
        $group: {
          _id: '$stage',
          count: { $sum: 1 },
          applicants: { $push: '$$ROOT' },
        },
      },
      { $sort: { _id: 1 } },
    ];

    let result = await Applicant.aggregate(pipeline);
    
    // Update fullName in applicants to use displayName from pipeline
    result = result.map(group => ({
      ...group,
      applicants: group.applicants.map(app => ({
        ...app,
        fullName: app.displayName || app.fullName,
        phone: decryptPhoneIfNeeded(app.phone, app._id),
      })),
    }));
    
    return result;
  } catch (error) {
    logger.error(`Get applications by stage error: ${error.message}`);
    throw error;
  }
};

/**
 * Get applicant's own applications (applicant-facing)
 */
export const getMyApplications = async (userId) => {
  try {
    // Filter applications by userId directly
    if (!userId) throw createError(400, 'User ID is required');

    let applications = await Applicant.find({ userId })
      .populate({
        path: 'jobId',
        select: 'title department location employmentType description status',
      })
      .sort({ createdAt: -1 })
      .lean();

    // Decrypt phone numbers and normalize fullNames since .lean() bypasses schema hooks
    applications = applications.map(app => ({
      ...app,
      fullName: normalizeFullName(app.fullName, app.email),
      phone: decryptPhoneIfNeeded(app.phone, app._id),
    }));

    // Filter out applications where the job was deleted (populate sets it to null)
    return applications.filter(a => a.jobId !== null);
  } catch (err) {
    logger.error(`Get my applications error: ${err.message}`);
    throw err;
  }
};

// ---------------------------------------------------------------------------
// HIRE FLOW (backward-compatible endpoint wrapper)
// ---------------------------------------------------------------------------

export const hireApplicant = async (applicantId, adminId) => {
  try {
    const applicant = await Applicant.findById(applicantId);
    if (!applicant) throw createError(404, 'Applicant not found');
    await updateStage(
      applicantId,
      'hired',
      adminId,
      adminId,
      'Hired via legacy /hire endpoint'
    );

    const updatedApplicant = await Applicant.findById(applicantId).lean();
    const user = updatedApplicant?.userId
      ? await User.findById(updatedApplicant.userId)
      : await User.findOne({ email: applicant.email });
    const job = applicant.jobId ? await Job.findById(applicant.jobId) : null;
    const companyEmail = user?.contactInfo?.companyEmail ?? null;

    return {
      userId: user?._id ?? null,
      companyEmail,
      department: job?.department ?? '',
      positionTitle: job?.title ?? '',
    };
  } catch (error) {
    logger.error(`hireApplicant error: ${error.message}`);
    throw error;
  }
};
