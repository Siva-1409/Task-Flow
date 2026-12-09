import crypto from 'crypto';
import jwt from 'jsonwebtoken';

export const AUTH_COOKIE_NAME = 'taskflow_token';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret() {
  const envSecret = process.env.JWT_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : EPHEMERAL_FALLBACK_SECRET;
}

export function signAuthToken(payload, rememberMe = false) {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: rememberMe ? '30d' : '24h',
    issuer: 'taskflow',
  });
}

export function verifyAuthToken(token) {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { issuer: 'taskflow' });
    if (
      typeof decoded === 'object' &&
      decoded !== null &&
      typeof decoded.userId === 'number' &&
      typeof decoded.email === 'string'
    ) {
      return {
        userId: decoded.userId,
        email: decoded.email,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function isHttpsRequest(req) {
  if (!req) return process.env.NODE_ENV === 'production';
  const forwardedProto = String(req.headers?.['x-forwarded-proto'] || '').toLowerCase();
  return Boolean(req.secure || forwardedProto === 'https');
}

export function setAuthCookie(req, res, token, rememberMe = false) {
  const maxAgeSeconds = rememberMe ? 30 * 24 * 60 * 60 : 24 * 60 * 60;
  const secure = isHttpsRequest(req);
  const parts = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
  ];

  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.append('Set-Cookie', parts.join('; '));
}

export function clearAuthCookie(req, res) {
  const secure = isHttpsRequest(req);
  const parts = [
    `${AUTH_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
  ];

  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.append('Set-Cookie', parts.join('; '));
}
