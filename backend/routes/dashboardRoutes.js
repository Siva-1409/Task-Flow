import { Router } from 'express';
import {
  getDashboardStats,
  getRecentActivity,
  getUpcomingTasks,
} from '../controllers/dashboardController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);

router.get('/stats', getDashboardStats);
router.get('/recent-activity', getRecentActivity);
router.get('/upcoming-tasks', getUpcomingTasks);

export default router;
