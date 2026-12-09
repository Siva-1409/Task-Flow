/**
 * TaskFlow Task Management Controller (CRUD, Search, Filter, Sort, List & Grid Views)
 */
import {
  apiFetch,
  escapeHtml,
  formatShortDate,
  formatDateTime,
  formatPriorityLabel,
  formatStatusLabel,
  isTaskOverdue,
  initAppShell,
  showToast,
  showConfirmDialog,
  refreshIcons,
} from '/js/api.js';
import { loadNotifications } from '/js/notifications.js';

let tasksState = [];
let categoriesState = [];
let viewMode = 'list'; // 'list' | 'grid'
let editingTaskId = null;
let viewingTaskId = null;

const filters = {
  search: '',
  status: 'all',
  priority: 'all',
  categoryId: 'all',
  sort: 'newest',
};

let searchDebounceTimer = null;

function buildQueryString() {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.priority && filters.priority !== 'all') params.set('priority', filters.priority);
  if (filters.categoryId && filters.categoryId !== 'all') params.set('category_id', filters.categoryId);
  if (filters.sort) params.set('sort', filters.sort);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function populateCategorySelects() {
  const filterSel = document.getElementById('filterCategorySelect');
  const formSel = document.getElementById('taskCategory');

  if (filterSel) {
    const current = filters.categoryId;
    filterSel.innerHTML =
      `<option value="all">All Categories</option>` +
      categoriesState
        .map((c) => `<option value="${c.id}">${escapeHtml(c.categoryName)}</option>`)
        .join('');
    filterSel.value = current;
  }

  if (formSel) {
    formSel.innerHTML =
      `<option value="">No Category</option>` +
      categoriesState
        .map((c) => `<option value="${c.id}">${escapeHtml(c.categoryName)}</option>`)
        .join('');
  }
}

