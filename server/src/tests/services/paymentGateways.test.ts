import crypto from 'crypto';
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockUsers = new Map<string, any>();
const mockSubscriptions = new Map<string, any>();
const mockOrders = new Map<string, any>();
const mockPets = new Map<string, any>();

vi.mock('../../services/prisma.js', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }: any) => mockUsers.get(where.id) || null),
      update: vi.fn(async ({ where, data }: any) => {
        const current = mockUsers.get(where.id);
        const updated = { ...current, ...data };
        mockUsers.set(where.id, updated);
        return updated;
      }),
    },
    subscription: {
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const existing = mockSubscriptions.get(where.id);
        const next = existing ? { ...existing, ...update } : { ...create };
        mockSubscriptions.set(where.id, next);
        return next;
      }),
    },
    paymentOrder: {
      create: vi.fn(async ({ data }: any) => {
        const id = `ord_${mockOrders.size + 1}`;
        const row = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        mockOrders.set(id, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: any) => mockOrders.get(where.id) || null),
      findFirst: vi.fn(async ({ where }: any) => {
        for (const o of mockOrders.values()) {
          if (where.externalId && o.externalId === where.externalId) return o;
        }
        return null;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = mockOrders.get(where.id);
        const next = { ...existing, ...data, updatedAt: new Date() };
        mockOrders.set(where.id, next);
        return next;
      }),
    },
    pet: {
      findUnique: vi.fn(async ({ where }: any) => mockPets.get(where.id) || null),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = mockPets.get(where.id);
        const next = { ...existing, ...data, updatedAt: new Date() };
        mockPets.set(where.id, next);
        return next;
      }),
    },
    $transaction: vi.fn(async (ops: Promise<any>[]) => Promise.all(ops)),
  },
}));

import {
  signFlowParams,
  verifyMercadoPagoWebhookSignature,
  resolveOrderPricing,
  resolveSafeReturnUrl,
  fulfillPaymentOrder,
} from '../../services/paymentService.js';
import { createPaymentCheckout, handleFlowReturn } from '../../controllers/paymentController.js';

