import { Router } from 'express';
import {
  changePassword,
  deleteAccount,
  getProfile,
  sendPasswordChangeOtp,
  updateProfile,
  verifyPasswordChangeOtp,
} from '../controllers/profileController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { authRateLimiter, otpRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

router.use(requireAuth);

router.get('/', getProfile);
router.put('/', updateProfile);
router.post('/password/send-otp', otpRateLimiter, sendPasswordChangeOtp);
router.post('/password/verify-otp', otpRateLimiter, verifyPasswordChangeOtp);
router.put('/password', authRateLimiter, changePassword);
router.delete('/', authRateLimiter, deleteAccount);

export default router;
