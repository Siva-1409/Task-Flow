/**
 * TaskFlow Dashboard Controller
 */
import {
  apiFetch,
  escapeHtml,
  formatShortDate,
  formatRelativeTime,
  formatPriorityLabel,
  formatStatusLabel,
  isTaskOverdue,
  initAppShell,
  showToast,
  refreshIcons,
  getCurrentTheme,
} from '/js/api.js';
import { loadNotifications } from '/js/notifications.js';

let weeklyChart = null;
let priorityChart = null;
let cachedStats = null;
let categoriesList = [];

function getGreeting(name) {
  const hour = new Date().getHours();
  const salutation =
    hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const firstName = String(name || 'there').trim().split(/\s+/)[0];
  return `${salutation}, ${firstName}!`;
}

function getMotivationalSubtitle(stats) {
  const todayStr = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  if (!stats || stats.totalTasks === 0) {
    return `${todayStr} · Start by adding your first task to map out today’s priorities.`;
  }
  if (stats.overdueTasks > 0) {
    return `${todayStr} · You have ${stats.overdueTasks} overdue ${stats.overdueTasks === 1 ? 'task' : 'tasks'} needing attention.`;
  }
  if (stats.completionRate >= 75) {
    return `${todayStr} · Strong momentum — ${stats.completionRate}% of your tasks are complete.`;
  }
  return `${todayStr} · Focus on one high-impact task at a time to keep steady progress.`;
}

function chartPalette() {
  const dark = getCurrentTheme() === 'dark';
  return {
    text: dark ? '#94a3b8' : '#64748b',
    grid: dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)',
    accent: dark ? '#6366f1' : '#4f46e5',
    accentSoft: dark ? 'rgba(99, 102, 241, 0.25)' : 'rgba(79, 70, 229, 0.16)',
    success: dark ? '#22c55e' : '#16a34a',
    warning: dark ? '#f59e0b' : '#d97706',
    danger: dark ? '#f87171' : '#dc2626',
    slate: dark ? '#64748b' : '#94a3b8',
  };
}

function renderCharts(stats) {
  if (!window.Chart || !stats) return;
  const pal = chartPalette();

  const weeklyCanvas = document.getElementById('weeklyCompletionChart');
  if (weeklyCanvas) {
    if (weeklyChart) weeklyChart.destroy();
    weeklyChart = new window.Chart(weeklyCanvas, {
      type: 'bar',
      data: {
        labels: stats.weekly.labels,
        datasets: [
          {
            label: 'Completed',
            data: stats.weekly.completed,
            backgroundColor: pal.accent,
            borderRadius: 5,
            maxBarThickness: 28,
          },
          {
            label: 'Created',
            data: stats.weekly.created,
            backgroundColor: pal.accentSoft,
            borderRadius: 5,
            maxBarThickness: 28,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { color: pal.text, boxWidth: 10, boxHeight: 10, usePointStyle: true },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: pal.text, font: { size: 12 } },
          },
          y: {
            beginAtZero: true,
            ticks: { color: pal.text, precision: 0, font: { size: 12 } },
            grid: { color: pal.grid },
          },
        },
      },
    });
  }

  const priorityCanvas = document.getElementById('priorityDistChart');
  if (priorityCanvas) {
    if (priorityChart) priorityChart.destroy();
    const p = stats.priorityDistribution || { low: 0, medium: 0, high: 0, urgent: 0 };
    const total = p.low + p.medium + p.high + p.urgent;
    priorityChart = new window.Chart(priorityCanvas, {
      type: 'doughnut',
      data: {
        labels: ['Low', 'Medium', 'High', 'Urgent'],
        datasets: [
          {
            data: total > 0 ? [p.low, p.medium, p.high, p.urgent] : [1],
            backgroundColor:
              total > 0
                ? [pal.slate, pal.accent, pal.warning, pal.danger]
                : [pal.grid],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: pal.text, padding: 14, boxWidth: 10, usePointStyle: true },
          },
          tooltip: {
            enabled: total > 0,
          },
        },
      },
    });
  }
}

