/**
 * TaskFlow Interactive Monthly Calendar Controller
 */
import {
  apiFetch,
  escapeHtml,
  formatShortDate,
  formatPriorityLabel,
  formatStatusLabel,
  isTaskOverdue,
  todayIso,
  initAppShell,
  showToast,
  refreshIcons,
} from '/js/api.js';
import { loadNotifications } from '/js/notifications.js';

const now = new Date();
let currentYear = now.getFullYear();
let currentMonth = now.getMonth(); // 0-indexed
let selectedDateIso = todayIso();
let monthTasks = [];
let upcomingTasks = [];
let categories = [];
let activeModalTask = null;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function monthParam() {
  return `${currentYear}-${pad2(currentMonth + 1)}`;
}

function formatMonthTitle() {
  return new Date(currentYear, currentMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function renderCalendarGrid() {
  const titleEl = document.getElementById('calendarMonthTitle');
  const gridEl = document.getElementById('calendarGrid');
  if (titleEl) titleEl.textContent = formatMonthTitle();
  if (!gridEl) return;

  const today = todayIso();
  const firstDay = new Date(currentYear, currentMonth, 1);
  const startWeekday = firstDay.getDay(); // 0=Sun
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const prevMonthDays = new Date(currentYear, currentMonth, 0).getDate();

  // Map tasks by due date YYYY-MM-DD
  const byDate = new Map();
  for (const t of monthTasks) {
    if (!t.dueDate) continue;
    const key = String(t.dueDate).slice(0, 10);
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push(t);
  }

  const cells = [];

  // Leading days from previous month
  for (let i = startWeekday - 1; i >= 0; i--) {
    const dayNum = prevMonthDays - i;
    const dt = new Date(currentYear, currentMonth - 1, dayNum);
    const iso = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    cells.push({ iso, dayNum, outside: true });
  }

  // Days in current month
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${currentYear}-${pad2(currentMonth + 1)}-${pad2(d)}`;
    cells.push({ iso, dayNum: d, outside: false });
  }

  // Trailing days to complete 42-cell (6-week) or 35-cell grid cleanly
  const totalSlots = cells.length <= 35 ? 35 : 42;
  let nextDay = 1;
  while (cells.length < totalSlots) {
    const dt = new Date(currentYear, currentMonth + 1, nextDay);
    const iso = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    cells.push({ iso, dayNum: nextDay, outside: true });
    nextDay++;
  }

  gridEl.innerHTML = cells
    .map((cell) => {
      const dayTasks = byDate.get(cell.iso) || [];
      const visible = dayTasks.slice(0, 3);
      const overflow = dayTasks.length - visible.length;
      const classes = [
        'calendar-cell',
        cell.outside ? 'outside' : '',
        cell.iso === today ? 'today' : '',
        cell.iso === selectedDateIso ? 'selected' : '',
      ]
        .filter(Boolean)
        .join(' ');

      return `
        <div class="${classes}" data-date="${cell.iso}">
          <span class="calendar-day-num">${cell.dayNum}</span>
          ${visible
            .map(
              (t) => `
                <button type="button" class="calendar-event prio-${escapeHtml(t.priority)} ${t.status === 'completed' ? 'done' : ''}" data-cal-task="${t.id}" title="${escapeHtml(t.title)}">
                  ${escapeHtml(t.title)}
                </button>
              `,
            )
            .join('')}
          ${overflow > 0 ? `<span class="calendar-more">+${overflow} more</span>` : ''}
        </div>
      `;
    })
    .join('');

  gridEl.querySelectorAll('.calendar-cell').forEach((cell) => {
    cell.addEventListener('click', () => {
      selectedDateIso = cell.getAttribute('data-date');
      const jumpInput = document.getElementById('jumpDateInput');
      if (jumpInput) jumpInput.value = selectedDateIso;
      renderCalendarGrid();
      renderSelectedDayTasks();
    });
  });

  gridEl.querySelectorAll('[data-cal-task]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = Number(btn.getAttribute('data-cal-task'));
      const found = monthTasks.find((t) => t.id === id) || upcomingTasks.find((t) => t.id === id);
      if (found) openTaskDetail(found);
    });
  });
}

function renderSelectedDayTasks() {
  const titleEl = document.getElementById('selectedDateLabel');
  const listEl = document.getElementById('selectedDayTaskList');
  if (titleEl) titleEl.textContent = formatShortDate(selectedDateIso);
  if (!listEl) return;

  const dayTasks = monthTasks.filter(
    (t) => t.dueDate && String(t.dueDate).slice(0, 10) === selectedDateIso,
  );

  if (dayTasks.length === 0) {
    listEl.innerHTML = `<p style="font-size:13.5px; color:var(--text-muted)">No tasks due on ${escapeHtml(formatShortDate(selectedDateIso))}.</p>`;
    return;
  }

  listEl.innerHTML = dayTasks
    .map(
      (t) => `
        <div class="clean-list-row">
          <div class="list-row-main">
            <button type="button" class="task-title-btn ${t.status === 'completed' ? 'completed' : ''}" data-open-detail="${t.id}">
              ${escapeHtml(t.title)}
            </button>
            <div class="meta-line">
              <span class="priority-text priority-${escapeHtml(t.priority)}">${escapeHtml(formatPriorityLabel(t.priority))}</span>
              <span class="meta-sep">·</span>
              <span class="status-text status-${escapeHtml(t.status)}">${escapeHtml(formatStatusLabel(t.status))}</span>
            </div>
          </div>
        </div>
      `,
    )
    .join('');

  listEl.querySelectorAll('[data-open-detail]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const task = monthTasks.find((t) => t.id === Number(btn.getAttribute('data-open-detail')));
      if (task) openTaskDetail(task);
    });
  });
}

function renderUpcomingDeadlines() {
  const listEl = document.getElementById('calendarUpcomingList');
  if (!listEl) return;

  if (upcomingTasks.length === 0) {
    listEl.innerHTML = `<p style="font-size:13.5px; color:var(--text-muted)">No upcoming deadlines scheduled.</p>`;
    return;
  }

  listEl.innerHTML = upcomingTasks
    .map((t) => {
      const overdue = isTaskOverdue(t);
      return `
        <div class="clean-list-row">
          <div class="list-row-main">
            <button type="button" class="task-title-btn" data-upcoming-detail="${t.id}">${escapeHtml(t.title)}</button>
            <div class="meta-line">
              <span class="priority-text priority-${escapeHtml(t.priority)}">${escapeHtml(formatPriorityLabel(t.priority))}</span>
              <span class="meta-sep">·</span>
              <span class="mono-num ${overdue ? 'status-overdue' : ''}">${escapeHtml(formatShortDate(t.dueDate))}</span>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('[data-upcoming-detail]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const task = upcomingTasks.find((t) => t.id === Number(btn.getAttribute('data-upcoming-detail')));
      if (task) openTaskDetail(task);
    });
  });
}