function renderTasks() {
  const container = document.getElementById('tasksContainer');
  const countLabel = document.getElementById('taskResultCount');
  if (!container) return;

  if (countLabel) {
    countLabel.textContent = `${tasksState.length} ${tasksState.length === 1 ? 'task' : 'tasks'}`;
  }

  if (tasksState.length === 0) {
    const hasFilters =
      filters.search ||
      filters.status !== 'all' ||
      filters.priority !== 'all' ||
      filters.categoryId !== 'all';

    container.innerHTML = `
      <div class="surface empty-state">
        <div class="empty-state-icon"><i data-lucide="clipboard-list"></i></div>
        <h3>${hasFilters ? 'No tasks match your filters' : 'No tasks yet'}</h3>
        <p>${
          hasFilters
            ? 'Try adjusting your search or clearing the active filters.'
            : 'Create your first task to start organizing deadlines and tracking completion.'
        }</p>
        ${
          hasFilters
            ? `<button type="button" class="btn btn-secondary" id="emptyClearBtn">Clear Filters</button>`
            : `<button type="button" class="btn btn-primary" id="emptyCreateBtn">Create Task</button>`
        }
      </div>
    `;
    document.getElementById('emptyClearBtn')?.addEventListener('click', clearAllFilters);
    document.getElementById('emptyCreateBtn')?.addEventListener('click', () => openTaskModal(null));
    refreshIcons();
    return;
  }

  if (viewMode === 'grid') {
    container.innerHTML = `
      <div class="task-grid">
        ${tasksState
          .map((t) => {
            const done = t.status === 'completed';
            const overdue = isTaskOverdue(t);
            return `
              <article class="task-card" data-task-id="${t.id}">
                <div>
                  <div class="task-card-top">
                    <button type="button" class="task-check-btn ${done ? 'completed' : ''}" data-toggle-done="${t.id}" aria-label="${done ? 'Mark incomplete' : 'Mark completed'}">
                      ${done ? '<i data-lucide="check" style="width:13px;height:13px"></i>' : ''}
                    </button>
                    <div style="min-width:0;flex:1">
                      <button type="button" class="task-title-btn ${done ? 'completed' : ''}" data-view-task="${t.id}">
                        ${escapeHtml(t.title)}
                      </button>
                      ${
                        t.description
                          ? `<p class="task-card-desc">${escapeHtml(t.description)}</p>`
                          : ''
                      }
                    </div>
                  </div>
                </div>

                <div>
                  <div class="meta-line" style="margin-bottom:10px">
                    <span class="priority-text priority-${escapeHtml(t.priority)}">${escapeHtml(formatPriorityLabel(t.priority))}</span>
                    <span class="meta-sep">·</span>
                    <span class="status-text status-${escapeHtml(t.status)}">${escapeHtml(formatStatusLabel(t.status))}</span>
                    ${
                      t.categoryName
                        ? `<span class="meta-sep">·</span>
                           <span style="display:inline-flex;align-items:center;gap:5px">
                             <span class="category-swatch" style="background:${escapeHtml(t.categoryColor || '#64748B')}"></span>
                             ${escapeHtml(t.categoryName)}
                           </span>`
                        : ''
                    }
                  </div>
                  <div class="task-card-footer">
                    <span class="mono-num ${overdue ? 'status-overdue' : ''}" style="font-size:12px">
                      ${overdue ? 'Overdue · ' : ''}${escapeHtml(formatShortDate(t.dueDate))}
                    </span>
                    <div class="row-actions">
                      <button type="button" class="icon-btn" style="width:32px;height:32px" data-edit-task="${t.id}" title="Edit task" aria-label="Edit task">
                        <i data-lucide="pencil" style="width:15px;height:15px"></i>
                      </button>
                      <button type="button" class="icon-btn" style="width:32px;height:32px;color:var(--danger)" data-delete-task="${t.id}" title="Delete task" aria-label="Delete task">
                        <i data-lucide="trash-2" style="width:15px;height:15px"></i>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  } else {
    container.innerHTML = `
      <div class="task-table-wrap">
        <table class="task-table">
          <thead>
            <tr>
              <th style="width:42px"></th>
              <th>Task</th>
              <th>Category</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Due Date</th>
              <th style="text-align:right">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${tasksState
              .map((t) => {
                const done = t.status === 'completed';
                const overdue = isTaskOverdue(t);
                return `
                  <tr data-task-id="${t.id}">
                    <td>
                      <button type="button" class="task-check-btn ${done ? 'completed' : ''}" data-toggle-done="${t.id}" aria-label="${done ? 'Mark incomplete' : 'Mark completed'}">
                        ${done ? '<i data-lucide="check" style="width:13px;height:13px"></i>' : ''}
                      </button>
                    </td>
                    <td>
                      <button type="button" class="task-title-btn ${done ? 'completed' : ''}" data-view-task="${t.id}">
                        ${escapeHtml(t.title)}
                      </button>
                      ${
                        t.description
                          ? `<div class="task-desc-snippet">${escapeHtml(t.description)}</div>`
                          : ''
                      }
                    </td>
                    <td>
                      ${
                        t.categoryName
                          ? `<span style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap">
                               <span class="category-swatch" style="background:${escapeHtml(t.categoryColor || '#64748B')}"></span>
                               ${escapeHtml(t.categoryName)}
                             </span>`
                          : `<span style="color:var(--text-muted)">—</span>`
                      }
                    </td>
                    <td>
                      <span class="priority-text priority-${escapeHtml(t.priority)}">${escapeHtml(formatPriorityLabel(t.priority))}</span>
                    </td>
                    <td>
                      <span class="status-text status-${escapeHtml(t.status)}">${escapeHtml(formatStatusLabel(t.status))}</span>
                    </td>
                    <td class="mono-num ${overdue ? 'status-overdue' : ''}" style="font-size:12.5px;white-space:nowrap">
                      ${overdue ? 'Overdue · ' : ''}${escapeHtml(formatShortDate(t.dueDate))}
                    </td>
                    <td style="text-align:right">
                      <div class="row-actions">
                        <button type="button" class="icon-btn" style="width:32px;height:32px" data-view-task="${t.id}" title="View details" aria-label="View details">
                          <i data-lucide="eye" style="width:15px;height:15px"></i>
                        </button>
                        <button type="button" class="icon-btn" style="width:32px;height:32px" data-edit-task="${t.id}" title="Edit task" aria-label="Edit task">
                          <i data-lucide="pencil" style="width:15px;height:15px"></i>
                        </button>
                        <button type="button" class="icon-btn" style="width:32px;height:32px;color:var(--danger)" data-delete-task="${t.id}" title="Delete task" aria-label="Delete task">
                          <i data-lucide="trash-2" style="width:15px;height:15px"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // Bind task actions
  container.querySelectorAll('[data-toggle-done]').forEach((btn) => {
    btn.addEventListener('click', () => toggleTaskDone(Number(btn.getAttribute('data-toggle-done'))));
  });
  container.querySelectorAll('[data-view-task]').forEach((btn) => {
    btn.addEventListener('click', () => openViewModal(Number(btn.getAttribute('data-view-task'))));
  });
  container.querySelectorAll('[data-edit-task]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const task = tasksState.find((x) => x.id === Number(btn.getAttribute('data-edit-task')));
      if (task) openTaskModal(task);
    });
  });
  container.querySelectorAll('[data-delete-task]').forEach((btn) => {
    btn.addEventListener('click', () => confirmDeleteTask(Number(btn.getAttribute('data-delete-task'))));
  });

  refreshIcons();
}

