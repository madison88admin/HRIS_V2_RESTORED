import { signup, login, getProfile, logout, registerApplicant, saveJob, unsaveJob, getSavedJobs } from './auth.service.js';
import { logger } from '../../utils/logger.js';
import { logActivity } from '../../middleware/activityLogger.js';
import { sendEmail } from '../../utils/email.js';

/**
 * POST /api/auth/signup
 * Register a new employee
 */
export const signupController = async (req, res, next) => {
  try {
    const { email, password, role, ...allFormData } = req.body;

    // Validate required fields
    if (!email || !password) {
      return res.status(400).json({
        error: 'Missing required fields: email, password',
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    // Validate password strength (min 8 chars)
    if (password.length < 8) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters',
      });
    }

    const result = await signup({ email, password, role, ...allFormData });

    sendEmail({
      to: result?.user?.email || email,
      subject: 'Account registration successful',
      html: `
        <h2>Welcome to Madison 88 HRIS</h2>
        <p>Your account registration is complete.</p>
        <p>For your security, keep your password private and update it immediately if you suspect any compromise.</p>
      `,
    }).catch((emailErr) => logger.error(`Signup email failed: ${emailErr.message}`));

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/login
 * Login an employee
 */
export const loginController = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        error: 'Missing required fields: email, password',
      });
    }

    const result = await login(email, password);
    // Temporarily set req.user so logActivity can
    // resolve the user name and email correctly
    req.user = { id: result.user?.id, email: result.user?.email, role: result.user?.role };
    logActivity(
      req,
      `User logged in: ${result.user?.email}`,
      'auth',
      result.user?.id
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/auth/me
 * Get current user profile (requires JWT)
 */
export const getProfileController = async (req, res, next) => {
  try {
    const userId = req.user.id; // From JWT middleware
    const profile = await getProfile(userId);
    
    // Return in same format as login endpoint for consistency (id instead of _id)
    res.status(200).json({
      id: profile._id,
      email: profile.email,
      role: profile.role,
      isFormerEmployee: profile.isFormerEmployee || false,
      isVerified: profile.isVerified,
      isActive: profile.isActive,
      status: profile.status,
      personalInfo: {
        firstName: profile.personalInfo?.firstName || profile.personalInfo?.givenName || '',
        lastName: profile.personalInfo?.lastName || '',
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/logout
 * Logout (frontend will delete JWT)
 */
export const logoutController = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    const result = await logout(userId, req.headers.authorization);
    logActivity(
      req,
      `User logged out: ${req.user?.email ?? 'unknown'}`,
      'auth',
      req.user?.id ?? null
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/register
 * Register a new applicant (public)
 */
export const registerApplicantController = async (req, res, next) => {
  const { firstName, lastName, email, password } = req.body;
  if (!firstName) return res.status(400).json({ error: 'First name is required' });
  if (!lastName) return res.status(400).json({ error: 'Last name is required' });
  if (!email) return res.status(400).json({ error: 'Email is required' });
  if (!password || password.length < 8)
    return res.status(400).json({ error: 'Password must be at least 8 characters' });

  try {
    const { user, token } = await registerApplicant({ firstName, lastName, email, password });

    sendEmail({
      to: user?.email || email,
      subject: 'Applicant account created',
      html: `
        <h2>Application Portal Access Ready</h2>
        <p>Hi ${firstName}, your applicant account has been created successfully.</p>
        <p>Please keep your password secure and do not share it.</p>
      `,
    }).catch((emailErr) => logger.error(`Applicant registration email failed: ${emailErr.message}`));

    return res.status(201).json({ success: true, data: { user, token } });
  } catch (error) {
    if (error.message === 'EMAIL_EXISTS' || error.status === 409)
      return res.status(409).json({ error: 'An account with this email already exists' });
    next(error);
  }
};

/**
 * POST /api/auth/save-job/:jobId
 */
export const saveJobController = async (req, res, next) => {
  const userId = req.user.id;
  const { jobId } = req.params;
  try {
    const savedJobs = await saveJob(userId, jobId);
    return res.status(200).json({ success: true, data: savedJobs });
  } catch (error) {
    if (error.status === 404) return res.status(404).json({ error: 'User not found' });
    next(error);
  }
};

/**
 * DELETE /api/auth/save-job/:jobId
 */
export const unsaveJobController = async (req, res, next) => {
  const userId = req.user.id;
  const { jobId } = req.params;
  try {
    const savedJobs = await unsaveJob(userId, jobId);
    return res.status(200).json({ success: true, data: savedJobs });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/auth/saved-jobs
 */
export const getSavedJobsController = async (req, res, next) => {
  const userId = req.user.id;
  try {
    const savedJobs = await getSavedJobs(userId);
    return res.status(200).json({ success: true, data: savedJobs });
  } catch (error) {
    next(error);
  }
};
