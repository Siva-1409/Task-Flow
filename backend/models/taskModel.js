import { query, withTransaction } from '../config/database.js';
import { todayIsoDate, addDaysIsoDate, toMysqlDateTime } from '../utils/validation.js';

const BASE_TASK_SELECT = `
  SELECT
    t.id,
    t.user_id AS userId,
    t.category_id AS categoryId,
    c.category_name AS categoryName,
    c.color AS categoryColor,
    t.title,
    t.description,
    t.priority,
    t.status,
    t.start_date AS startDate,
    t.due_date AS dueDate,
    t.created_at AS createdAt,
    t.updated_at AS updatedAt,
    t.completed_at AS completedAt
  FROM tasks t
  LEFT JOIN categories c ON t.category_id = c.id AND c.user_id = t.user_id
`;

export async function listUserTasks(userId, filters = {}) {
  const where = ['t.user_id = ?'];
  const params = [userId];

  if (filters.search && filters.search.trim().length > 0) {
    const pattern = `%${filters.search.trim()}%`;
    where.push('(t.title LIKE ? OR t.description LIKE ?)');
    params.push(pattern, pattern);
  }

  if (filters.status && filters.status !== 'all') {
    if (filters.status === 'overdue') {
      where.push("t.status <> 'completed' AND t.due_date IS NOT NULL AND t.due_date < ?");
      params.push(todayIsoDate());
    } else {
      where.push('t.status = ?');
      params.push(filters.status);
    }
  }

  if (filters.overdue) {
    where.push("t.status <> 'completed' AND t.due_date IS NOT NULL AND t.due_date < ?");
    params.push(todayIsoDate());
  }

  if (filters.priority && filters.priority !== 'all') {
    where.push('t.priority = ?');
    params.push(filters.priority);
  }

  if (filters.categoryId) {
    where.push('t.category_id = ?');
    params.push(filters.categoryId);
  }

  if (filters.month && /^\d{4}-\d{2}$/.test(filters.month)) {
    const [y, m] = filters.month.split('-').map(Number);
    const start = `${filters.month}-01`;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const end = `${filters.month}-${String(lastDay).padStart(2, '0')}`;
    where.push('t.due_date >= ? AND t.due_date <= ?');
    params.push(start, end);
  }

  let orderBy;
  switch (filters.sort) {
    case 'oldest':
      orderBy = 't.created_at ASC';
      break;
    case 'due_date':
      orderBy = 't.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC';
      break;
    case 'priority':
      orderBy =
        "FIELD(t.priority, 'urgent', 'high', 'medium', 'low') ASC, t.due_date IS NULL ASC, t.due_date ASC";
      break;
    case 'alphabetical':
      orderBy = 'LOWER(t.title) ASC';
      break;
    case 'newest':
    default:
      orderBy = 't.created_at DESC';
      break;
  }

  const sql = `${BASE_TASK_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${orderBy}`;
  return await query(sql, params);
}

export async function getTaskByIdForUser(userId, taskId) {
  const rows = await query(
    `${BASE_TASK_SELECT} WHERE t.id = ? AND t.user_id = ? LIMIT 1`,
    [taskId, userId],
  );
  return rows[0] || null;
}

export async function createTaskForUser(userId, input) {
  const taskId = await withTransaction(async (conn) => {
    const completedAt = input.status === 'completed' ? toMysqlDateTime(new Date()) : null;

    const [insertRes] = await conn.execute(
      `INSERT INTO tasks
         (user_id, category_id, title, description, priority, status, start_date, due_date, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        input.categoryId,
        input.title,
        input.description,
        input.priority,
        input.status,
        input.startDate,
        input.dueDate,
        completedAt,
      ],
    );

    const newTaskId = insertRes.insertId;

    await conn.execute(
      `INSERT INTO activity_logs (user_id, task_id, action, description)
       VALUES (?, ?, 'created', ?)`,
      [userId, newTaskId, `Created task "${input.title}"`.slice(0, 255)],
    );

    const [prefRows] = await conn.execute(
      'SELECT notify_task_events FROM users WHERE id = ? LIMIT 1',
      [userId],
    );

    if (prefRows[0]?.notify_task_events) {
      await conn.execute(
        `INSERT INTO notifications (user_id, task_id, message, notification_type)
         VALUES (?, ?, ?, 'created')`,
        [userId, newTaskId, `Task "${input.title}" was created.`.slice(0, 255)],
      );
    }

    return newTaskId;
  });

  return await getTaskByIdForUser(userId, taskId);
}

export async function updateTaskForUser(userId, taskId, input) {
  const updated = await withTransaction(async (conn) => {
    const [existingRows] = await conn.execute(
      'SELECT id, status, completed_at FROM tasks WHERE id = ? AND user_id = ? LIMIT 1 FOR UPDATE',
      [taskId, userId],
    );
    const existing = existingRows[0];
    if (!existing) return false;

    const becameCompleted = existing.status !== 'completed' && input.status === 'completed';
    const completedAt =
      input.status === 'completed'
        ? existing.completed_at
          ? toMysqlDateTime(existing.completed_at)
          : toMysqlDateTime(new Date())
        : null;

    await conn.execute(
      `UPDATE tasks
       SET title = ?, description = ?, category_id = ?, priority = ?, status = ?,
           start_date = ?, due_date = ?, completed_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        input.title,
        input.description,
        input.categoryId,
        input.priority,
        input.status,
        input.startDate,
        input.dueDate,
        completedAt,
        taskId,
        userId,
      ],
    );

    await conn.execute(
      `INSERT INTO activity_logs (user_id, task_id, action, description)
       VALUES (?, ?, ?, ?)`,
      [
        userId,
        taskId,
        becameCompleted ? 'completed' : 'updated',
        (becameCompleted ? `Completed task "${input.title}"` : `Updated task "${input.title}"`).slice(0, 255),
      ],
    );

    const [prefRows] = await conn.execute(
      'SELECT notify_task_events FROM users WHERE id = ? LIMIT 1',
      [userId],
    );

    if (prefRows[0]?.notify_task_events) {
      await conn.execute(
        `INSERT INTO notifications (user_id, task_id, message, notification_type)
         VALUES (?, ?, ?, ?)`,
        [
          userId,
          taskId,
          (becameCompleted
            ? `Task "${input.title}" marked as completed.`
            : `Task "${input.title}" was updated.`
          ).slice(0, 255),
          becameCompleted ? 'completed' : 'updated',
        ],
      );
    }

    return true;
  });

  if (!updated) return null;
  return await getTaskByIdForUser(userId, taskId);
}

