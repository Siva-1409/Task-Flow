import { getSafeErrorResponse } from '../config/database.js';
import {
  clearAllNotificationsForUser,
  listUserNotifications,
  markAllNotificationsReadForUser,
  markNotificationReadForUser,
} from '../models/notificationModel.js';
import { parsePositiveInt } from '../utils/validation.js';

export async function getNotifications(req, res) {
  try {
    const limit = Number(req.query.limit) || 40;
    const { items, unreadCount } = await listUserNotifications(req.user.id, limit);
    res.json({
      success: true,
      notifications: items,
      unreadCount,
    });
  } catch (error) {
    console.error('Get notifications error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to load notifications.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function markNotificationRead(req, res) {
  try {
    const notificationId = parsePositiveInt(req.params.id);
    if (!notificationId) {
      res.status(400).json({ success: false, error: 'Invalid notification ID.' });
      return;
    }

    const updated = await markNotificationReadForUser(req.user.id, notificationId);
    if (!updated) {
      res.status(404).json({ success: false, error: 'Notification not found.' });
      return;
    }

    res.json({ success: true, message: 'Notification marked as read.' });
  } catch (error) {
    console.error('Mark notification read error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to update notification.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function markAllNotificationsRead(req, res) {
  try {
    await markAllNotificationsReadForUser(req.user.id);
    res.json({ success: true, message: 'All notifications marked as read.' });
  } catch (error) {
    console.error('Mark all notifications read error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to mark notifications as read.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function clearNotifications(req, res) {
  try {
    await clearAllNotificationsForUser(req.user.id);
    res.json({ success: true, message: 'All notifications cleared.' });
  } catch (error) {
    console.error('Clear notifications error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to clear notifications.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}
