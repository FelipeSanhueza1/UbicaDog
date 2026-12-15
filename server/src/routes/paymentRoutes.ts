import { Router } from 'express';
import {
  listPaymentProviders,
  createPaymentCheckout,
  verifyPaymentOrder,
  handleMercadoPagoWebhook,
  handleFlowWebhook,
  handleFlowReturn,
} from '../controllers/paymentController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/providers', listPaymentProviders);
router.post('/create-checkout', requireAuth, createPaymentCheckout);
router.post('/orders/:orderId/verify', requireAuth, verifyPaymentOrder);

// Server-to-server payment notifications (Webhooks)
router.post('/mercadopago/webhook', handleMercadoPagoWebhook);
router.post('/flow/webhook', handleFlowWebhook);

// Flow.cl browser return callback (Flow posts `token` via form-urlencoded; server converts to 303 GET SPA redirect)
router.post('/flow/return', handleFlowReturn);
router.get('/flow/return', handleFlowReturn);

export default router;
