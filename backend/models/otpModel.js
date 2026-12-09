import crypto from 'crypto';
import { query, withTransaction } from '../config/database.js';
import { normalizeEmail, toMysqlDateTime } from '../utils/validation.js';

export const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
export const MAX_OTP_ATTEMPTS = 5;

function hashOtpCode(salt, code) {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function codesMatch(salt, storedHash, candidateCode) {
  const candidateHash = hashOtpCode(salt, candidateCode);
  const a = Buffer.from(storedHash, 'hex');
  const b = Buffer.from(candidateHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function createEmailOtp(email, purpose) {
  const normalized = normalizeEmail(email);
  const now = new Date();

  const recentRows = await query(
    `SELECT id, created_at
     FROM email_otps
     WHERE email = ? AND purpose = ? AND consumed_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1`,
    [normalized, purpose],
  );

  if (recentRows[0]) {
    const createdMs = new Date(recentRows[0].created_at).getTime();
    const elapsed = now.getTime() - createdMs;
    if (elapsed >= 0 && elapsed < RESEND_COOLDOWN_MS) {
      return {
        ok: false,
        retryAfterSeconds: Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000),
      };
    }
  }

  const code = String(crypto.randomInt(1000, 10000));
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashOtpCode(salt, code);
  const nowSql = toMysqlDateTime(now);
  const expiresSql = toMysqlDateTime(new Date(now.getTime() + OTP_TTL_MS));

  const otpId = await withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE email_otps
       SET consumed_at = ?
       WHERE email = ? AND purpose = ? AND consumed_at IS NULL`,
      [nowSql, normalized, purpose],
    );

    const [insertResult] = await conn.execute(
      `INSERT INTO email_otps (email, purpose, code_hash, salt, attempts, expires_at)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [normalized, purpose, codeHash, salt, expiresSql],
    );
    return insertResult.insertId;
  });

  return {
    ok: true,
    otpId,
    code,
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    cooldownSeconds: Math.floor(RESEND_COOLDOWN_MS / 1000),
  };
}

export async function deleteOtpById(otpId) {
  try {
    await query('DELETE FROM email_otps WHERE id = ?', [otpId]);
  } catch (err) {
    console.error('Failed to rollback unsent OTP row:', err);
  }
}

export async function verifyEmailOtp(email, purpose, rawCode) {
  const normalized = normalizeEmail(email);
  const code = String(rawCode).trim();
  const nowSql = toMysqlDateTime(new Date());

  const rows = await query(
    `SELECT id, code_hash, salt, attempts, verified_at
     FROM email_otps
     WHERE email = ? AND purpose = ? AND consumed_at IS NULL AND expires_at > ?
     ORDER BY created_at DESC
     LIMIT 1`,
    [normalized, purpose, nowSql],
  );

  const record = rows[0];
  if (!record) {
    return {
      ok: false,
      error: 'Verification code has expired or was not found. Please request a new 4-digit OTP.',
    };
  }

  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    return {
      ok: false,
      error: 'Maximum incorrect OTP attempts reached. Please request a new 4-digit OTP.',
    };
  }

  if (!codesMatch(record.salt, record.code_hash, code)) {
    const nextAttempts = record.attempts + 1;
    await query('UPDATE email_otps SET attempts = ? WHERE id = ?', [
      nextAttempts,
      record.id,
    ]);
    const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
    return {
      ok: false,
      error:
        remaining > 0
          ? `Incorrect 4-digit OTP. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`
          : 'Maximum incorrect OTP attempts reached. Please request a new 4-digit OTP.',
    };
  }

  if (!record.verified_at) {
    await query('UPDATE email_otps SET verified_at = ? WHERE id = ?', [
      nowSql,
      record.id,
    ]);
  }

  return { ok: true };
}

export async function consumeVerifiedOtp(email, purpose, rawCode) {
  const normalized = normalizeEmail(email);
  const code = String(rawCode).trim();
  const nowSql = toMysqlDateTime(new Date());

  return await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT id, code_hash, salt, attempts, verified_at
       FROM email_otps
       WHERE email = ? AND purpose = ? AND consumed_at IS NULL AND expires_at > ?
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [normalized, purpose, nowSql],
    );

    const record = rows[0];
    if (!record) {
      return {
        ok: false,
        error: 'Email OTP has expired or was not requested. Please request and verify a new 4-digit OTP.',
      };
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      return {
        ok: false,
        error: 'Too many incorrect OTP attempts. Please request a new 4-digit OTP.',
      };
    }

    if (!codesMatch(record.salt, record.code_hash, code)) {
      await conn.execute('UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?', [
        record.id,
      ]);
      return {
        ok: false,
        error: 'Invalid 4-digit Email OTP. Please check your email and try again.',
      };
    }

    if (!record.verified_at) {
      return {
        ok: false,
        error: 'Please click Verify on your 4-digit Email OTP before submitting.',
      };
    }

    await conn.execute('UPDATE email_otps SET consumed_at = ? WHERE id = ?', [
      nowSql,
      record.id,
    ]);

    return { ok: true };
  });
}
