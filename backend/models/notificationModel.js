import { query } from '../config/database.js';
import { todayIsoDate, addDaysIsoDate } from '../utils/validation.js';

export async function syncDeadlineNotifications(userId) {
  try {
    const userRows = await query(
      'SELECT notify_deadline, notify_overdue FROM users WHERE id = ? LIMIT 1',
      [userId],
    );
    const prefs = userRows[0];
    if (!prefs || (!prefs.notify_deadline && !prefs.notify_overdue)) return;

    const today = todayIsoDate();
    const soon = addDaysIsoDate(today, 2);

    const candidateTasks = await query(
      `SELECT id, title, due_date AS dueDate
       FROM tasks
       WHERE user_id = ? AND status <> 'completed' AND due_date IS NOT NULL AND due_date <= ?`,
      [userId, soon],
    );

    if (candidateTasks.length === 0) return;

    const existingAlerts = await query(
      `SELECT task_id AS taskId, notification_type AS notificationType
       FROM notifications
       WHERE user_id = ? AND task_id IS NOT NULL`,
      [userId],
    );

    const existingSet = new Set(
      existingAlerts.map((a) => `${a.taskId}:${a.notificationType}`),
    );

    for (const task of candidateTasks) {
      if (!task.dueDate) continue;
      if (task.dueDate < today && prefs.notify_overdue) {
        if (!existingSet.has(`${task.id}:overdue`)) {
          await query(
            `INSERT INTO notifications (user_id, task_id, message, notification_type)
             VALUES (?, ?, ?, 'overdue')`,
            [
              userId,
              task.id,
              `Task "${task.title}" is overdue (due ${task.dueDate}).`.slice(0, 255),
            ],
          );
        }
      } else if (task.dueDate >= today && task.dueDate <= soon && prefs.notify_deadline) {
        if (!existingSet.has(`${task.id}:deadline`)) {
          const when = task.dueDate === today ? 'today' : `on ${task.dueDate}`;
          await query(
            `INSERT INTO notifications (user_id, task_id, message, notification_type)
             VALUES (?, ?, ?, 'deadline')`,
            [
              userId,
              task.id,
              `Deadline approaching: "${task.title}" is due ${when}.`.slice(0, 255),
            ],
          );
        }
      }
    }
  } catch (error) {
    console.error('Failed to sync deadline notifications:', error);
  }
}

export async function listUserNotifications(userId, limit = 40) {
  await syncDeadlineNotifications(userId);
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 40));
  const rows = await query(
    `SELECT
       id,
       task_id AS taskId,
       message,
       notification_type AS notificationType,
       is_read AS isRead,
       created_at AS createdAt
     FROM notifications
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ${safeLimit}`,
    [userId],
  );

  const items = rows.map((r) => ({
    ...r,
    isRead: Boolean(r.isRead),
  }));
  const unreadCount = items.filter((n) => !n.isRead).length;
  return { items, unreadCount };
}

export async function markNotificationReadForUser(userId, notificationId) {
  const result = await query(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
    [notificationId, userId],
  );
  return result.affectedRows > 0;
}

export async function markAllNotificationsReadForUser(userId) {
  await query(
    'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
    [userId],
  );
}

export async function clearAllNotificationsForUser(userId) {
  await query('DELETE FROM notifications WHERE user_id = ?', [userId]);
}