function openTaskDetail(task) {
  activeModalTask = task;
  const modal = document.getElementById('calTaskDetailModal');
  document.getElementById('calDetailTitle').textContent = task.title;
  document.getElementById('calDetailDesc').textContent = task.description || 'No description provided.';
  document.getElementById('calDetailCategory').textContent = task.categoryName || 'Uncategorized';
  document.getElementById('calDetailPriority').textContent = formatPriorityLabel(task.priority);
  document.getElementById('calDetailPriority').className = `priority-text priority-${task.priority}`;
  document.getElementById('calDetailStatus').textContent = formatStatusLabel(task.status);
  document.getElementById('calDetailStatus').className = `status-text status-${task.status}`;
  document.getElementById('calDetailDue').textContent = formatShortDate(task.dueDate);

  const toggleBtn = document.getElementById('calToggleStatusBtn');
  if (toggleBtn) {
    toggleBtn.textContent = task.status === 'completed' ? 'Mark To Do' : 'Mark Completed';
  }
  modal?.classList.add('open');
}

async function loadCalendarData() {
  try {
    const [monthRes, upcomingRes] = await Promise.all([
      apiFetch(`/api/tasks?month=${monthParam()}&sort=due_date`),
      apiFetch('/api/dashboard/upcoming-tasks'),
    ]);
    monthTasks = monthRes.tasks || [];
    upcomingTasks = upcomingRes.tasks || [];
    renderCalendarGrid();
    renderSelectedDayTasks();
    renderUpcomingDeadlines();
  } catch (err) {
    showToast(err.message || 'Failed to load calendar tasks.', 'error');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initAppShell({ activeNav: 'calendar', pageTitle: 'Calendar' });
  if (!user) return;

  const jumpInput = document.getElementById('jumpDateInput');
  if (jumpInput) jumpInput.value = selectedDateIso;

  document.getElementById('calPrevBtn')?.addEventListener('click', () => {
    currentMonth--;
    if (currentMonth < 0) {
      currentMonth = 11;
      currentYear--;
    }
    loadCalendarData();
  });

  document.getElementById('calNextBtn')?.addEventListener('click', () => {
    currentMonth++;
    if (currentMonth > 11) {
      currentMonth = 0;
      currentYear++;
    }
    loadCalendarData();
  });

  document.getElementById('calTodayBtn')?.addEventListener('click', () => {
    const t = new Date();
    currentYear = t.getFullYear();
    currentMonth = t.getMonth();
    selectedDateIso = todayIso();
    if (jumpInput) jumpInput.value = selectedDateIso;
    loadCalendarData();
  });

  jumpInput?.addEventListener('change', () => {
    const val = jumpInput.value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      const [y, m] = val.split('-').map(Number);
      currentYear = y;
      currentMonth = m - 1;
      selectedDateIso = val;
      loadCalendarData();
    }
  });

  // Load categories for quick add-on-date modal
  try {
    const catRes = await apiFetch('/api/categories');
    categories = catRes.categories || [];
    const sel = document.getElementById('calAddCategory');
    if (sel) {
      sel.innerHTML =
        `<option value="">No Category</option>` +
        categories.map((c) => `<option value="${c.id}">${escapeHtml(c.categoryName)}</option>`).join('');
    }
  } catch {
    categories = [];
  }

  // Add Task for Selected Date Modal
  const addModal = document.getElementById('calAddTaskModal');
  document.getElementById('addTaskForDateBtn')?.addEventListener('click', () => {
    document.getElementById('calAddTaskForm')?.reset();
    document.getElementById('calAddDueDate').value = selectedDateIso;
    const alertEl = document.getElementById('calAddAlert');
    if (alertEl) alertEl.style.display = 'none';
    addModal?.classList.add('open');
  });

  addModal?.querySelectorAll('[data-close-modal]').forEach((b) =>
    b.addEventListener('click', () => addModal.classList.remove('open')),
  );
  addModal?.addEventListener('click', (e) => {
    if (e.target === addModal) addModal.classList.remove('open');
  });

  document.getElementById('calAddTaskForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('calAddTitle').value.trim();
    const description = document.getElementById('calAddDesc').value.trim();
    const categoryId = document.getElementById('calAddCategory').value;
    const priority = document.getElementById('calAddPriority').value;
    const dueDate = document.getElementById('calAddDueDate').value;
    const alertEl = document.getElementById('calAddAlert');
    const saveBtn = document.getElementById('calAddSaveBtn');

    if (!title) {
      alertEl.className = 'alert alert-error';
      alertEl.textContent = 'Task title is required.';
      alertEl.style.display = 'block';
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Adding...';
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: {
          title,
          description,
          category_id: categoryId ? Number(categoryId) : null,
          priority,
          status: 'todo',
          due_date: dueDate || selectedDateIso,
        },
      });
      addModal.classList.remove('open');
      showToast('Task added to calendar.', 'success');
      await loadCalendarData();
      loadNotifications();
    } catch (err) {
      alertEl.className = 'alert alert-error';
      alertEl.textContent = err.message || 'Could not add task.';
      alertEl.style.display = 'block';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Add Task';
    }
  });

  // Detail modal
  const detailModal = document.getElementById('calTaskDetailModal');
  detailModal?.querySelectorAll('[data-close-modal]').forEach((b) =>
    b.addEventListener('click', () => detailModal.classList.remove('open')),
  );
  detailModal?.addEventListener('click', (e) => {
    if (e.target === detailModal) detailModal.classList.remove('open');
  });

  document.getElementById('calToggleStatusBtn')?.addEventListener('click', async () => {
    if (!activeModalTask) return;
    const nextStatus = activeModalTask.status === 'completed' ? 'todo' : 'completed';
    try {
      await apiFetch(`/api/tasks/${activeModalTask.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      detailModal?.classList.remove('open');
      showToast('Task status updated.', 'success');
      await loadCalendarData();
      loadNotifications();
    } catch (err) {
      showToast(err.message || 'Could not update task.', 'error');
    }
  });

  await loadCalendarData();
  refreshIcons();
});
