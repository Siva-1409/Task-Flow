/**
 * TaskFlow Shared API Client, Security Helpers, Theme & App Shell
 */

export const TASKFLOW_LOGO_SVG = `
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.2 4.2L19 7" />
    <path d="M5 6.5h6" opacity="0.7" />
  </svg>
`;

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatShortDate(dateInput) {
  if (!dateInput) return 'No due date';
  const raw = String(dateInput).slice(0, 10);
  const parts = raw.split('-');
  if (parts.length !== 3) return raw;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(dt.getTime())) return raw;
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(ts) {
  if (!ts) return '';
  const dt = new Date(ts);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatRelativeTime(ts) {
  if (!ts) return '';
  const dt = new Date(ts);
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return formatShortDate(dt.toISOString());
}

export function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isTaskOverdue(task) {
  if (!task || task.status === 'completed' || !task.dueDate) return false;
  return String(task.dueDate).slice(0, 10) < todayIso();
}

export function formatPriorityLabel(priority) {
  switch (priority) {
    case 'urgent': return 'Urgent';
    case 'high': return 'High';
    case 'medium': return 'Medium';
    case 'low': return 'Low';
    default: return 'Medium';
  }
}

export function formatStatusLabel(status) {
  switch (status) {
    case 'in_progress': return 'In Progress';
    case 'completed': return 'Completed';
    case 'todo':
    default: return 'To Do';
  }
}

export function getInitials(name) {
  if (!name) return 'TF';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/* Theme Persistence */
export function applyTheme(theme) {
  const mode = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.classList.toggle('dark', mode === 'dark');
  try {
    localStorage.setItem('taskflow_theme', mode);
  } catch {
    // Ignore storage restriction
  }
  window.dispatchEvent(new CustomEvent('taskflow:themechange', { detail: { theme: mode } }));
}

export function initSavedTheme() {
  let saved = 'light';
  try {
    saved = localStorage.getItem('taskflow_theme') || 'light';
  } catch {
    saved = 'light';
  }
  applyTheme(saved);
  return saved;
}

export function getCurrentTheme() {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

/* Toast Notifications */
function ensureToastStack() {
  let stack = document.getElementById('toastStack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'toastStack';
    stack.className = 'toast-stack';
    stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
  }
  return stack;
}

export function showToast(message, type = 'info') {
  const stack = ensureToastStack();
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const text = document.createElement('span');
  text.textContent = message;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'icon-btn';
  closeBtn.style.width = '24px';
  closeBtn.style.height = '24px';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => toast.remove());

  toast.appendChild(text);
  toast.appendChild(closeBtn);
  stack.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, 4200);
}

/* Reusable Confirmation Modal (No window.confirm / window.alert) */
export function showConfirmDialog({
  title = 'Confirm action',
  message = 'Are you sure you want to continue?',
  confirmLabel = 'Confirm',
  danger = true,
}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    backdrop.innerHTML = `
      <div class="modal-dialog" style="max-width:420px">
        <div class="modal-header">
          <h3 class="modal-title">${escapeHtml(title)}</h3>
          <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
        </div>
        <div class="modal-body">
          <p style="font-size:14.5px; color:var(--text-secondary)">${escapeHtml(message)}</p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-cancel>Cancel</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;

    const cleanup = (result) => {
      backdrop.remove();
      resolve(result);
    };

    backdrop.querySelector('[data-close]').addEventListener('click', () => cleanup(false));
    backdrop.querySelector('[data-cancel]').addEventListener('click', () => cleanup(false));
    backdrop.querySelector('[data-confirm]').addEventListener('click', () => cleanup(true));
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) cleanup(false);
    });

    document.body.appendChild(backdrop);
  });
}

/* API Fetch Wrapper */
export async function apiFetch(path, options = {}) {
  const headers = {
    'X-Requested-With': 'TaskFlow',
    ...(options.headers || {}),
  };

  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  let response;
  try {
    response = await fetch(path, {
      credentials: 'include',
      ...options,
      headers,
      body:
        options.body && typeof options.body !== 'string' && !(options.body instanceof FormData)
          ? JSON.stringify(options.body)
          : options.body,
    });
  } catch {
    throw new Error('Network error. Please check your connection and try again.');
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const err = new Error(data?.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

/* Authenticated App Shell Builder */
export async function initAppShell({ activeNav, pageTitle }) {
  initSavedTheme();

  let user;
  try {
    const res = await apiFetch('/api/auth/me');
    user = res.user;
  } catch {
    window.location.replace('/login.html');
    return null;
  }

  if (user.themePreference) {
    applyTheme(user.themePreference);
  }

  // Restore desktop sidebar collapsed state
  try {
    if (localStorage.getItem('taskflow_sidebar_collapsed') === '1') {
      document.body.classList.add('sidebar-collapsed');
    }
  } catch {
    // ignore
  }

  const sidebarMount = document.getElementById('appSidebar');
  const topbarMount = document.getElementById('appTopbar');

  if (sidebarMount) {
    sidebarMount.innerHTML = `
      <div class="sidebar-top">
        <div class="sidebar-brand-row">
          <a href="/dashboard.html" class="brand-link">
            <span class="brand-mark">${TASKFLOW_LOGO_SVG}</span>
            <span class="sidebar-brand-text">TaskFlow</span>
          </a>
          <button type="button" class="icon-btn desktop-collapse-btn" id="sidebarCollapseBtn" aria-label="Collapse sidebar" title="Toggle sidebar">
            <i data-lucide="panel-left-close"></i>
          </button>
        </div>
        <nav class="sidebar-nav" aria-label="Primary navigation">
          <a href="/dashboard.html" class="nav-item ${activeNav === 'dashboard' ? 'active' : ''}">
            <i data-lucide="layout-dashboard"></i>
            <span class="nav-label">Dashboard</span>
          </a>
          <a href="/tasks.html" class="nav-item ${activeNav === 'tasks' ? 'active' : ''}">
            <i data-lucide="check-square"></i>
            <span class="nav-label">My Tasks</span>
          </a>
          <a href="/calendar.html" class="nav-item ${activeNav === 'calendar' ? 'active' : ''}">
            <i data-lucide="calendar-days"></i>
            <span class="nav-label">Calendar</span>
          </a>
          <a href="/categories.html" class="nav-item ${activeNav === 'categories' ? 'active' : ''}">
            <i data-lucide="folder-kanban"></i>
            <span class="nav-label">Categories</span>
          </a>
          <a href="/analytics.html" class="nav-item ${activeNav === 'analytics' ? 'active' : ''}">
            <i data-lucide="bar-chart-3"></i>
            <span class="nav-label">Analytics</span>
          </a>
        </nav>
      </div>
      <div class="sidebar-bottom">
        <a href="/settings.html" class="nav-item ${activeNav === 'settings' ? 'active' : ''}">
          <i data-lucide="settings"></i>
          <span class="nav-label">Settings</span>
        </a>
        <a href="/profile.html" class="nav-item ${activeNav === 'profile' ? 'active' : ''}">
          <i data-lucide="user-circle"></i>
          <span class="nav-label">Profile</span>
        </a>
        <button type="button" class="nav-item nav-item-logout" id="sidebarLogoutBtn">
          <i data-lucide="log-out"></i>
          <span class="nav-label">Logout</span>
        </button>
      </div>
    `;
  }

  if (topbarMount) {
    topbarMount.innerHTML = `
      <div class="topbar-left">
        <button type="button" class="icon-btn mobile-menu-btn" id="mobileMenuBtn" aria-label="Open menu">
          <i data-lucide="menu"></i>
        </button>
        <h1 class="page-heading">${escapeHtml(pageTitle)}</h1>
      </div>
      <div class="topbar-right">
        <form class="topbar-search" id="globalSearchForm" role="search">
          <i data-lucide="search" class="topbar-search-icon"></i>
          <input type="search" id="globalSearchInput" placeholder="Search tasks..." aria-label="Search tasks" />
        </form>

        <div class="popover-anchor">
          <button type="button" class="icon-btn" id="notifToggleBtn" aria-label="Notifications" aria-expanded="false">
            <i data-lucide="bell"></i>
            <span class="notif-badge hidden" id="notifBadge">0</span>
          </button>
          <div class="popover-panel" id="notifPopover" role="region" aria-label="Notifications">
            <div class="popover-header">
              <h3>Notifications</h3>
              <div class="popover-actions">
                <button type="button" class="popover-link" id="notifMarkAllBtn">Mark all read</button>
                <button type="button" class="popover-link" id="notifClearBtn">Clear</button>
              </div>
            </div>
            <div class="notif-list" id="notifList">
              <div class="empty-state" style="padding:24px 16px"><p>Loading notifications...</p></div>
            </div>
          </div>
        </div>

        <button type="button" class="icon-btn" id="themeToggleBtn" aria-label="Toggle theme" title="Switch Light/Dark theme">
          <i data-lucide="${getCurrentTheme() === 'dark' ? 'sun' : 'moon'}" id="themeToggleIcon"></i>
        </button>

        <div class="popover-anchor">
          <button type="button" class="profile-trigger" id="profileMenuBtn" aria-expanded="false">
            <span class="avatar-initials" id="topbarAvatar">${escapeHtml(getInitials(user.fullName))}</span>
            <span class="profile-name-short" id="topbarUserName">${escapeHtml(user.fullName)}</span>
            <i data-lucide="chevron-down" style="width:14px;height:14px;color:var(--text-muted)"></i>
          </button>
          <div class="popover-panel profile-menu-panel" id="profileMenuPopover">
            <div class="profile-menu-meta">
              <strong id="menuUserName">${escapeHtml(user.fullName)}</strong>
              <span id="menuUserEmail">${escapeHtml(user.email)}</span>
            </div>
            <a href="/profile.html" class="nav-item">
              <i data-lucide="user"></i>
              <span>Profile</span>
            </a>
            <a href="/settings.html" class="nav-item">
              <i data-lucide="settings"></i>
              <span>Settings</span>
            </a>
            <button type="button" class="nav-item nav-item-logout" id="menuLogoutBtn">
              <i data-lucide="log-out"></i>
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // Wire Sidebar Collapse & Mobile Drawer
  const backdrop = document.getElementById('sidebarBackdrop');
  document.getElementById('sidebarCollapseBtn')?.addEventListener('click', () => {
    document.body.classList.toggle('sidebar-collapsed');
    try {
      localStorage.setItem(
        'taskflow_sidebar_collapsed',
        document.body.classList.contains('sidebar-collapsed') ? '1' : '0',
      );
    } catch {
      // ignore
    }
  });

  document.getElementById('mobileMenuBtn')?.addEventListener('click', () => {
    document.body.classList.toggle('sidebar-mobile-open');
  });

  backdrop?.addEventListener('click', () => {
    document.body.classList.remove('sidebar-mobile-open');
  });

  // Wire Global Search
  document.getElementById('globalSearchForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = document.getElementById('globalSearchInput')?.value.trim() || '';
    if (window.location.pathname.includes('tasks')) {
      const taskSearch = document.getElementById('filterSearchInput');
      if (taskSearch) {
        taskSearch.value = q;
        taskSearch.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
    }
    window.location.href = q ? `/tasks.html?search=${encodeURIComponent(q)}` : '/tasks.html';
  });

  // Wire Theme Toggle (persists to DB + localStorage)
  document.getElementById('themeToggleBtn')?.addEventListener('click', async () => {
    const next = getCurrentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.innerHTML = `<i data-lucide="${next === 'dark' ? 'sun' : 'moon'}"></i>`;
      refreshIcons();
    }
    try {
      await apiFetch('/api/profile', {
        method: 'PUT',
        body: { theme_preference: next },
      });
    } catch {
      // Local preference is still applied
    }
  });

  // Wire Profile Menu Popover
  const profileBtn = document.getElementById('profileMenuBtn');
  const profilePopover = document.getElementById('profileMenuPopover');
  profileBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('notifPopover')?.classList.remove('open');
    const isOpen = profilePopover?.classList.toggle('open');
    profileBtn.setAttribute('aria-expanded', String(Boolean(isOpen)));
  });

  document.addEventListener('click', (e) => {
    if (profilePopover && !profilePopover.contains(e.target) && !profileBtn?.contains(e.target)) {
      profilePopover.classList.remove('open');
      profileBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  // Wire Logout buttons
  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed to login even on network hiccup
    }
    window.location.replace('/login.html');
  };

  document.getElementById('sidebarLogoutBtn')?.addEventListener('click', handleLogout);
  document.getElementById('menuLogoutBtn')?.addEventListener('click', handleLogout);

  refreshIcons();

  // Initialize Notifications
  const { initNotifications } = await import('/js/notifications.js');
  initNotifications();

  document.body.classList.remove('auth-checking');
  document.body.classList.add('auth-ready');

  return user;
}
