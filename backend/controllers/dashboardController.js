import { getSafeErrorResponse, query } from '../config/database.js';
import {
  getRecentActivityForUser,
  getUpcomingTasksForUser,
} from '../models/taskModel.js';
import { addDaysIsoDate, todayIsoDate } from '../utils/validation.js';

function isoDateFromTimestamp(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return null;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shortDayLabel(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

export async function getDashboardStats(req, res) {
  try {
    const userId = req.user.id;
    const today = todayIsoDate();

    const [tasks, categories] = await Promise.all([
      query(
        `SELECT id, category_id AS categoryId, priority, status, due_date AS dueDate,
                created_at AS createdAt, completed_at AS completedAt
         FROM tasks
         WHERE user_id = ?`,
        [userId],
      ),
      query(
        `SELECT id, category_name AS categoryName, color
         FROM categories
         WHERE user_id = ?
         ORDER BY category_name ASC`,
        [userId],
      ),
    ]);

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => t.status === 'completed').length;
    const pendingTasks = totalTasks - completedTasks;
    const overdueTasks = tasks.filter(
      (t) => t.status !== 'completed' && t.dueDate && String(t.dueDate).slice(0, 10) < today,
    ).length;
    const completionRate =
      totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    // Priority distribution
    const priorityDistribution = { low: 0, medium: 0, high: 0, urgent: 0 };
    for (const t of tasks) {
      if (Object.prototype.hasOwnProperty.call(priorityDistribution, t.priority)) {
        priorityDistribution[t.priority] += 1;
      }
    }

    // Category distribution
    const catMap = new Map();
    for (const c of categories) {
      catMap.set(c.id, {
        id: c.id,
        name: c.categoryName,
        color: c.color,
        count: 0,
        completed: 0,
      });
    }
    let uncategorizedCount = 0;
    let uncategorizedCompleted = 0;

    for (const t of tasks) {
      if (t.categoryId && catMap.has(t.categoryId)) {
        const entry = catMap.get(t.categoryId);
        entry.count += 1;
        if (t.status === 'completed') entry.completed += 1;
      } else {
        uncategorizedCount += 1;
        if (t.status === 'completed') uncategorizedCompleted += 1;
      }
    }

    const categoryDistribution = Array.from(catMap.values()).filter((c) => c.count > 0);
    if (uncategorizedCount > 0) {
      categoryDistribution.push({
        id: null,
        name: 'Uncategorized',
        color: '#94A3B8',
        count: uncategorizedCount,
        completed: uncategorizedCompleted,
      });
    }
    categoryDistribution.sort((a, b) => b.count - a.count);

    // Rolling 7-day weekly breakdown + previous 7-day comparison
    const last7Dates = [];
    for (let i = 6; i >= 0; i -= 1) {
      last7Dates.push(addDaysIsoDate(today, -i));
    }
    const last7Set = new Set(last7Dates);
    const prev7Start = addDaysIsoDate(today, -13);
    const prev7End = addDaysIsoDate(today, -7);

    const createdByDay = Object.fromEntries(last7Dates.map((d) => [d, 0]));
    const completedByDay = Object.fromEntries(last7Dates.map((d) => [d, 0]));

    let createdThisWeek = 0;
    let createdPrevWeek = 0;
    let completedThisWeek = 0;
    let completedPrevWeek = 0;

    for (const t of tasks) {
      const createdDay = isoDateFromTimestamp(t.createdAt);
      if (createdDay) {
        if (last7Set.has(createdDay)) {
          createdByDay[createdDay] += 1;
          createdThisWeek += 1;
        } else if (createdDay >= prev7Start && createdDay <= prev7End) {
          createdPrevWeek += 1;
        }
      }

      const completedDay = isoDateFromTimestamp(t.completedAt);
      if (t.status === 'completed' && completedDay) {
        if (last7Set.has(completedDay)) {
          completedByDay[completedDay] += 1;
          completedThisWeek += 1;
        } else if (completedDay >= prev7Start && completedDay <= prev7End) {
          completedPrevWeek += 1;
        }
      }
    }

    res.json({
      success: true,
      stats: {
        totalTasks,
        completedTasks,
        pendingTasks,
        overdueTasks,
        completionRate,
        priorityDistribution,
        categoryDistribution,
        weekly: {
          labels: last7Dates.map(shortDayLabel),
          dates: last7Dates,
          completed: last7Dates.map((d) => completedByDay[d]),
          created: last7Dates.map((d) => createdByDay[d]),
        },
        comparison: {
          createdThisWeek,
          createdPrevWeek,
          completedThisWeek,
          completedPrevWeek,
        },
      },
    });
  } catch (error) {
    console.error('Get dashboard stats error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to load dashboard statistics.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function getRecentActivity(req, res) {
  try {
    const limit = Number(req.query.limit) || 12;
    const activities = await getRecentActivityForUser(req.user.id, limit);
    res.json({ success: true, activities });
  } catch (error) {
    console.error('Get recent activity error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to load recent activity.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function getUpcomingTasks(req, res) {
  try {
    const limit = Number(req.query.limit) || 8;
    const tasks = await getUpcomingTasksForUser(req.user.id, limit);
    res.json({ success: true, tasks });
  } catch (error) {
    console.error('Get upcoming tasks error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to load upcoming tasks.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}