async function loadTasks() {
  const container = document.getElementById('tasksContainer');
  if (container && tasksState.length === 0) {
    container.innerHTML = `<div class="surface surface-pad"><div class="skeleton" style="height:200px"></div></div>`;
  }
  try {
    const res = await apiFetch(`/api/tasks${buildQueryString()}`);
    tasksState = res.tasks || [];
    renderTasks();
  } catch (err) {
    if (container) {
      container.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message || 'Could not load tasks.')}</div>`;
    }
  }
}

async function toggleTaskDone(taskId) {
  const task = tasksState.find((t) => t.id === taskId);
  if (!task) return;
  const nextStatus = task.status === 'completed' ? 'todo' : 'completed';
  try {
    await apiFetch(`/api/tasks/${taskId}/status`, {
      method: 'PATCH',
      body: { status: nextStatus },
    });
    showToast(
      nextStatus === 'completed' ? 'Task marked as completed.' : 'Task reopened.',
      'success',
    );
    await loadTasks();
    loadNotifications();
  } catch (err) {
    showToast(err.message || 'Could not update task status.', 'error');
  }
}

async function confirmDeleteTask(taskId) {
  const task = tasksState.find((t) => t.id === taskId);
  const confirmed = await showConfirmDialog({
    title: 'Delete task',
    message: `Are you sure you want to permanently delete "${task?.title || 'this task'}"? This cannot be undone.`,
    confirmLabel: 'Delete Task',
    danger: true,
  });
  if (!confirmed) return;

  try {
    await apiFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
    document.getElementById('viewTaskModal')?.classList.remove('open');
    showToast('Task deleted.', 'success');
    await loadTasks();
    loadNotifications();
  } catch (err) {
    showToast(err.message || 'Failed to delete task.', 'error');
  }
}

function openTaskModal(task) {
  editingTaskId = task ? task.id : null;
  const modal = document.getElementById('taskFormModal');
  const titleEl = document.getElementById('taskFormModalTitle');
  const saveBtn = document.getElementById('taskSaveBtn');
  const alertEl = document.getElementById('taskFormAlert');

  if (alertEl) alertEl.style.display = 'none';
  if (titleEl) titleEl.textContent = task ? 'Edit Task' : 'Create New Task';
  if (saveBtn) saveBtn.textContent = task ? 'Save Changes' : 'Create Task';

  document.getElementById('taskTitle').value = task?.title || '';
  document.getElementById('taskDescription').value = task?.description || '';
  document.getElementById('taskCategory').value = task?.categoryId ? String(task.categoryId) : '';
  document.getElementById('taskPriority').value = task?.priority || 'medium';
  document.getElementById('taskStatus').value = task?.status || 'todo';
  document.getElementById('taskStartDate').value = task?.startDate ? String(task.startDate).slice(0, 10) : '';
  document.getElementById('taskDueDate').value = task?.dueDate ? String(task.dueDate).slice(0, 10) : '';

  modal?.classList.add('open');
}

function openViewModal(taskId) {
  const task = tasksState.find((t) => t.id === taskId);
  if (!task) return;
  viewingTaskId = taskId;

  const modal = document.getElementById('viewTaskModal');
  const overdue = isTaskOverdue(task);

  document.getElementById('viewTaskTitle').textContent = task.title;
  document.getElementById('viewTaskDesc').textContent =
    task.description || 'No description provided.';
  document.getElementById('viewTaskCategory').textContent =
    task.categoryName || 'Uncategorized';
  const prioritySelect = document.getElementById('viewTaskPrioritySelect');
  const statusSelect = document.getElementById('viewTaskStatusSelect');
  if (prioritySelect) prioritySelect.value = task.priority || 'medium';
  if (statusSelect) statusSelect.value = task.status || 'todo';
  document.getElementById('viewTaskCreated').textContent = formatDateTime(task.createdAt);
  document.getElementById('viewTaskStart').textContent = task.startDate
    ? formatShortDate(task.startDate)
    : 'Not set';
  document.getElementById('viewTaskDue').textContent = task.dueDate
    ? `${overdue ? 'Overdue · ' : ''}${formatShortDate(task.dueDate)}`
    : 'No due date';
  document.getElementById('viewTaskDue').className = `mono-num ${overdue ? 'status-overdue' : ''}`;

  const completeBtn = document.getElementById('viewCompleteBtn');
  if (completeBtn) {
    completeBtn.textContent =
      task.status === 'completed' ? 'Mark Incomplete' : 'Mark Completed';
  }

  modal?.classList.add('open');
}

function clearAllFilters() {
  filters.search = '';
  filters.status = 'all';
  filters.priority = 'all';
  filters.categoryId = 'all';
  filters.sort = 'newest';

  document.getElementById('filterSearchInput').value = '';
  document.getElementById('filterPrioritySelect').value = 'all';
  document.getElementById('filterCategorySelect').value = 'all';
  document.getElementById('filterSortSelect').value = 'newest';
  document.querySelectorAll('[data-status-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-status-tab') === 'all');
  });

  window.history.replaceState({}, '', '/tasks.html');
  loadTasks();
}

function wireControls() {
  // Status filter tabs
  document.querySelectorAll('[data-status-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filters.status = btn.getAttribute('data-status-tab');
      document.querySelectorAll('[data-status-tab]').forEach((b) =>
        b.classList.toggle('active', b === btn),
      );
      loadTasks();
    });
  });

  // Search input
  document.getElementById('filterSearchInput')?.addEventListener('input', (e) => {
    filters.search = e.target.value.trim();
    window.clearTimeout(searchDebounceTimer);
    searchDebounceTimer = window.setTimeout(() => loadTasks(), 220);
  });

  // Priority, Category, Sort dropdowns
  document.getElementById('filterPrioritySelect')?.addEventListener('change', (e) => {
    filters.priority = e.target.value;
    loadTasks();
  });
  document.getElementById('filterCategorySelect')?.addEventListener('change', (e) => {
    filters.categoryId = e.target.value;
    loadTasks();
  });
  document.getElementById('filterSortSelect')?.addEventListener('change', (e) => {
    filters.sort = e.target.value;
    loadTasks();
  });

  // Clear filters button
  document.getElementById('clearFiltersBtn')?.addEventListener('click', clearAllFilters);

  // View mode toggle (List / Grid)
  document.querySelectorAll('[data-view-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewMode = btn.getAttribute('data-view-mode');
      document.querySelectorAll('[data-view-mode]').forEach((b) =>
        b.classList.toggle('active', b === btn),
      );
      renderTasks();
    });
  });

  // New Task button
  document.getElementById('newTaskBtn')?.addEventListener('click', () => openTaskModal(null));

  // Modal close handlers
  const formModal = document.getElementById('taskFormModal');
  formModal?.querySelectorAll('[data-close-modal]').forEach((b) =>
    b.addEventListener('click', () => formModal.classList.remove('open')),
  );
  formModal?.addEventListener('click', (e) => {
    if (e.target === formModal) formModal.classList.remove('open');
  });

  const viewModal = document.getElementById('viewTaskModal');
  viewModal?.querySelectorAll('[data-close-modal]').forEach((b) =>
    b.addEventListener('click', () => viewModal.classList.remove('open')),
  );
  viewModal?.addEventListener('click', (e) => {
    if (e.target === viewModal) viewModal.classList.remove('open');
  });

  // View modal action buttons & quick priority/status updates
  document.getElementById('viewTaskPrioritySelect')?.addEventListener('change', async (e) => {
    if (!viewingTaskId) return;
    const priority = e.target.value;
    try {
      await apiFetch(`/api/tasks/${viewingTaskId}/priority`, {
        method: 'PATCH',
        body: { priority },
      });
      showToast('Task priority updated.', 'success');
      await loadTasks();
    } catch (err) {
      showToast(err.message || 'Could not update priority.', 'error');
    }
  });

  document.getElementById('viewTaskStatusSelect')?.addEventListener('change', async (e) => {
    if (!viewingTaskId) return;
    const status = e.target.value;
    try {
      await apiFetch(`/api/tasks/${viewingTaskId}/status`, {
        method: 'PATCH',
        body: { status },
      });
      const completeBtn = document.getElementById('viewCompleteBtn');
      if (completeBtn) {
        completeBtn.textContent = status === 'completed' ? 'Mark Incomplete' : 'Mark Completed';
      }
      showToast('Task status updated.', 'success');
      await loadTasks();
      loadNotifications();
    } catch (err) {
      showToast(err.message || 'Could not update status.', 'error');
    }
  });

  document.getElementById('viewEditBtn')?.addEventListener('click', () => {
    const task = tasksState.find((t) => t.id === viewingTaskId);
    viewModal?.classList.remove('open');
    if (task) openTaskModal(task);
  });
  document.getElementById('viewDeleteBtn')?.addEventListener('click', () => {
    if (viewingTaskId) confirmDeleteTask(viewingTaskId);
  });
  document.getElementById('viewCompleteBtn')?.addEventListener('click', async () => {
    if (viewingTaskId) {
      await toggleTaskDone(viewingTaskId);
      viewModal?.classList.remove('open');
    }
  });

  // Task create / edit form submission
  document.getElementById('taskForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('taskFormAlert');
    const saveBtn = document.getElementById('taskSaveBtn');
    if (alertEl) alertEl.style.display = 'none';

    const title = document.getElementById('taskTitle').value.trim();
    const description = document.getElementById('taskDescription').value.trim();
    const categoryVal = document.getElementById('taskCategory').value;
    const priority = document.getElementById('taskPriority').value;
    const status = document.getElementById('taskStatus').value;
    const startDate = document.getElementById('taskStartDate').value;
    const dueDate = document.getElementById('taskDueDate').value;

    if (!title) {
      alertEl.className = 'alert alert-error';
      alertEl.textContent = 'Task title is required.';
      alertEl.style.display = 'block';
      return;
    }

    if (startDate && dueDate && startDate > dueDate) {
      alertEl.className = 'alert alert-error';
      alertEl.textContent = 'Due date cannot be earlier than start date.';
      alertEl.style.display = 'block';
      return;
    }

    saveBtn.disabled = true;
    const originalLabel = saveBtn.textContent;
    saveBtn.textContent = 'Saving...';

    const payload = {
      title,
      description,
      category_id: categoryVal ? Number(categoryVal) : null,
      priority,
      status,
      start_date: startDate || null,
      due_date: dueDate || null,
    };

    try {
      if (editingTaskId) {
        await apiFetch(`/api/tasks/${editingTaskId}`, { method: 'PUT', body: payload });
        showToast('Task updated successfully.', 'success');
      } else {
        await apiFetch('/api/tasks', { method: 'POST', body: payload });
        showToast('Task created successfully.', 'success');
      }
      formModal.classList.remove('open');
      await loadTasks();
      loadNotifications();
    } catch (err) {
      alertEl.className = 'alert alert-error';
      alertEl.textContent = err.message || 'Could not save task.';
      alertEl.style.display = 'block';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = originalLabel;
    }
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initAppShell({ activeNav: 'tasks', pageTitle: 'My Tasks' });
  if (!user) return;

  // Read URL params (from Global Search or Categories page)
  const params = new URLSearchParams(window.location.search);
  if (params.get('search')) {
    filters.search = params.get('search');
    document.getElementById('filterSearchInput').value = filters.search;
  }
  if (params.get('category_id')) {
    filters.categoryId = params.get('category_id');
  }
  if (params.get('status')) {
    filters.status = params.get('status');
    document.querySelectorAll('[data-status-tab]').forEach((b) =>
      b.classList.toggle('active', b.getAttribute('data-status-tab') === filters.status),
    );
  }

  wireControls();

  try {
    const catRes = await apiFetch('/api/categories');
    categoriesState = catRes.categories || [];
    populateCategorySelects();
  } catch {
    categoriesState = [];
  }

  await loadTasks();
});
