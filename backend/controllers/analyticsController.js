import { getSafeErrorResponse, query } from '../config/database.js';
import { addDaysIsoDate, isValidDateString, todayIsoDate } from '../utils/validation.js';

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

function resolveDateRange(reqQuery) {
  const today = todayIsoDate();
  const customStart = typeof reqQuery.start_date === 'string' ? reqQuery.start_date.trim() : '';
  const customEnd = typeof reqQuery.end_date === 'string' ? reqQuery.end_date.trim() : '';

  if (customStart && customEnd && isValidDateString(customStart) && isValidDateString(customEnd) && customStart <= customEnd) {
    return { startDate: customStart, endDate: customEnd, isAllTime: false };
  }

  const range = typeof reqQuery.range === 'string' ? reqQuery.range : '30d';
  switch (range) {
    case '7d':
      return { startDate: addDaysIsoDate(today, -6), endDate: today, isAllTime: false };
    case '90d':
      return { startDate: addDaysIsoDate(today, -89), endDate: today, isAllTime: false };
    case 'all':
      return { startDate: null, endDate: null, isAllTime: true };
    case '30d':
    default:
      return { startDate: addDaysIsoDate(today, -29), endDate: today, isAllTime: false };
  }
}

function isInRange(isoDate, range) {
  if (!isoDate) return false;
  if (range.isAllTime) return true;
  return isoDate >= range.startDate && isoDate <= range.endDate;
}

