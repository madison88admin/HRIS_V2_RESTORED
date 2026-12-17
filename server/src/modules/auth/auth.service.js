import { signToken, decodeToken } from '../../utils/jwt.js';
import User from './user.model.js';
import Applicant from '../applications/applicant.model.js';
import TokenBlacklist from './tokenBlacklist.model.js';
import { getSupabaseClient } from '../../config/supabase.js';
import { logger } from '../../utils/logger.js';

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

const normalizeEmail = (email) => email?.trim().toLowerCase();

const getLoginEmailCandidates = (email) => {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return [];

  const candidates = [normalizedEmail];
  const [localPart, domain] = normalizedEmail.split('@');
  const companyDomain = String(process.env.COMPANY_EMAIL_DOMAIN || 'madison88.com')
    .trim()
    .toLowerCase();

  if (domain === 'outlook.com' && localPart?.endsWith('.madison88')) {
    candidates.push(`${localPart}@${companyDomain}`);
    candidates.push(`${localPart.replace(/\.madison88$/, '')}@${companyDomain}`);
  }

  return [...new Set(candidates)];
};

const findLoginUserByEmail = async (email) => {
  const [primaryEmail, ...aliasEmails] = getLoginEmailCandidates(email);
  if (!primaryEmail) return null;

  const directUser = await User.findOne({ email: primaryEmail });
  if (directUser) return directUser;

  const contactUser = await User.findOne({
    $or: [
      { 'contactInfo.personalEmail': primaryEmail },
      { 'contactInfo.companyEmail': primaryEmail },
    ],
  });
  if (contactUser) return contactUser;

  if (aliasEmails.length === 0) return null;

  return User.findOne({
    $or: [
      { email: { $in: aliasEmails } },
      { 'contactInfo.companyEmail': { $in: aliasEmails } },
      { 'contactInfo.personalEmail': { $in: aliasEmails } },
    ],
  });
};

const sanitizeUser = (userDoc) => {
  const user = userDoc.toObject();

  delete user.password;

  if (user.personalInfo) {
    delete user.personalInfo.dateOfBirth;
  }
  if (user.contactInfo) {
    delete user.contactInfo.mainContactNo;
    delete user.contactInfo.emergencyContactNo;
  }
  if (user.emergencyContact) {
    delete user.emergencyContact.contact;
  }
  if (user.governmentIds) {
    delete user.governmentIds.ssn;
    delete user.governmentIds.tin;
    delete user.governmentIds.sss;
    delete user.governmentIds.pagIbig;
    delete user.governmentIds.philhealth;
  }
  if (user.payrollInfo) {
    delete user.payrollInfo.accountNumber;
  }

  return user;
};

/**
 * Register a new user with full employee profile
 */
export const signup = async ({ email, password, role = 'employee', ...allFormData }) => {
  try {
    const normalizedEmail = normalizeEmail(email);
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      throw createError(400, 'Invalid email format');
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      throw createError(409, 'Email already registered');
    }

    // Create user in Supabase Auth
    const supabase = getSupabaseClient();
    const { data: supabaseData, error: supabaseError } = await supabase.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: {
        role,
      },
    });

    if (supabaseError) {
      throw createError(500, `Supabase signup failed: ${supabaseError.message}`);
    }

    // Check if this email was already hired (has applicant record with isEmployee: true)
    // Use case-insensitive regex match
    const applicant = await Applicant.findOne({
      email: { $regex: new RegExp(`^${normalizedEmail}$`, 'i') },
      isEmployee: true,
    });

    // Create user profile in MongoDB with full payload
    const newUser = new User({
      email: normalizedEmail,
      password, // Hashed in pre-save hook
      role: 'employee',
      supabaseUid: supabaseData?.user?.id,
      ...allFormData,
    });

    // If applicant was already hired, auto-activate the account
    if (applicant) {
      newUser.isVerified = true;
      newUser.isActive = true;
      logger.info(`User auto-activated based on applicant hire status: ${normalizedEmail}`);
    } else {
      // Otherwise, account is pending admin approval
      newUser.isVerified = false;
      newUser.isActive = false;
      logger.info(`New user registered with pending status: ${normalizedEmail}`);
    }

    await newUser.save();
    
    // If applicant was hired, update the user record directly to ensure activation
    if (applicant) {
      await User.findByIdAndUpdate(newUser._id, {
        isVerified: true,
        isActive: true,
        role: 'employee',
      });
    }
    logger.info(`New user registered: ${normalizedEmail}`);

    // Generate JWT token
    const token = signToken({
      id: newUser._id,
      email: newUser.email,
      role: newUser.role,
    });

    return {
      user: sanitizeUser(newUser),
      token,
    };
  } catch (error) {
    logger.error(`Signup error: ${error.message}`);
    throw error;
  }
};

/**
 * Login an employee
 */
