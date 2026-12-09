import crypto from 'crypto';
import { query, withTransaction } from '../config/database.js';
import { normalizeEmail, toMysqlDateTime } from '../utils/validation.js';

export const DEFAULT_CATEGORIES = [
  { categoryName: 'Personal', color: '#4F46E5' },
  { categoryName: 'Academic', color: '#0284C7' },
  { categoryName: 'Work', color: '#16A34A' },
  { categoryName: 'Other', color: '#64748B' },
];

function toPublicUser(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    hasPassword: Boolean(row.password_hash),
    themePreference: row.theme_preference || 'light',
    notifyDeadline: Boolean(row.notify_deadline),
    notifyOverdue: Boolean(row.notify_overdue),
    notifyTaskEvents: Boolean(row.notify_task_events),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findUserById(id) {
  const rows = await query('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
  return rows[0] ? toPublicUser(rows[0]) : null;
}

export async function findUserRecordByEmail(email) {
  const normalized = normalizeEmail(email);
  const rows = await query('SELECT * FROM users WHERE email = ? LIMIT 1', [normalized]);
  return rows[0] || null;
}

export async function findUserRecordById(id) {
  const rows = await query('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
  return rows[0] || null;
}

export async function createEmailUser({ fullName, email, passwordHash }) {
  const normalizedEmail = normalizeEmail(email);

  const newUserId = await withTransaction(async (conn) => {
    const [result] = await conn.execute(
      `INSERT INTO users (full_name, email, password_hash)
       VALUES (?, ?, ?)`,
      [fullName, normalizedEmail, passwordHash],
    );
    const userId = result.insertId;

    for (const cat of DEFAULT_CATEGORIES) {
      await conn.execute(
        `INSERT INTO categories (user_id, category_name, color)
         VALUES (?, ?, ?)`,
        [userId, cat.categoryName, cat.color],
      );
    }

    return userId;
  });

  return await findUserById(newUserId);
}

export async function updateUserProfile(userId, updates) {
  const setClauses = [];
  const params = [];

  if (updates.fullName !== undefined) {
    setClauses.push('full_name = ?');
    params.push(updates.fullName);
  }
  if (updates.email !== undefined) {
    setClauses.push('email = ?');
    params.push(normalizeEmail(updates.email));
  }
  if (updates.themePreference !== undefined) {
    setClauses.push('theme_preference = ?');
    params.push(updates.themePreference);
  }
  if (updates.notifyDeadline !== undefined) {
    setClauses.push('notify_deadline = ?');
    params.push(updates.notifyDeadline ? 1 : 0);
  }
  if (updates.notifyOverdue !== undefined) {
    setClauses.push('notify_overdue = ?');
    params.push(updates.notifyOverdue ? 1 : 0);
  }
  if (updates.notifyTaskEvents !== undefined) {
    setClauses.push('notify_task_events = ?');
    params.push(updates.notifyTaskEvents ? 1 : 0);
  }

  if (setClauses.length === 0) {
    return await findUserById(userId);
  }

  params.push(userId);
  await query(`UPDATE users SET ${setClauses.join(', ')} WHERE id = ?`, params);
  return await findUserById(userId);
}

export async function updateUserPassword(userId, passwordHash) {
  await query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);
}

export async function deleteUserAccount(userId) {
  await query('DELETE FROM users WHERE id = ?', [userId]);
}

export async function createPasswordResetToken(userId) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresSql = toMysqlDateTime(new Date(Date.now() + 30 * 60 * 1000));

  await query(
    `INSERT INTO password_resets (user_id, token_hash, expires_at)
     VALUES (?, ?, ?)`,
    [userId, tokenHash, expiresSql],
  );
  return rawToken;
}

export async function consumePasswordResetToken(rawToken, newPasswordHash) {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const nowSql = toMysqlDateTime(new Date());

  return await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      `SELECT id, user_id
       FROM password_resets
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
       LIMIT 1
       FOR UPDATE`,
      [tokenHash, nowSql],
    );

    if (!rows[0]) return false;

    await conn.execute('UPDATE password_resets SET used_at = ? WHERE id = ?', [
      nowSql,
      rows[0].id,
    ]);
    await conn.execute('UPDATE users SET password_hash = ? WHERE id = ?', [
      newPasswordHash,
      rows[0].user_id,
    ]);

    return true;
  });
}