export async function getWeeklyAnalytics(req, res) {
  try {
    const userId = req.user.id;
    const range = resolveDateRange(req.query);
    const today = todayIsoDate();
    const anchorEnd = range.endDate || today;

    const dates = [];
    for (let i = 6; i >= 0; i -= 1) {
      dates.push(addDaysIsoDate(anchorEnd, -i));
    }

    const tasks = await query(
      `SELECT status, created_at AS createdAt, completed_at AS completedAt
       FROM tasks
       WHERE user_id = ?`,
      [userId],
    );

    const createdMap = Object.fromEntries(dates.map((d) => [d, 0]));
    const completedMap = Object.fromEntries(dates.map((d) => [d, 0]));

    for (const t of tasks) {
      const cDay = isoDateFromTimestamp(t.createdAt);
      if (cDay && Object.prototype.hasOwnProperty.call(createdMap, cDay)) {
        createdMap[cDay] += 1;
      }
      const doneDay = isoDateFromTimestamp(t.completedAt);
      if (t.status === 'completed' && doneDay && Object.prototype.hasOwnProperty.call(completedMap, doneDay)) {
        completedMap[doneDay] += 1;
      }
    }

    const labels = dates.map((iso) => {
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
    });

    res.json({
      success: true,
      weekly: {
        labels,
        dates,
        completed: dates.map((d) => completedMap[d]),
        created: dates.map((d) => createdMap[d]),
      },
    });
  } catch (error) {
    console.error('Get weekly analytics error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to load weekly analytics.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function getMonthlyAnalytics(req, res) {
  try {
    const userId = req.user.id;
    const now = new Date();
    const months = [];

    for (let i = 5; i >= 0; i -= 1) {
      const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-US', {
        month: 'short',
        year: '2-digit',
        timeZone: 'UTC',
      });
      months.push({ key, label });
    }

    const tasks = await query(
      `SELECT status, created_at AS createdAt, completed_at AS completedAt
       FROM tasks
       WHERE user_id = ?`,
      [userId],
    );

    const createdMap = Object.fromEntries(months.map((m) => [m.key, 0]));
    const completedMap = Object.fromEntries(months.map((m) => [m.key, 0]));

    for (const t of tasks) {
      const cDay = isoDateFromTimestamp(t.createdAt);
      if (cDay) {
        const key = cDay.slice(0, 7);
        if (Object.prototype.hasOwnProperty.call(createdMap, key)) {
          createdMap[key] += 1;
        }
      }
      const doneDay = isoDateFromTimestamp(t.completedAt);
      if (t.status === 'completed' && doneDay) {
        const key = doneDay.slice(0, 7);
        if (Object.prototype.hasOwnProperty.call(completedMap, key)) {
          completedMap[key] += 1;
        }
      }
    }

    res.json({
      success: true,
      monthly: {
        labels: months.map((m) => m.label),
        keys: months.map((m) => m.key),
        completed: months.map((m) => completedMap[m.key]),
        created: months.map((m) => createdMap[m.key]),
      },
    });
  } catch (error) {
    console.error('Get monthly analytics error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to load monthly analytics.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function getDistributionAnalytics(req, res) {
  try {
    const userId = req.user.id;
    const range = resolveDateRange(req.query);
    const today = todayIsoDate();

    const [allTasks, categories] = await Promise.all([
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

    const filteredTasks = allTasks.filter((t) => {
      if (range.isAllTime) return true;
      const createdDay = isoDateFromTimestamp(t.createdAt);
      const completedDay = isoDateFromTimestamp(t.completedAt);
      const dueDay = t.dueDate ? String(t.dueDate).slice(0, 10) : null;
      return (
        isInRange(createdDay, range) ||
        isInRange(completedDay, range) ||
        isInRange(dueDay, range)
      );
    });

    const totalCreated = filteredTasks.length;
    const totalCompleted = filteredTasks.filter((t) => t.status === 'completed').length;
    const pendingCount = totalCreated - totalCompleted;
    const completionRate =
      totalCreated > 0 ? Math.round((totalCompleted / totalCreated) * 100) : 0;
    const overdueCount = filteredTasks.filter(
      (t) => t.status !== 'completed' && t.dueDate && String(t.dueDate).slice(0, 10) < today,
    ).length;

    // Priority distribution
    const priority = { low: 0, medium: 0, high: 0, urgent: 0 };
    for (const t of filteredTasks) {
      if (Object.prototype.hasOwnProperty.call(priority, t.priority)) {
        priority[t.priority] += 1;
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
    let uncatCount = 0;
    let uncatCompleted = 0;

    for (const t of filteredTasks) {
      if (t.categoryId && catMap.has(t.categoryId)) {
        const entry = catMap.get(t.categoryId);
        entry.count += 1;
        if (t.status === 'completed') entry.completed += 1;
      } else {
        uncatCount += 1;
        if (t.status === 'completed') uncatCompleted += 1;
      }
    }

    const categoryRows = Array.from(catMap.values()).filter((c) => c.count > 0);
    if (uncatCount > 0) {
      categoryRows.push({
        id: null,
        name: 'Uncategorized',
        color: '#94A3B8',
        count: uncatCount,
        completed: uncatCompleted,
      });
    }
    categoryRows.sort((a, b) => b.count - a.count);

    // Most productive weekday (based on completed tasks)
    const weekdayNames = [
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ];
    const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];

    for (const t of filteredTasks) {
      if (t.status === 'completed' && t.completedAt) {
        const doneDay = isoDateFromTimestamp(t.completedAt);
        if (doneDay) {
          const [y, m, d] = doneDay.split('-').map(Number);
          const dayIdx = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
          weekdayCounts[dayIdx] += 1;
        }
      }
    }

    let bestDayIdx = -1;
    let bestDayCount = 0;
    for (let i = 0; i < weekdayCounts.length; i += 1) {
      if (weekdayCounts[i] > bestDayCount) {
        bestDayCount = weekdayCounts[i];
        bestDayIdx = i;
      }
    }

    // Weekly trend (last 7 days vs previous 7 days across all user tasks)
    const last7Start = addDaysIsoDate(today, -6);
    const prev7Start = addDaysIsoDate(today, -13);
    const prev7End = addDaysIsoDate(today, -7);
    let last7Completed = 0;
    let prev7Completed = 0;

    for (const t of allTasks) {
      if (t.status === 'completed' && t.completedAt) {
        const doneDay = isoDateFromTimestamp(t.completedAt);
        if (!doneDay) continue;
        if (doneDay >= last7Start && doneDay <= today) {
          last7Completed += 1;
        } else if (doneDay >= prev7Start && doneDay <= prev7End) {
          prev7Completed += 1;
        }
      }
    }

    let weeklyTrendPercent = 0;
    if (prev7Completed > 0) {
      weeklyTrendPercent = Math.round(((last7Completed - prev7Completed) / prev7Completed) * 100);
    } else if (last7Completed > 0) {
      weeklyTrendPercent = 100;
    }

    res.json({
      success: true,
      summary: {
        totalCreated,
        totalCompleted,
        completionRate,
        overdueCount,
        mostProductiveDay: bestDayIdx >= 0 ? weekdayNames[bestDayIdx] : '—',
        mostProductiveDayCount: bestDayCount,
        weeklyTrendPercent,
        last7Completed,
        prev7Completed,
      },
      distribution: {
        completedVsPending: {
          completed: totalCompleted,
          pending: pendingCount,
        },
        priority,
        categories: categoryRows,
      },
    });
  } catch (error) {
    console.error('Get distribution analytics error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to load analytics breakdown.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}
