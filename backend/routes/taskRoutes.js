import { Router } from 'express';
import {
  createTask,
  deleteTask,
  getTaskById,
  getTasks,
  patchTaskPriority,
  patchTaskStatus,
  updateTask,
} from '../controllers/taskController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);

router.get('/', getTasks);
router.post('/', createTask);
router.get('/:id', getTaskById);
router.put('/:id', updateTask);
router.patch('/:id/status', patchTaskStatus);
router.patch('/:id/priority', patchTaskPriority);
router.delete('/:id', deleteTask);

export default router;