export const login = async (email, password) => {
  try {
    const normalizedEmail = normalizeEmail(email);

    // Find user by email
    const user = await findLoginUserByEmail(email);
    if (!user) {
      throw createError(401, 'Invalid email or password');
    }

    // Verify password
    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      throw createError(401, 'Invalid email or password');
    }

    // Check 1: Deactivated employee accounts must not be able to start a new
    // session. Promoted former employees keep their admin/HR access, but a
    // stale isFormerEmployee flag must never let an employee-role account
    // bypass the deactivation guard.
    const canUseFormerEmployeeAdminAccess =
      user.isFormerEmployee === true && ['admin', 'hr'].includes(user.role);
    if (
      user.isActive === false &&
      user.role !== 'super-admin' &&
      !canUseFormerEmployeeAdminAccess
    ) {
      throw createError(
        403,
        'Your account has been deactivated. Contact your administrator.'
      );
    }

    // Check 2: isVerified applies to employees only
    if (user.role === 'employee' && user.isVerified === false) {
      throw createError(
        403,
        'Your account is pending approval. An administrator will review and activate your account shortly.'
      );
    }

    logger.info(`User logged in: ${normalizedEmail}`);

    // Generate JWT token
    const token = signToken({
      id: user._id,
      email: user.email,
      role: user.role,
      isFormerEmployee: user.isFormerEmployee || false,
    });

    return {
      token,
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
        isFormerEmployee: user.isFormerEmployee || false,
        isVerified: user.isVerified,
        isActive: user.isActive,
        status: user.status,
        countryOfEmployment: user.countryOfEmployment || null,
        personalInfo: {
          firstName: user.personalInfo?.firstName || '',
          lastName: user.personalInfo?.lastName || '',
        },
      },
    };
  } catch (error) {
    logger.error(`Login error: ${error.message}`);
    throw error;
  }
};

/**
 * Get current user profile (called with JWT)
 */
export const getProfile = async (userId) => {
  try {
    const user = await User.findById(userId).select('-password');
    if (!user) {
      throw createError(404, 'User not found');
    }
    return user;
  } catch (error) {
    logger.error(`Get profile error: ${error.message}`);
    throw error;
  }
};

/**
 * Logout (frontend will delete JWT from localStorage)
 */
export const logout = async (userId, authorizationHeader) => {
  try {
    const token = String(authorizationHeader || '').startsWith('Bearer ')
      ? String(authorizationHeader).slice(7).trim()
      : '';

    if (token) {
      const decoded = decodeToken(token);
      const jti = decoded?.jti;
      const exp = decoded?.exp;

      // Backward compatibility: old tokens may not have jti.
      if (jti && exp) {
        const expiresAt = new Date(exp * 1000);

        try {
          await TokenBlacklist.updateOne(
            { jti },
            {
              $setOnInsert: {
                jti,
                userId,
                expiresAt,
              },
            },
            { upsert: true }
          );
        } catch (blacklistError) {
          // Never block logout response if blacklist write fails.
          logger.error(`Token blacklist write failed: ${blacklistError.message}`);
        }
      }
    }

    logger.info(`User logged out: ${userId}`);
    return { message: 'Logged out successfully' };
  } catch (error) {
    // Fail-safe: logout response should still succeed.
    logger.error(`Logout processing error: ${error.message}`);
    return { message: 'Logged out successfully' };
  }
};

/**
 * Register a new applicant (public-facing)
 */
export const registerApplicant = async ({ firstName, lastName, email, password }) => {
  try {
    const normalizedEmail = normalizeEmail(email);
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) throw createError(409, 'EMAIL_EXISTS');

    // Do NOT call bcrypt.hash here — password is hashed in the User pre-save hook
    const user = await User.create({
      personalInfo: { firstName, lastName },
      email: normalizedEmail,
      password,
      role: 'applicant',
      isVerified: true,
      isActive: true,
    });

    const token = signToken({
      id: user._id,
      role: user.role,
      email: user.email,
    });

    return { user: sanitizeUser(user), token };
  } catch (error) {
    logger.error(`Register applicant error: ${error.message}`);
    throw error;
  }
};

export const saveJob = async (userId, jobId) => {
  try {
    const user = await User.findByIdAndUpdate(
      userId,
      { $addToSet: { savedJobs: jobId } },
      { new: true }
    ).select('savedJobs');
    if (!user) throw createError(404, 'USER_NOT_FOUND');
    return user.savedJobs;
  } catch (error) {
    logger.error(`Save job error: ${error.message}`);
    throw error;
  }
};

export const unsaveJob = async (userId, jobId) => {
  try {
    const user = await User.findByIdAndUpdate(
      userId,
      { $pull: { savedJobs: jobId } },
      { new: true }
    ).select('savedJobs');
    if (!user) throw createError(404, 'USER_NOT_FOUND');
    return user.savedJobs;
  } catch (error) {
    logger.error(`Unsave job error: ${error.message}`);
    throw error;
  }
};

export const getSavedJobs = async (userId) => {
  try {
    const user = await User.findById(userId)
      .populate({
        path: 'savedJobs',
        match: { isActive: true },
      })
      .select('savedJobs');
    if (!user) throw createError(404, 'USER_NOT_FOUND');
    return user.savedJobs.filter((job) => job !== null);
  } catch (error) {
    logger.error(`Get saved jobs error: ${error.message}`);
    throw error;
  }
};
