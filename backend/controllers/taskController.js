import { getSafeErrorResponse } from '../config/database.js';
import { findCategoryByIdForUser } from '../models/categoryModel.js';
import {
  createTaskForUser,
  deleteTaskForUser,
  getTaskByIdForUser,
  listUserTasks,
  updateTaskForUser,
  updateTaskPriorityForUser,
  updateTaskStatusForUser,
} from '../models/taskModel.js';
import {
  cleanText,
  isValidDateString,
  isValidPriority,
  isValidStatus,
  parsePositiveInt,
} from '../utils/validation.js';

async function validateTaskPayload(userId, body) {
  const title = cleanText(body?.title, 200);
  if (!title) {
    return { error: 'Task title is required.' };
  }

  const description = cleanText(body?.description ?? '', 4000);
  const priority = body?.priority ?? 'medium';
  const status = body?.status ?? 'todo';

  if (!isValidPriority(priority)) {
    return { error: 'Invalid priority value. Use low, medium, high, or urgent.' };
  }

  if (!isValidStatus(status)) {
    return { error: 'Invalid status value. Use todo, in_progress, or completed.' };
  }

  const rawCategoryId = body?.category_id ?? body?.categoryId;
  let categoryId = null;
  if (rawCategoryId !== undefined && rawCategoryId !== null && rawCategoryId !== '') {
    const parsedCat = parsePositiveInt(rawCategoryId);
    if (!parsedCat) {
      return { error: 'Invalid category selection.' };
    }
    const ownedCat = await findCategoryByIdForUser(userId, parsedCat);
    if (!ownedCat) {
      return { error: 'Selected category does not exist.' };
    }
    categoryId = parsedCat;
  }

  const rawStartDate = body?.start_date ?? body?.startDate;
  const rawDueDate = body?.due_date ?? body?.dueDate;
  const startDate =
    rawStartDate !== undefined && rawStartDate !== null && String(rawStartDate).trim() !== ''
      ? String(rawStartDate).trim()
      : null;
  const dueDate =
    rawDueDate !== undefined && rawDueDate !== null && String(rawDueDate).trim() !== ''
      ? String(rawDueDate).trim()
      : null;

  if (startDate && !isValidDateString(startDate)) {
    return { error: 'Start date must be a valid YYYY-MM-DD date.' };
  }
  if (dueDate && !isValidDateString(dueDate)) {
    return { error: 'Due date must be a valid YYYY-MM-DD date.' };
  }
  if (startDate && dueDate && startDate > dueDate) {
    return { error: 'Start date cannot be later than due date.' };
  }

  return {
    data: {
      title,
      description,
      categoryId,
      priority,
      status,
      startDate,
      dueDate,
    },
  };
}

export async function getTasks(req, res) {
  try {
    const categoryId = parsePositiveInt(req.query.category_id ?? req.query.categoryId);
    const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
    const priorityParam = typeof req.query.priority === 'string' ? req.query.priority : undefined;

    const filters = {
      search: typeof req.query.search === 'string' ? req.query.search.slice(0, 120) : undefined,
      status:
        statusParam && (statusParam === 'all' || statusParam === 'overdue' || isValidStatus(statusParam))
          ? statusParam
          : undefined,
      priority:
        priorityParam && (priorityParam === 'all' || isValidPriority(priorityParam))
          ? priorityParam
          : undefined,
      categoryId: categoryId || undefined,
      overdue: req.query.overdue === 'true' || req.query.overdue === '1',
      month: typeof req.query.month === 'string' ? req.query.month : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : 'newest',
    };

    const tasks = await listUserTasks(req.user.id, filters);
    res.json({ success: true, tasks });
  } catch (error) {
    console.error('Get tasks error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to fetch tasks.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function getTaskById(req, res) {
  try {
    const taskId = parsePositiveInt(req.params.id);
    if (!taskId) {
      res.status(400).json({ success: false, error: 'Invalid task ID.' });
      return;
    }

    const task = await getTaskByIdForUser(req.user.id, taskId);
    if (!task) {
      res.status(404).json({ success: false, error: 'Task not found.' });
      return;
    }

    res.json({ success: true, task });
  } catch (error) {
    console.error('Get task by ID error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to fetch task.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function createTask(req, res) {
  try {
    const validated = await validateTaskPayload(req.user.id, req.body);
    if (validated.error) {
      res.status(400).json({ success: false, error: validated.error });
      return;
    }

    const task = await createTaskForUser(req.user.id, validated.data);
    res.status(201).json({ success: true, task });
  } catch (error) {
    console.error('Create task error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to create task.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function updateTask(req, res) {
  try {
    const taskId = parsePositiveInt(req.params.id);
    if (!taskId) {
      res.status(400).json({ success: false, error: 'Invalid task ID.' });
      return;
    }

    const validated = await validateTaskPayload(req.user.id, req.body);
    if (validated.error) {
      res.status(400).json({ success: false, error: validated.error });
      return;
    }

    const task = await updateTaskForUser(req.user.id, taskId, validated.data);
    if (!task) {
      res.status(404).json({ success: false, error: 'Task not found.' });
      return;
    }

    res.json({ success: true, task });
  } catch (error) {
    console.error('Update task error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to update task.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function patchTaskStatus(req, res) {
  try {
    const taskId = parsePositiveInt(req.params.id);
    const status = req.body?.status;

    if (!taskId) {
      res.status(400).json({ success: false, error: 'Invalid task ID.' });
      return;
    }
    if (!isValidStatus(status)) {
      res.status(400).json({
        success: false,
        error: 'Invalid status. Must be todo, in_progress, or completed.',
      });
      return;
    }

    const task = await updateTaskStatusForUser(req.user.id, taskId, status);
    if (!task) {
      res.status(404).json({ success: false, error: 'Task not found.' });
      return;
    }

    res.json({ success: true, task });
  } catch (error) {
    console.error('Patch task status error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to update task status.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function patchTaskPriority(req, res) {
  try {
    const taskId = parsePositiveInt(req.params.id);
    const priority = req.body?.priority;

    if (!taskId) {
      res.status(400).json({ success: false, error: 'Invalid task ID.' });
      return;
    }
    if (!isValidPriority(priority)) {
      res.status(400).json({
        success: false,
        error: 'Invalid priority. Must be low, medium, high, or urgent.',
      });
      return;
    }

    const task = await updateTaskPriorityForUser(req.user.id, taskId, priority);
    if (!task) {
      res.status(404).json({ success: false, error: 'Task not found.' });
      return;
    }

    res.json({ success: true, task });
  } catch (error) {
    console.error('Patch task priority error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to update task priority.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}

export async function deleteTask(req, res) {
  try {
    const taskId = parsePositiveInt(req.params.id);
    if (!taskId) {
      res.status(400).json({ success: false, error: 'Invalid task ID.' });
      return;
    }

    const deleted = await deleteTaskForUser(req.user.id, taskId);
    if (!deleted) {
      res.status(404).json({ success: false, error: 'Task not found.' });
      return;
    }

    res.json({ success: true, message: 'Task deleted successfully.' });
  } catch (error) {
    console.error('Delete task error:', error);
    const safe = getSafeErrorResponse(error, 'Failed to delete task.');
    res.status(safe.status).json({ success: false, error: safe.message });
  }
}
