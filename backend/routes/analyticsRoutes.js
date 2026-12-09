import { Router } from 'express';
import {
  getDistributionAnalytics,
  getMonthlyAnalytics,
  getWeeklyAnalytics,
} from '../controllers/analyticsController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);

router.get('/weekly', getWeeklyAnalytics);
router.get('/monthly', getMonthlyAnalytics);
router.get('/distribution', getDistributionAnalytics);

export default router;
