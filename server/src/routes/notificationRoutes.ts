import { Router } from 'express';
import {
  getPublicVapidKey,
  subscribePush,
  unsubscribePush,
  sendTestPush,
} from '../controllers/notificationController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/vapid-public-key', getPublicVapidKey);
router.post('/subscribe', subscribePush);
router.delete('/unsubscribe', unsubscribePush);
router.post('/test', requireAuth, sendTestPush);

export default router;