export async function updateTaskStatusForUser(userId, taskId, status) {
  const updated = await withTransaction(async (conn) => {
    const [existingRows] = await conn.execute(
      'SELECT id, title, status, completed_at FROM tasks WHERE id = ? AND user_id = ? LIMIT 1 FOR UPDATE',
      [taskId, userId],
    );
    const existing = existingRows[0];
    if (!existing) return false;

    const becameCompleted = existing.status !== 'completed' && status === 'completed';
    const completedAt =
      status === 'completed'
        ? existing.completed_at
          ? toMysqlDateTime(existing.completed_at)
          : toMysqlDateTime(new Date())
        : null;

    await conn.execute(
      'UPDATE tasks SET status = ?, completed_at = ? WHERE id = ? AND user_id = ?',
      [status, completedAt, taskId, userId],
    );

    await conn.execute(
      `INSERT INTO activity_logs (user_id, task_id, action, description)
       VALUES (?, ?, ?, ?)`,
      [
        userId,
        taskId,
        becameCompleted ? 'completed' : 'updated',
        (becameCompleted
          ? `Completed task "${existing.title}"`
          : `Moved "${existing.title}" to ${status.replace('_', ' ')}`
        ).slice(0, 255),
      ],
    );

    const [prefRows] = await conn.execute(
      'SELECT notify_task_events FROM users WHERE id = ? LIMIT 1',
      [userId],
    );

    if (prefRows[0]?.notify_task_events) {
      await conn.execute(
        `INSERT INTO notifications (user_id, task_id, message, notification_type)
         VALUES (?, ?, ?, ?)`,
        [
          userId,
          taskId,
          (becameCompleted
            ? `Task "${existing.title}" marked as completed.`
            : `Task "${existing.title}" status updated to ${status.replace('_', ' ')}.`
          ).slice(0, 255),
          becameCompleted ? 'completed' : 'updated',
        ],
      );
    }

    return true;
  });

  if (!updated) return null;
  return await getTaskByIdForUser(userId, taskId);
}

export async function updateTaskPriorityForUser(userId, taskId, priority) {
  const updated = await withTransaction(async (conn) => {
    const [existingRows] = await conn.execute(
      'SELECT id, title, priority FROM tasks WHERE id = ? AND user_id = ? LIMIT 1 FOR UPDATE',
      [taskId, userId],
    );
    const existing = existingRows[0];
    if (!existing) return false;

    await conn.execute(
      'UPDATE tasks SET priority = ? WHERE id = ? AND user_id = ?',
      [priority, taskId, userId],
    );

    await conn.execute(
      `INSERT INTO activity_logs (user_id, task_id, action, description)
       VALUES (?, ?, 'updated', ?)`,
      [
        userId,
        taskId,
        `Changed priority of "${existing.title}" to ${priority}`.slice(0, 255),
      ],
    );

    return true;
  });

  if (!updated) return null;
  return await getTaskByIdForUser(userId, taskId);
}

export async function deleteTaskForUser(userId, taskId) {
  return await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      'SELECT id, title FROM tasks WHERE id = ? AND user_id = ? LIMIT 1 FOR UPDATE',
      [taskId, userId],
    );
    if (!rows[0]) return false;

    const title = rows[0].title;
    await conn.execute('DELETE FROM tasks WHERE id = ? AND user_id = ?', [
      taskId,
      userId,
    ]);

    await conn.execute(
      `INSERT INTO activity_logs (user_id, task_id, action, description)
       VALUES (?, NULL, 'deleted', ?)`,
      [userId, `Deleted task "${title}"`.slice(0, 255)],
    );

    return true;
  });
}

export async function getUpcomingTasksForUser(userId, limit = 8) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 8));
  const soon = addDaysIsoDate(todayIsoDate(), 30);
  return await query(
    `${BASE_TASK_SELECT}
     WHERE t.user_id = ? AND t.status <> 'completed' AND t.due_date IS NOT NULL AND t.due_date <= ?
     ORDER BY t.due_date ASC
     LIMIT ${safeLimit}`,
    [userId, soon],
  );
}

export async function getRecentActivityForUser(userId, limit = 12) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 12));
  return await query(
    `SELECT id, task_id AS taskId, action, description, created_at AS createdAt
     FROM activity_logs
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ${safeLimit}`,
    [userId],
  );
}