function renderCategoryDistribution(list, totalTasks) {
  const container = document.getElementById('categoryDistList');
  if (!container) return;

  if (!list || list.length === 0) {
    container.innerHTML = `<p style="font-size:13.5px;color:var(--text-muted)">Create tasks across your categories to see workload balance.</p>`;
    return;
  }

  container.innerHTML = list
    .map((cat) => {
      const pct = totalTasks > 0 ? Math.round((cat.count / totalTasks) * 100) : 0;
      return `
        <div class="category-dist-row">
          <div class="category-dist-top">
            <span class="category-dist-name">
              <span class="category-swatch" style="background:${escapeHtml(cat.color)}"></span>
              <span>${escapeHtml(cat.name)}</span>
            </span>
            <span class="mono-num" style="font-size:12.5px;color:var(--text-muted)">${cat.count} (${pct}%)</span>
          </div>
          <div class="progress-track" style="height:6px">
            <div class="progress-fill" style="width:${pct}%; background:${escapeHtml(cat.color)}"></div>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderUpcomingTasks(tasks) {
  const container = document.getElementById('upcomingTasksList');
  if (!container) return;

  if (!tasks || tasks.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="padding:28px 16px">
        <h3>No upcoming deadlines</h3>
        <p>You are caught up on scheduled deadlines. Add a task with a due date to track it here.</p>
        <button type="button" class="btn btn-primary btn-sm" id="emptyNewTaskBtn">New Task</button>
      </div>
    `;
    document.getElementById('emptyNewTaskBtn')?.addEventListener('click', openQuickTaskModal);
    return;
  }

  container.innerHTML = tasks
    .map((task) => {
      const overdue = isTaskOverdue(task);
      return `
        <div class="clean-list-row">
          <button type="button" class="task-check-btn" data-complete-task="${task.id}" title="Mark as completed" aria-label="Complete ${escapeHtml(task.title)}"></button>
          <div class="list-row-main">
            <a href="/tasks.html" class="list-row-title" style="display:block">${escapeHtml(task.title)}</a>
            <div class="meta-line">
              <span class="priority-text priority-${escapeHtml(task.priority)}">${escapeHtml(formatPriorityLabel(task.priority))}</span>
              <span class="meta-sep">·</span>
              <span class="status-text status-${escapeHtml(task.status)}">${escapeHtml(formatStatusLabel(task.status))}</span>
              ${
                task.categoryName
                  ? `<span class="meta-sep">·</span><span>${escapeHtml(task.categoryName)}</span>`
                  : ''
              }
            </div>
          </div>
          <span class="mono-num ${overdue ? 'status-overdue' : ''}" style="font-size:12.5px;white-space:nowrap">
            ${overdue ? 'Overdue · ' : ''}${escapeHtml(formatShortDate(task.dueDate))}
          </span>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-complete-task]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-complete-task');
      btn.disabled = true;
      try {
        await apiFetch(`/api/tasks/${id}/status`, {
          method: 'PATCH',
          body: { status: 'completed' },
        });
        showToast('Task marked as completed.', 'success');
        await loadDashboardData();
        loadNotifications();
      } catch (err) {
        showToast(err.message || 'Could not complete task.', 'error');
        btn.disabled = false;
      }
    });
  });
}

function renderRecentActivity(activities) {
  const container = document.getElementById('recentActivityList');
  if (!container) return;

  if (!activities || activities.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="padding:28px 16px">
        <p style="margin:0">Activity will appear here as you create, update, and complete tasks.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = activities
    .map((act) => {
      const actionLabel =
        act.action === 'completed'
          ? 'Completed'
          : act.action === 'created'
            ? 'Created'
            : act.action === 'deleted'
              ? 'Deleted'
              : 'Updated';
      const actionClass =
        act.action === 'completed'
          ? 'status-completed'
          : act.action === 'deleted'
            ? 'priority-urgent'
            : 'priority-medium';
      return `
        <div class="clean-list-row">
          <div class="list-row-main">
            <div class="list-row-title" style="font-weight:500">${escapeHtml(act.description)}</div>
            <div class="meta-line">
              <span class="${actionClass}" style="font-weight:500">${actionLabel}</span>
              <span class="meta-sep">·</span>
              <span>${escapeHtml(formatRelativeTime(act.createdAt))}</span>
            </div>
          </div>
        </div>
      `;
    })
    .join('');
}

let currentUser = null;

async function loadDashboardData() {
  try {
    const [statsRes, upcomingRes, activityRes, catRes] = await Promise.all([
      apiFetch('/api/dashboard/stats'),
      apiFetch('/api/dashboard/upcoming-tasks'),
      apiFetch('/api/dashboard/recent-activity'),
      apiFetch('/api/categories'),
    ]);

    const stats = statsRes.stats;
    cachedStats = stats;
    categoriesList = catRes.categories || [];

    document.getElementById('welcomeHeading').textContent = getGreeting(currentUser?.fullName);
    document.getElementById('welcomeSubtitle').textContent = getMotivationalSubtitle(stats);

    document.getElementById('kpiTotal').textContent = String(stats.totalTasks);
    document.getElementById('kpiCompleted').textContent = String(stats.completedTasks);
    document.getElementById('kpiPending').textContent = String(stats.pendingTasks);
    document.getElementById('kpiOverdue').textContent = String(stats.overdueTasks);

    const compDiff = stats.comparison.completedThisWeek - stats.comparison.completedPrevWeek;
    const createDiff = stats.comparison.createdThisWeek - stats.comparison.createdPrevWeek;

    document.getElementById('kpiTotalDelta').textContent =
      `${stats.comparison.createdThisWeek} added this week (${createDiff >= 0 ? '+' : ''}${createDiff} vs last week)`;
    document.getElementById('kpiCompletedDelta').textContent =
      `${stats.comparison.completedThisWeek} completed this week (${compDiff >= 0 ? '+' : ''}${compDiff} vs last week)`;
    document.getElementById('kpiPendingDelta').textContent =
      stats.pendingTasks === 0 ? 'All tasks complete' : `${stats.pendingTasks} active in queue`;
    document.getElementById('kpiOverdueDelta').textContent =
      stats.overdueTasks === 0 ? 'On schedule' : 'Past due date';

    document.getElementById('completionPercentLabel').textContent = `${stats.completionRate}%`;
    document.getElementById('completionProgressBar').style.width = `${stats.completionRate}%`;

    renderCharts(stats);
    renderCategoryDistribution(stats.categoryDistribution, stats.totalTasks);
    renderUpcomingTasks(upcomingRes.tasks || []);
    renderRecentActivity(activityRes.activities || []);
    populateQuickCategorySelect();
  } catch (err) {
    showToast(err.message || 'Failed to load dashboard data.', 'error');
  }
}

function populateQuickCategorySelect() {
  const select = document.getElementById('quickTaskCategory');
  if (!select) return;
  select.innerHTML =
    `<option value="">No category</option>` +
    categoriesList
      .map((c) => `<option value="${c.id}">${escapeHtml(c.categoryName)}</option>`)
      .join('');
}

function openQuickTaskModal() {
  const modal = document.getElementById('quickTaskModal');
  document.getElementById('quickTaskForm')?.reset();
  const alertEl = document.getElementById('quickTaskAlert');
  if (alertEl) alertEl.style.display = 'none';
  modal?.classList.add('open');
}

function wireQuickTaskModal() {
  const modal = document.getElementById('quickTaskModal');
  document.getElementById('dashboardNewTaskBtn')?.addEventListener('click', openQuickTaskModal);
  modal?.querySelectorAll('[data-close-modal]').forEach((btn) =>
    btn.addEventListener('click', () => modal.classList.remove('open')),
  );
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });

  document.getElementById('quickTaskForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('quickTaskAlert');
    const submitBtn = document.getElementById('quickTaskSaveBtn');
    const title = document.getElementById('quickTaskTitle').value.trim();
    const description = document.getElementById('quickTaskDesc').value.trim();
    const categoryId = document.getElementById('quickTaskCategory').value;
    const priority = document.getElementById('quickTaskPriority').value;
    const status = document.getElementById('quickTaskStatus').value;
    const startDate = document.getElementById('quickTaskStart').value;
    const dueDate = document.getElementById('quickTaskDue').value;

    if (!title) {
      if (alertEl) {
        alertEl.className = 'alert alert-error';
        alertEl.textContent = 'Task title is required.';
        alertEl.style.display = 'block';
      }
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating...';

    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: {
          title,
          description,
          category_id: categoryId ? Number(categoryId) : null,
          priority,
          status,
          start_date: startDate || null,
          due_date: dueDate || null,
        },
      });
      modal.classList.remove('open');
      showToast('Task created successfully.', 'success');
      await loadDashboardData();
      loadNotifications();
    } catch (err) {
      if (alertEl) {
        alertEl.className = 'alert alert-error';
        alertEl.textContent = err.message || 'Could not create task.';
        alertEl.style.display = 'block';
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Task';
    }
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = await initAppShell({ activeNav: 'dashboard', pageTitle: 'Dashboard' });
  if (!currentUser) return;
  wireQuickTaskModal();
  await loadDashboardData();
  window.addEventListener('taskflow:themechange', () => {
    if (cachedStats) renderCharts(cachedStats);
  });
  refreshIcons();
});
