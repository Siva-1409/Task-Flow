/**
 * TaskFlow Productivity Analytics Controller (5 Real Chart.js Charts + Date Filters)
 */
import {
  apiFetch,
  initAppShell,
  showToast,
  getCurrentTheme,
  refreshIcons,
} from '/js/api.js';

let charts = {};
let lastPayload = null;
let currentRange = '30d';
let customStart = '';
let customEnd = '';

function palette() {
  const dark = getCurrentTheme() === 'dark';
  return {
    text: dark ? '#94a3b8' : '#64748b',
    grid: dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)',
    accent: dark ? '#6366f1' : '#4f46e5',
    accentFill: dark ? 'rgba(99, 102, 241, 0.18)' : 'rgba(79, 70, 229, 0.12)',
    success: dark ? '#22c55e' : '#16a34a',
    warning: dark ? '#f59e0b' : '#d97706',
    danger: dark ? '#f87171' : '#dc2626',
    slate: dark ? '#64748b' : '#94a3b8',
  };
}

function destroyChart(key) {
  if (charts[key]) {
    charts[key].destroy();
    charts[key] = null;
  }
}

function renderAllCharts(data) {
  if (!window.Chart || !data) return;
  const pal = palette();

  // 1. Weekly Productivity Chart (Line)
  destroyChart('weekly');
  const weeklyCtx = document.getElementById('analyticsWeeklyChart');
  if (weeklyCtx) {
    charts.weekly = new window.Chart(weeklyCtx, {
      type: 'line',
      data: {
        labels: data.weekly.labels,
        datasets: [
          {
            label: 'Completed',
            data: data.weekly.completed,
            borderColor: pal.accent,
            backgroundColor: pal.accentFill,
            fill: true,
            tension: 0.3,
            borderWidth: 2,
            pointRadius: 3,
          },
          {
            label: 'Created',
            data: data.weekly.created,
            borderColor: pal.slate,
            backgroundColor: 'transparent',
            borderDash: [4, 4],
            tension: 0.3,
            borderWidth: 1.5,
            pointRadius: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', align: 'end', labels: { color: pal.text, usePointStyle: true } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: pal.text } },
          y: { beginAtZero: true, ticks: { color: pal.text, precision: 0 }, grid: { color: pal.grid } },
        },
      },
    });
  }

  // 2. Monthly Task Completion Chart (Bar)
  destroyChart('monthly');
  const monthlyCtx = document.getElementById('analyticsMonthlyChart');
  if (monthlyCtx) {
    charts.monthly = new window.Chart(monthlyCtx, {
      type: 'bar',
      data: {
        labels: data.monthly.labels,
        datasets: [
          {
            label: 'Completed',
            data: data.monthly.completed,
            backgroundColor: pal.success,
            borderRadius: 5,
            maxBarThickness: 32,
          },
          {
            label: 'Created',
            data: data.monthly.created,
            backgroundColor: pal.accentFill,
            borderColor: pal.accent,
            borderWidth: 1,
            borderRadius: 5,
            maxBarThickness: 32,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', align: 'end', labels: { color: pal.text, usePointStyle: true } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: pal.text } },
          y: { beginAtZero: true, ticks: { color: pal.text, precision: 0 }, grid: { color: pal.grid } },
        },
      },
    });
  }

  // 3. Completed vs Pending (Doughnut)
  destroyChart('completion');
  const compCtx = document.getElementById('analyticsCompletionChart');
  if (compCtx) {
    const cvp = data.dist.distribution.completedVsPending;
    const sum = cvp.completed + cvp.pending;
    charts.completion = new window.Chart(compCtx, {
      type: 'doughnut',
      data: {
        labels: ['Completed', 'Pending'],
        datasets: [
          {
            data: sum > 0 ? [cvp.completed, cvp.pending] : [1],
            backgroundColor: sum > 0 ? [pal.success, pal.accent] : [pal.grid],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: { position: 'bottom', labels: { color: pal.text, padding: 14, usePointStyle: true } },
          tooltip: { enabled: sum > 0 },
        },
      },
    });
  }

  // 4. Priority Distribution (Doughnut / Polar)
  destroyChart('priority');
  const prioCtx = document.getElementById('analyticsPriorityChart');
  if (prioCtx) {
    const p = data.dist.distribution.priority;
    const sum = p.low + p.medium + p.high + p.urgent;
    charts.priority = new window.Chart(prioCtx, {
      type: 'doughnut',
      data: {
        labels: ['Low', 'Medium', 'High', 'Urgent'],
        datasets: [
          {
            data: sum > 0 ? [p.low, p.medium, p.high, p.urgent] : [1],
            backgroundColor:
              sum > 0 ? [pal.slate, pal.accent, pal.warning, pal.danger] : [pal.grid],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: { position: 'bottom', labels: { color: pal.text, padding: 14, usePointStyle: true } },
          tooltip: { enabled: sum > 0 },
        },
      },
    });
  }

  // 5. Category-wise Distribution (Horizontal Bar)
  destroyChart('category');
  const catCtx = document.getElementById('analyticsCategoryChart');
  if (catCtx) {
    const cats = data.dist.distribution.categories || [];
    charts.category = new window.Chart(catCtx, {
      type: 'bar',
      data: {
        labels: cats.length ? cats.map((c) => c.name) : ['No tasks in range'],
        datasets: [
          {
            label: 'Total Tasks',
            data: cats.length ? cats.map((c) => c.count) : [0],
            backgroundColor: cats.length ? cats.map((c) => c.color) : [pal.grid],
            borderRadius: 5,
            maxBarThickness: 28,
          },
          {
            label: 'Completed',
            data: cats.length ? cats.map((c) => c.completed) : [0],
            backgroundColor: pal.success,
            borderRadius: 5,
            maxBarThickness: 28,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', align: 'end', labels: { color: pal.text, usePointStyle: true } },
        },
        scales: {
          x: { beginAtZero: true, ticks: { color: pal.text, precision: 0 }, grid: { color: pal.grid } },
          y: { grid: { display: false }, ticks: { color: pal.text } },
        },
      },
    });
  }
}

function renderSummary(summary) {
  document.getElementById('statTotalCreated').textContent = String(summary.totalCreated);
  document.getElementById('statTotalCompleted').textContent = String(summary.totalCompleted);
  document.getElementById('statCompletionRate').textContent = `${summary.completionRate}%`;
  document.getElementById('statOverdueCount').textContent = String(summary.overdueCount);
  document.getElementById('statBestDay').textContent = summary.mostProductiveDay;
  document.getElementById('statBestDaySub').textContent =
    summary.mostProductiveDayCount > 0
      ? `${summary.mostProductiveDayCount} ${summary.mostProductiveDayCount === 1 ? 'completion' : 'completions'}`
      : 'Complete tasks to identify your peak day';

  const trendEl = document.getElementById('statWeeklyTrend');
  const trendSub = document.getElementById('statWeeklyTrendSub');
  const pct = summary.weeklyTrendPercent;
  trendEl.textContent = `${pct > 0 ? '+' : ''}${pct}%`;
  trendEl.className = `kpi-value ${
    pct > 0 ? 'trend-positive' : pct < 0 ? 'trend-negative' : ''
  }`;
  trendSub.textContent = `${summary.last7Completed} completed last 7d vs ${summary.prev7Completed} prior 7d`;
}

async function loadAnalytics() {
  const params = new URLSearchParams();
  if (customStart && customEnd) {
    params.set('start_date', customStart);
    params.set('end_date', customEnd);
  } else {
    params.set('range', currentRange);
  }
  const qs = `?${params.toString()}`;

  try {
    const [weeklyRes, monthlyRes, distRes] = await Promise.all([
      apiFetch(`/api/analytics/weekly${qs}`),
      apiFetch(`/api/analytics/monthly${qs}`),
      apiFetch(`/api/analytics/distribution${qs}`),
    ]);

    lastPayload = {
      weekly: weeklyRes.weekly,
      monthly: monthlyRes.monthly,
      dist: distRes,
    };

    renderSummary(distRes.summary);
    renderAllCharts(lastPayload);
  } catch (err) {
    showToast(err.message || 'Failed to load analytics.', 'error');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initAppShell({ activeNav: 'analytics', pageTitle: 'Analytics' });
  if (!user) return;

  document.querySelectorAll('[data-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentRange = btn.getAttribute('data-range');
      customStart = '';
      customEnd = '';
      document.getElementById('analyticsStartDate').value = '';
      document.getElementById('analyticsEndDate').value = '';
      document.querySelectorAll('[data-range]').forEach((b) =>
        b.classList.toggle('active', b === btn),
      );
      loadAnalytics();
    });
  });

  document.getElementById('applyCustomRangeBtn')?.addEventListener('click', () => {
    const start = document.getElementById('analyticsStartDate').value;
    const end = document.getElementById('analyticsEndDate').value;
    if (!start || !end) {
      showToast('Select both start and end dates to apply a custom range.', 'error');
      return;
    }
    if (start > end) {
      showToast('Start date cannot be after end date.', 'error');
      return;
    }
    customStart = start;
    customEnd = end;
    document.querySelectorAll('[data-range]').forEach((b) => b.classList.remove('active'));
    loadAnalytics();
  });

  window.addEventListener('taskflow:themechange', () => {
    if (lastPayload) renderAllCharts(lastPayload);
  });

  await loadAnalytics();
  refreshIcons();
});
