import { AUTH_COOKIE_NAME, verifyAuthToken } from '../utils/authTokens.js';
import { findUserById } from '../models/userModel.js';
import { isDatabaseUnavailableError } from '../config/database.js';

export async function requireAuth(req, res, next) {
  try {
    const rawCookieToken = req.cookies?.[AUTH_COOKIE_NAME];
    if (typeof rawCookieToken !== 'string' || rawCookieToken.length === 0) {
      res.status(401).json({
        success: false,
        error: 'Authentication required. Please sign in to continue.',
      });
      return;
    }

    const payload = verifyAuthToken(rawCookieToken);
    if (!payload) {
      res.status(401).json({
        success: false,
        error: 'Session expired or invalid. Please sign in again.',
      });
      return;
    }

    const user = await findUserById(payload.userId);
    if (!user) {
      res.status(401).json({
        success: false,
        error: 'Account session is no longer valid. Please sign in again.',
      });
      return;
    }

    req.user = user;
    next();
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      res.status(503).json({
        success: false,
        error: 'Database connection unavailable. Please ensure MySQL is running.',
      });
      return;
    }
    console.error('Authentication middleware error:', error);
    res.status(401).json({
      success: false,
      error: 'Authentication failed. Please sign in again.',
    });
  }
}