describe('Chilean Dual Payment Gateways (Mercado Pago Chile & Flow.cl)', () => {
  beforeEach(() => {
    mockUsers.clear();
    mockSubscriptions.clear();
    mockOrders.clear();
    mockPets.clear();

    mockUsers.set('usr_chile_1', {
      id: 'usr_chile_1',
      email: 'tutor@ubicadog.cl',
      name: 'Felipe Tutor',
      role: 'user',
      subscriptionTier: 'free',
    });

    mockPets.set('pet_blue_1', {
      id: 'pet_blue_1',
      ownerId: 'usr_chile_1',
      name: 'Blue',
      species: 'dog',
      breed: 'Salchicha',
      size: 'small',
      color: 'Dorado',
      photoUrl: 'https://example.com/blue.jpg',
      homeLatitude: -33.4489,
      homeLongitude: -70.6693,
      homeAddress: 'Av. Providencia 1240, Santiago',
      isLost: false,
      hasPurchasedPlate: false,
      hasPhysicalPlateOrder: false,
      hasDownloadedQr: false,
      homeRadioActive: false,
      hasPurchasedFlyer: false,
      coOwnerEmails: [],
      vaccines: [],
      sterilized: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it('should sign Flow.cl parameters alphabetically with HMAC-SHA256 excluding `s`', () => {
    const secret = 'flow_secret_test_123';
    const params = {
      subject: 'UbicaDog Plan Pro',
      amount: 2990,
      apiKey: 'flow_api_key_abc',
      currency: 'CLP',
      commerceOrder: 'ord_99',
      s: 'must_be_ignored',
    };

    // Expected alphabetical concatenation: amount2990apiKeyflow_api_key_abccommerceOrderord_99currencyCLPsubjectUbicaDog Plan Pro
    const expectedRaw =
      'amount2990apiKeyflow_api_key_abccommerceOrderord_99currencyCLPsubjectUbicaDog Plan Pro';
    const expectedSig = crypto.createHmac('sha256', secret).update(expectedRaw).digest('hex');

    expect(signFlowParams(params, secret)).toBe(expectedSig);
  });

  it('should verify Mercado Pago webhook x-signature HMAC manifest accurately', () => {
    const secret = 'mp_whsec_chile_secret';
    const dataId = '987654321';
    const reqId = 'req-uuid-001';
    const ts = '1704908010';
    const manifest = `id:${dataId};request-id:${reqId};ts:${ts};`;
    const validV1 = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

    expect(
      verifyMercadoPagoWebhookSignature({
        xSignatureHeader: `ts=${ts},v1=${validV1}`,
        xRequestIdHeader: reqId,
        dataId,
        webhookSecret: secret,
      })
    ).toBe(true);

    expect(
      verifyMercadoPagoWebhookSignature({
        xSignatureHeader: `ts=${ts},v1=deadbeef0000`,
        xRequestIdHeader: reqId,
        dataId,
        webhookSecret: secret,
      })
    ).toBe(false);
  });

  it('should enforce authoritative server-side CLP pricing for subscriptions and one-time add-ons', () => {
    expect(resolveOrderPricing('subscription', 'pro_owner')?.amountClp).toBe(2990);
    expect(resolveOrderPricing('subscription', 'pro_annual')?.amountClp).toBe(24990);
    expect(resolveOrderPricing('subscription', 'family_pack')?.amountClp).toBe(4990);
    expect(resolveOrderPricing('plate_digital', undefined, 'Blue')?.amountClp).toBe(4500);
    expect(resolveOrderPricing('plate_physical', undefined, 'Blue')?.amountClp).toBe(7990);
    expect(resolveOrderPricing('red_alert_72h', undefined, 'Blue')?.amountClp).toBe(1990);
    expect(resolveOrderPricing('flyer', undefined, 'Blue')?.amountClp).toBe(990);
    expect(resolveOrderPricing('subscription', 'non_existent_plan')).toBeNull();
  });

  it('should preserve the exact browser origin for checkout return URLs and block external open redirects', () => {
    // Preserves exact Vercel deployment origin so localStorage JWT token is never lost
    const vercelReturn = resolveSafeReturnUrl({
      requestedReturnUrl: 'https://ubicadog-app.vercel.app/pricing?old=1',
      requestOrigin: 'https://ubicadog-app.vercel.app',
      defaultPath: '/pricing',
    });
    expect(vercelReturn).toBe('https://ubicadog-app.vercel.app/pricing');

    // Blocks untrusted phishing domain and falls back to the caller's trusted origin
    const blockedPhishing = resolveSafeReturnUrl({
      requestedReturnUrl: 'https://malicious-site.evil/steal-session',
      requestOrigin: 'https://ubicadog-app.vercel.app',
      defaultPath: '/pricing',
    });
    expect(blockedPhishing).toBe('https://ubicadog-app.vercel.app/pricing');
  });

  it('should fulfill subscription and pet plate orders idempotently and keep same-origin URL in demo checkout', async () => {
    const req: any = {
      user: {
        id: 'usr_chile_1',
        email: 'tutor@ubicadog.cl',
        name: 'Felipe Tutor',
        role: 'user',
        subscriptionTier: 'free',
      },
      headers: {
        origin: 'https://ubicadog.vercel.app',
      },
      protocol: 'https',
      get: () => 'ubicadog-api.onrender.com',
      body: {
        provider: 'mercadopago',
        productType: 'subscription',
        tier: 'pro_owner',
        returnUrl: 'https://ubicadog.vercel.app/pricing',
      },
    };

    let statusCode = 200;
    let payload: any = null;
    const res: any = {
      status: (code: number) => {
        statusCode = code;
        return res;
      },
      json: (data: any) => {
        payload = data;
        return res;
      },
    };

    await createPaymentCheckout(req, res);

    expect(statusCode).toBe(200);
    expect(payload.provider).toBe('mercadopago');
    expect(payload.checkoutUrl).toContain('https://ubicadog.vercel.app/pricing?');
    expect(payload.checkoutUrl).toContain('checkout_success=true');
    expect(mockUsers.get('usr_chile_1')?.subscriptionTier).toBe('pro_owner');

    // Calling fulfillPaymentOrder a second time is idempotent
    const repeat = await fulfillPaymentOrder(payload.orderId, 'dup_call');
    expect(repeat?.status).toBe('paid');
  });

  it('should convert Flow POST return callback into a 303 GET redirect back to the exact SPA origin', async () => {
    mockOrders.set('ord_flow_1', {
      id: 'ord_flow_1',
      userId: 'usr_chile_1',
      provider: 'flow',
      productType: 'plate_digital',
      petId: 'pet_blue_1',
      amountClp: 4500,
      status: 'paid',
      isSimulated: true,
      returnUrl: 'https://ubicadog.vercel.app/my-pets',
    });

    const req: any = {
      query: { orderId: 'ord_flow_1' },
      body: { token: 'FLOW_TOK_123' },
    };

    let redirectCode = 0;
    let redirectLocation = '';
    const res: any = {
      redirect: (code: number, url: string) => {
        redirectCode = code;
        redirectLocation = url;
      },
    };

    await handleFlowReturn(req, res);

    expect(redirectCode).toBe(303);
    expect(redirectLocation).toBe(
      'https://ubicadog.vercel.app/my-pets?checkout_success=true&provider=flow&order_id=ord_flow_1'
    );
  });
});
