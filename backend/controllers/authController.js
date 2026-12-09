import bcrypt from 'bcryptjs';
import { getSafeErrorResponse } from '../config/database.js';
import {
  createEmailUser,
  findUserById,
  findUserRecordByEmail,
  createPasswordResetToken,
  consumePasswordResetToken,
} from '../models/userModel.js';
import {
  createEmailOtp,
  deleteOtpById,
  verifyEmailOtp,
  consumeVerifiedOtp,
} from '../models/otpModel.js';
import { sendOtpEmail, sendPasswordResetEmail } from '../utils/emailService.js';
import {
  cleanText,
  isValidEmail,
  isValidFourDigitOtp,
  normalizeEmail,
  validatePasswordStrength,
} from '../utils/validation.js';
import {
  clearAuthCookie,
  setAuthCookie,
  signAuthToken,
} from '../utils/authTokens.js';

function mapEmailError(error) {
  if (error?.code === 'SMTP_NOT_CONFIGURED') {
    return { status: 503, message: error.message };
  }
  if (error?.code === 'EMAIL_DELIVERY_FAILED') {
    return { status: 502, message: error.message };
  }
  return null;
}

export async function sendRegisterOtp(req, res) {
  try {
    const emailRaw = req.body?.email;
    if (!isValidEmail(emailRaw)) {
      res.status(400).json({
        success: false,
        error: 'Please enter a valid email address.',
      });
      return;
    }

    const email = normalizeEmail(emailRaw);
    const existing = await findUserRecordByEmail(email);
    if (existing) {
      res.status(409).json({
        success: false,
        error: 'An account with this email address already exists. Please sign in instead.',
      });
      return;
    }

    const created = await createEmailOtp(email, 'register');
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
        purpose: 'register',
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
      message: 'A 4-digit verification code has been sent to your email. It expires in 5 minutes.',
      expiresInSeconds: created.expiresInSeconds,
      cooldownSeconds: created.cooldownSeconds,
    });
  } catch (error) {
    console.error('Send register OTP error:', error);
    const safe = getSafeErrorResponse(error, 'Unable to send verification code. Please try again.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function verifyRegisterOtp(req, res) {
  try {
    const emailRaw = req.body?.email;
    const otpRaw = req.body?.otp;

    if (!isValidEmail(emailRaw)) {
      res.status(400).json({
        success: false,
        error: 'Please enter a valid email address.',
      });
      return;
    }

    if (!isValidFourDigitOtp(String(otpRaw ?? ''))) {
      res.status(400).json({
        success: false,
        error: 'Please enter a valid 4-digit verification code.',
      });
      return;
    }

    const email = normalizeEmail(emailRaw);
    const result = await verifyEmailOtp(email, 'register', String(otpRaw));
    if (!result.ok) {
      res.status(400).json({ success: false, error: result.error });
      return;
    }

    res.json({
      success: true,
      verified: true,
      message: 'Email verified successfully. You can now create your account.',
    });
  } catch (error) {
    console.error('Verify register OTP error:', error);
    const safe = getSafeErrorResponse(error, 'Unable to verify OTP. Please try again.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function register(req, res) {
  try {
    const fullName = cleanText(req.body?.full_name ?? req.body?.fullName, 120);
    const emailRaw = req.body?.email;
    const password = req.body?.password;
    const confirmPassword = req.body?.confirm_password ?? req.body?.confirmPassword;
    const otpRaw = req.body?.otp;

    if (fullName.length < 2) {
      res.status(400).json({
        success: false,
        error: 'Full name must be at least 2 characters long.',
      });
      return;
    }

    if (!isValidEmail(emailRaw)) {
      res.status(400).json({
        success: false,
        error: 'Please enter a valid email address.',
      });
      return;
    }

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      res.status(400).json({ success: false, error: strength.message });
      return;
    }

    if (confirmPassword !== undefined && confirmPassword !== password) {
      res.status(400).json({
        success: false,
        error: 'Passwords do not match.',
      });
      return;
    }

    if (!isValidFourDigitOtp(String(otpRaw ?? ''))) {
      res.status(400).json({
        success: false,
        error: 'Please verify your email with the 4-digit OTP before creating your account.',
      });
      return;
    }

    const email = normalizeEmail(emailRaw);
    const existing = await findUserRecordByEmail(email);
    if (existing) {
      res.status(409).json({
        success: false,
        error: 'An account with this email address already exists.',
      });
      return;
    }

    const otpResult = await consumeVerifiedOtp(email, 'register', String(otpRaw));
    if (!otpResult.ok) {
      res.status(400).json({ success: false, error: otpResult.error });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await createEmailUser({ fullName, email, passwordHash });

    const token = signAuthToken({ userId: user.id, email: user.email }, false);
    setAuthCookie(req, res, token, false);

    res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      user,
    });
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({
        success: false,
        error: 'An account with this email address already exists.',
      });
      return;
    }
    console.error('Register error:', error);
    const safe = getSafeErrorResponse(error, 'Unable to create account. Please try again.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function login(req, res) {
  try {
    const emailRaw = req.body?.email;
    const password = req.body?.password;
    const rememberMe = Boolean(req.body?.remember_me ?? req.body?.rememberMe);

    if (!isValidEmail(emailRaw) || typeof password !== 'string' || password.length === 0) {
      res.status(400).json({
        success: false,
        error: 'Please provide both a valid email address and password.',
      });
      return;
    }

    const email = normalizeEmail(emailRaw);
    const userRecord = await findUserRecordByEmail(email);

    if (!userRecord || !userRecord.password_hash) {
      res.status(401).json({
        success: false,
        error: 'Invalid email address or password.',
      });
      return;
    }

    const passwordMatches = await bcrypt.compare(password, userRecord.password_hash);
    if (!passwordMatches) {
      res.status(401).json({
        success: false,
        error: 'Invalid email address or password.',
      });
      return;
    }

    const user = await findUserById(userRecord.id);
    const token = signAuthToken({ userId: user.id, email: user.email }, rememberMe);
    setAuthCookie(req, res, token, rememberMe);

    res.json({
      success: true,
      message: 'Signed in successfully.',
      user,
    });
  } catch (error) {
    const safe = getSafeErrorResponse(error, 'Unable to sign in. Please try again.');
    if (safe.status === 503) {
      console.warn('Login failed: MySQL database unavailable.');
    } else {
      console.error('Login error:', error);
    }
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function logout(req, res) {
  clearAuthCookie(req, res);
  res.json({ success: true, message: 'Signed out successfully.' });
}

export async function me(req, res) {
  res.json({ success: true, user: req.user });
}

export async function forgotPassword(req, res) {
  try {
    const emailRaw = req.body?.email;
    if (!isValidEmail(emailRaw)) {
      res.status(400).json({
        success: false,
        error: 'Please enter a valid email address.',
      });
      return;
    }

    const email = normalizeEmail(emailRaw);
    const userRecord = await findUserRecordByEmail(email);

    if (userRecord) {
      const rawToken = await createPasswordResetToken(userRecord.id);
      const baseUrl =
        process.env.APP_URL?.trim().replace(/\/$/, '') ||
        `${req.protocol}://${req.get('host')}`;
      const resetUrl = `${baseUrl}/login.html?reset_token=${encodeURIComponent(rawToken)}`;

      try {
        await sendPasswordResetEmail({ to: userRecord.email, resetUrl });
      } catch (emailErr) {
        const mapped = mapEmailError(emailErr);
        if (mapped) {
          res.status(mapped.status).json({ success: false, error: mapped.message });
          return;
        }
        throw emailErr;
      }
    }

    res.json({
      success: true,
      message:
        'If an account exists for that email address, password reset instructions have been sent.',
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    const safe = getSafeErrorResponse(error, 'Unable to process password reset request.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function resetPassword(req, res) {
  try {
    const token = cleanText(req.body?.token, 128);
    const newPassword = req.body?.new_password ?? req.body?.newPassword;

    if (!token || token.length < 32) {
      res.status(400).json({
        success: false,
        error: 'Invalid or missing password reset token.',
      });
      return;
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      res.status(400).json({ success: false, error: strength.message });
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updated = await consumePasswordResetToken(token, passwordHash);

    if (!updated) {
      res.status(400).json({
        success: false,
        error: 'This password reset link is invalid or has expired.',
      });
      return;
    }

    res.json({
      success: true,
      message: 'Your password has been reset. You can now sign in with your new password.',
    });
  } catch (error) {
    console.error('Reset password error:', error);
    const safe = getSafeErrorResponse(error, 'Unable to reset password.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}
