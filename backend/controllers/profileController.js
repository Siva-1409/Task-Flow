import bcrypt from 'bcryptjs';
import { getSafeErrorResponse } from '../config/database.js';
import {
  deleteUserAccount,
  findUserRecordByEmail,
  findUserRecordById,
  updateUserPassword,
  updateUserProfile,
} from '../models/userModel.js';
import {
  consumeVerifiedOtp,
  createEmailOtp,
  deleteOtpById,
  verifyEmailOtp,
} from '../models/otpModel.js';
import { sendOtpEmail } from '../utils/emailService.js';
import { clearAuthCookie } from '../utils/authTokens.js';
import {
  cleanText,
  isValidEmail,
  isValidFourDigitOtp,
  normalizeEmail,
  VALID_THEMES,
  validatePasswordStrength,
} from '../utils/validation.js';

function mapEmailError(error) {
  if (error?.code === 'SMTP_NOT_CONFIGURED') {
    return { status: 503, message: error.message };
  }
  if (error?.code === 'EMAIL_DELIVERY_FAILED') {
    return { status: 502, message: error.message };
  }
  return null;
}

export async function getProfile(req, res) {
  res.json({ success: true, user: req.user });
}

export async function updateProfile(req, res) {
  try {
    const updates = {};
    const body = req.body || {};

    if (body.full_name !== undefined || body.fullName !== undefined) {
      const fullName = cleanText(body.full_name ?? body.fullName, 120);
      if (fullName.length < 2) {
        res.status(400).json({
          success: false,
          error: 'Full name must be at least 2 characters long.',
        });
        return;
      }
      updates.fullName = fullName;
    }

    if (body.email !== undefined) {
      if (!isValidEmail(body.email)) {
        res.status(400).json({
          success: false,
          error: 'Please enter a valid email address.',
        });
        return;
      }
      const normalized = normalizeEmail(body.email);
      if (normalized !== normalizeEmail(req.user.email)) {
        const existing = await findUserRecordByEmail(normalized);
        if (existing && existing.id !== req.user.id) {
          res.status(409).json({
            success: false,
            error: 'That email address is already in use by another account.',
          });
          return;
        }
        updates.email = normalized;
      }
    }

    if (body.theme_preference !== undefined || body.themePreference !== undefined) {
      const theme = String(body.theme_preference ?? body.themePreference);
      if (!VALID_THEMES.includes(theme)) {
        res.status(400).json({
          success: false,
          error: 'Invalid theme preference. Use light or dark.',
        });
        return;
      }
      updates.themePreference = theme;
    }

    if (body.notify_deadline !== undefined || body.notifyDeadline !== undefined) {
      updates.notifyDeadline = Boolean(body.notify_deadline ?? body.notifyDeadline);
    }

    if (body.notify_overdue !== undefined || body.notifyOverdue !== undefined) {
      updates.notifyOverdue = Boolean(body.notify_overdue ?? body.notifyOverdue);
    }

    if (body.notify_task_events !== undefined || body.notifyTaskEvents !== undefined) {
      updates.notifyTaskEvents = Boolean(body.notify_task_events ?? body.notifyTaskEvents);
    }

    const updatedUser = await updateUserProfile(req.user.id, updates);
    res.json({
      success: true,
      message: 'Profile updated successfully.',
      user: updatedUser,
    });
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({
        success: false,
        error: 'That email address is already registered.',
      });
      return;
    }
    console.error('Update profile error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to update profile.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function sendPasswordChangeOtp(req, res) {
  try {
    const email = normalizeEmail(req.user.email);
    const created = await createEmailOtp(email, 'password_change');

    if (!created.ok) {
      res.status(429).json({
        success: false,
        error: `Please wait ${created.retryAfterSeconds}s before requesting another 4-digit OTP.`,
        retryAfterSeconds: created.retryAfterSeconds,
      });
      return;
    }

    try {
      await sendOtpEmail({
        to: email,
        code: created.code,
        purpose: 'password_change',
      });
    } catch (emailErr) {
      await deleteOtpById(created.otpId);
      const mapped = mapEmailError(emailErr);
      if (mapped) {
        res.status(mapped.status).json({ success: false, error: mapped.message });
        return;
      }
      throw emailErr;
    }

    res.json({
      success: true,
      message: `A 4-digit verification code has been sent to ${email}. It expires in 5 minutes.`,
      expiresInSeconds: created.expiresInSeconds,
      cooldownSeconds: created.cooldownSeconds,
    });
  } catch (error) {
    console.error('Send password change OTP error:', error);
    const safe = getSafeErrorResponse(error, 'Unable to send verification code. Please try again.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function verifyPasswordChangeOtp(req, res) {
  try {
    const otpRaw = req.body?.otp;
    if (!isValidFourDigitOtp(String(otpRaw ?? ''))) {
      res.status(400).json({
        success: false,
        error: 'Please enter a valid 4-digit verification code.',
      });
      return;
    }

    const email = normalizeEmail(req.user.email);
    const result = await verifyEmailOtp(email, 'password_change', String(otpRaw));
    if (!result.ok) {
      res.status(400).json({ success: false, error: result.error });
      return;
    }

    res.json({
      success: true,
      verified: true,
      message: 'OTP verified. You can now save your new password.',
    });
  } catch (error) {
    console.error('Verify password change OTP error:', error);
    const safe = getSafeErrorResponse(error, 'Unable to verify OTP.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function changePassword(req, res) {
  try {
    const currentPassword = req.body?.current_password ?? req.body?.currentPassword ?? '';
    const newPassword = req.body?.new_password ?? req.body?.newPassword;
    const confirmPassword = req.body?.confirm_password ?? req.body?.confirmPassword;
    const otpRaw = req.body?.otp;

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      res.status(400).json({ success: false, error: strength.message });
      return;
    }

    if (confirmPassword !== undefined && confirmPassword !== newPassword) {
      res.status(400).json({
        success: false,
        error: 'New password and confirmation do not match.',
      });
      return;
    }

    if (!isValidFourDigitOtp(String(otpRaw ?? ''))) {
      res.status(400).json({
        success: false,
        error: 'Please verify your registered email with the 4-digit OTP before changing your password.',
      });
      return;
    }

    const userRecord = await findUserRecordById(req.user.id);
    if (!userRecord) {
      res.status(404).json({ success: false, error: 'Account not found.' });
      return;
    }

    if (userRecord.password_hash) {
      if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
        res.status(400).json({
          success: false,
          error: 'Please enter your current password.',
        });
        return;
      }
      const matches = await bcrypt.compare(currentPassword, userRecord.password_hash);
      if (!matches) {
        res.status(401).json({
          success: false,
          error: 'Current password is incorrect.',
        });
        return;
      }
    }

    const otpResult = await consumeVerifiedOtp(
      normalizeEmail(userRecord.email),
      'password_change',
      String(otpRaw),
    );
    if (!otpResult.ok) {
      res.status(400).json({ success: false, error: otpResult.error });
      return;
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    await updateUserPassword(req.user.id, newHash);

    res.json({
      success: true,
      message: 'Password updated successfully.',
    });
  } catch (error) {
    console.error('Change password error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to update password.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function deleteAccount(req, res) {
  try {
    const confirmation = cleanText(req.body?.confirmation, 32);
    if (confirmation !== 'DELETE') {
      res.status(400).json({
        success: false,
        error: 'Please type DELETE in uppercase to confirm account deletion.',
      });
      return;
    }

    await deleteUserAccount(req.user.id);
    clearAuthCookie(req, res);

    res.json({
      success: true,
      message: 'Account permanently deleted.',
    });
  } catch (error) {
    console.error('Delete account error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to delete account.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}
