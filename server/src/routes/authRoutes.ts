import { Router } from 'express';
import {
  register,
  login,
  employeeLogin,
  googleLogin,
  getProfile,
  updateProfile,
  deleteAccount,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { verifyRecaptcha } from '../middleware/recaptcha.js';
import { authAttemptRateLimiter } from '../middleware/security.js';

const router = Router();

router.post('/register', authAttemptRateLimiter, verifyRecaptcha, register);
router.post('/login', authAttemptRateLimiter, verifyRecaptcha, login);
router.post('/employee-login', authAttemptRateLimiter, employeeLogin);
router.post('/google', authAttemptRateLimiter, googleLogin);
router.get('/me', requireAuth, getProfile);
router.put('/profile', requireAuth, updateProfile);
router.delete('/account', requireAuth, deleteAccount);

export default router;
