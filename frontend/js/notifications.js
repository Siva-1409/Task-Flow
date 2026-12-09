/**
 * TaskFlow In-App Notifications Controller
 */
import { apiFetch, escapeHtml, formatRelativeTime, showToast, refreshIcons } from '/js/api.js';

let notificationsCache = [];

function renderNotifications(items, unreadCount) {
  const badge = document.getElementById('notifBadge');
  const list = document.getElementById('notifList');

  if (badge) {
    if (unreadCount > 0) {
      badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
      badge.classList.remove('hidden');
    } else {
      badge.textContent = '0';
      badge.classList.add('hidden');
    }
  }

  if (!list) return;

  if (!items || items.length === 0) {
    list.innerHTML = `
      <div class="empty-state" style="padding:28px 16px">
        <p style="margin:0; font-size:13.5px">No notifications yet. Deadlines and task updates will appear here.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = items
    .map((n) => {
      const typeLabel =
        n.notificationType === 'overdue'
          ? 'Overdue'
          : n.notificationType === 'deadline'
            ? 'Deadline'
            : n.notificationType === 'completed'
              ? 'Completed'
              : n.notificationType === 'created'
                ? 'Created'
                : 'Update';

      const typeClass =
        n.notificationType === 'overdue'
          ? 'priority-urgent'
          : n.notificationType === 'deadline'
            ? 'priority-high'
            : n.notificationType === 'completed'
              ? 'status-completed'
              : 'priority-medium';

      return `
        <div class="notif-item ${n.isRead ? '' : 'unread'}" data-notif-id="${n.id}">
          <div style="min-width:0; flex:1">
            <div class="notif-msg">${escapeHtml(n.message)}</div>
            <div class="meta-line" style="font-size:11.5px">
              <span class="${typeClass}">${typeLabel}</span>
              <span class="meta-sep">·</span>
              <span class="notif-time">${escapeHtml(formatRelativeTime(n.createdAt))}</span>
            </div>
          </div>
          ${
            n.isRead
              ? ''
              : `<button type="button" class="popover-link" data-mark-read="${n.id}" title="Mark as read">Read</button>`
          }
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('[data-mark-read]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-mark-read');
      try {
        await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
        await loadNotifications();
      } catch (err) {
        showToast(err.message || 'Could not update notification.', 'error');
      }
    });
  });

  refreshIcons();
}

export async function loadNotifications() {
  try {
    const res = await apiFetch('/api/notifications');
    notificationsCache = res.notifications || [];
    renderNotifications(notificationsCache, res.unreadCount || 0);
  } catch {
    const list = document.getElementById('notifList');
    if (list) {
      list.innerHTML = `<div class="empty-state" style="padding:24px 16px"><p>Could not load notifications.</p></div>`;
    }
  }
}

export function initNotifications() {
  const toggleBtn = document.getElementById('notifToggleBtn');
  const popover = document.getElementById('notifPopover');
  const markAllBtn = document.getElementById('notifMarkAllBtn');
  const clearBtn = document.getElementById('notifClearBtn');

  toggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('profileMenuPopover')?.classList.remove('open');
    const isOpen = popover?.classList.toggle('open');
    toggleBtn.setAttribute('aria-expanded', String(Boolean(isOpen)));
    if (isOpen) loadNotifications();
  });

  document.addEventListener('click', (e) => {
    if (popover && !popover.contains(e.target) && !toggleBtn?.contains(e.target)) {
      popover.classList.remove('open');
      toggleBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  markAllBtn?.addEventListener('click', async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'PATCH' });
      await loadNotifications();
      showToast('All notifications marked as read.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not mark notifications as read.', 'error');
    }
  });

  clearBtn?.addEventListener('click', async () => {
    try {
      await apiFetch('/api/notifications', { method: 'DELETE' });
      await loadNotifications();
      showToast('Notifications cleared.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not clear notifications.', 'error');
    }
  });

  loadNotifications();
}
