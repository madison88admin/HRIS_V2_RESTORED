import express from 'express';
import crypto from 'crypto';
import bcryptjs from 'bcryptjs';
import { signupController, loginController, getProfileController, logoutController, registerApplicantController, saveJobController, unsaveJobController, getSavedJobsController } from './auth.controller.js';
import { verifyToken } from '../../middleware/auth.js';
import { loginLimiter } from '../../middleware/rateLimiter.js';
import User from './user.model.js';
import { sendEmail } from '../../utils/email.js';

const router = express.Router();

const normalizeEmail = (email) => email?.trim().toLowerCase();

/**
 * Public routes (no JWT required)
 */
router.post('/signup', signupController);
router.post('/register', registerApplicantController);
router.post('/login', loginLimiter, loginController);

/**
 * Protected routes (JWT required)
 */
router.get('/me', verifyToken, getProfileController);
router.post('/logout', verifyToken, logoutController);
router.patch(
  '/change-password',
  verifyToken,
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body;
      const userId = req.user.id;

      if (!currentPassword || !newPassword)
        return res.status(400).json({
          error: 'Current and new password are required',
        });

      if (newPassword.length < 8)
        return res.status(400).json({
          error: 'New password must be at least 8 characters',
        });

      // Load user with password
      const user = await User.findById(userId)
        .select('+password');
      if (!user)
        return res.status(404).json({
          error: 'User not found',
        });

      // Verify current password
      const bcrypt = await import('bcryptjs');
      const isMatch = await bcrypt.default.compare(
        currentPassword, user.password
      );
      if (!isMatch)
        return res.status(400).json({
          error: 'Current password is incorrect',
        });

      // Set new password — pre-save hook hashes it
      user.password = newPassword;
      await user.save();

      res.status(200).json({
        success: true,
        message: 'Password changed successfully',
      });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/verify-password',
  verifyToken,
  async (req, res, next) => {
    try {
      const { password } = req.body;
      const userId = req.user.id;

      if (!password)
        return res.status(400).json({
          error: 'Password is required',
        });

      // Load user with password
      const user = await User.findById(userId)
        .select('+password');
      if (!user)
        return res.status(404).json({
          error: 'User not found',
        });

      // Verify password
      const bcrypt = await import('bcryptjs');
      const isMatch = await bcrypt.default.compare(
        password, user.password
      );

      if (!isMatch)
        return res.status(400).json({
          error: 'Password is incorrect',
        });

      res.status(200).json({
        success: true,
        message: 'Password verified',
      });
    } catch (error) {
      next(error);
    }
  }
);
router.post  ('/save-job/:jobId', verifyToken, saveJobController);
router.delete('/save-job/:jobId', verifyToken, unsaveJobController);
router.get   ('/saved-jobs',      verifyToken, getSavedJobsController);

/**
 * Password Reset Routes (for migration invites and future use)
 */
router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }

    const normalizedEmail = normalizeEmail(email);
    const user = await User.findOne({ email: normalizedEmail });

    // Always return success for security (don't reveal if email exists)
    if (!user) {
      return res.json({
        success: true,
        message: 'If an account exists, a reset link has been sent.'
      });
    }

    const token = crypto.randomUUID();
    const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          resetPasswordToken: token,
          resetPasswordExpires: expiry,
        },
      }
    );

    const deployedFrontendUrl =
      process.env.FRONTEND_URL ||
      process.env.NETLIFY_URL ||
      process.env.NETLIFY_SITE_URL ||
      'https://m88hris.netlify.app';
    const frontendUrl = String(deployedFrontendUrl).replace(/\/$/, '') || 'http://localhost:5176';
    const resetLink = `${frontendUrl}/reset-password?token=${token}`;
    const html = `
      <p>Hi ${user.personalInfo?.firstName || user.name || 'there'},</p>
      <p>You requested a password reset. Click the link below to set a new password:</p>
      <p><strong><a href="${resetLink}" target="_blank" rel="noopener noreferrer">${resetLink}</a></strong></p>
      <p>This link expires in 24 hours. If you didn't request this, please ignore this email.</p>
      <p>— Madison 88 HR Team</p>
    `;

    await sendEmail({
      to: normalizedEmail,
      subject: 'Madison 88 Password Reset',
      html
    });

    res.json({
      success: true,
      message: 'If an account exists, a reset link has been sent.'
    });
  } catch (error) {
    next(error);
  }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || !newPassword) {
      return res.status(400).json({ error: 'Token and new password are required' });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const user = await User.findOne({
      resetPasswordToken: token,
      resetPasswordExpires: { $gt: new Date() }
    });

    if (!user) {
      return res.status(400).json({ error: 'Invalid or expired token' });
    }

    const hashedPassword = await bcryptjs.hash(newPassword, 10);
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          password: hashedPassword,
        },
        $unset: {
          resetPasswordToken: '',
          resetPasswordExpires: '',
        },
      }
    );

    res.json({
      success: true,
      message: 'Password reset successful. You can now log in with your new password.'
    });
  } catch (error) {
    next(error);
  }
});

export default router;
