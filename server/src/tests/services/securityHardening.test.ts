import { describe, it, expect, vi, beforeEach } from 'vitest';
import bcrypt from 'bcryptjs';

const prismaMock = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(),
  },
  subscription: {
    create: vi.fn(),
    upsert: vi.fn(),
  },
  paymentOrder: {
    findUnique: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
  },
  pet: {
    count: vi.fn(),
    update: vi.fn(),
    findUnique: vi.fn(),
  },
  $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
}));

vi.mock('../../services/prisma.js', () => ({
  prisma: prismaMock,
  checkDatabaseHealth: vi.fn(async () => true),
}));

import {
  googleLogin,
  verifyGoogleIdToken,
  deleteAccount,
} from '../../controllers/authController.js';
import { subscribeToPlan } from '../../controllers/subscriptionController.js';
import { fulfillPaymentOrder } from '../../services/paymentService.js';
import {
  clearSecurityEvents,
  getRecentSecurityEvents,
  maskEmailForAudit,
} from '../../services/auditService.js';

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('Pre-Launch Security Hardening (15 Hacker Tests + Account Deletion + Audit Logs)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearSecurityEvents();
    delete process.env.GOOGLE_CLIENT_ID;
  });

  it('blocks Google OAuth account takeover when idToken is omitted (rejects raw email spoofing)', async () => {
    const req: any = {
      ip: '190.160.10.25',
      body: { email: 'admin@ubicadog.com', name: 'Spoofer' },
    };
    const res = createMockRes();

    await googleLogin(req, res);

    expect(res.statusCode).toBe(401);
    expect(res.body.code).toBe('GOOGLE_TOKEN_REQUIRED');
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();

    const events = getRecentSecurityEvents(5);
    expect(events[0]?.event).toBe('AUTH_GOOGLE_BLOCKED');
    expect(events[0]?.actorEmailMasked).toBe('ad***@ubicadog.com');
  });

  it('verifies Google idToken audience against GOOGLE_CLIENT_ID when configured', async () => {
    process.env.GOOGLE_CLIENT_ID = 'my-official-client.apps.googleusercontent.com';

    const wrongAudFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        email: 'user@ubicadog.cl',
        email_verified: 'true',
        aud: 'another-app.apps.googleusercontent.com',
      }),
    });

    const rejected = await verifyGoogleIdToken(
      'token_wrong_aud',
      wrongAudFetch as unknown as typeof fetch
    );
    expect(rejected).toBeNull();

    const validAudFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        email: 'user@ubicadog.cl',
        email_verified: 'true',
        aud: 'my-official-client.apps.googleusercontent.com',
      }),
    });

    const accepted = await verifyGoogleIdToken(
      'token_valid_aud',
      validAudFetch as unknown as typeof fetch
    );
    expect(accepted?.email).toBe('user@ubicadog.cl');
  });

  it('blocks direct activation of paid plans via /api/subscriptions/subscribe without payment gateway', async () => {
    const req: any = {
      ip: '190.160.10.25',
      user: { id: 'usr_1', email: 'tutor@ubicadog.cl', role: 'user', subscriptionTier: 'free' },
      body: { tier: 'pro_annual' },
    };
    const res = createMockRes();

    await subscribeToPlan(req, res);

    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe('PAYMENT_REQUIRED');
    expect(prismaMock.user.update).not.toHaveBeenCalled();

    const events = getRecentSecurityEvents(5);
    expect(events[0]?.event).toBe('SUBSCRIPTION_BYPASS_BLOCKED');
  });

  it('prevents double fulfillment under concurrent webhook race conditions using atomic updateMany', async () => {
    prismaMock.paymentOrder.findUnique.mockResolvedValue({
      id: 'ord_race_1',
      userId: 'usr_1',
      provider: 'mercadopago',
      productType: 'plate_digital',
      petId: 'pet_1',
      amountClp: 4500,
      status: 'pending',
    });
    // Simulate another parallel worker claiming the transition milliseconds earlier (count === 0)
    prismaMock.paymentOrder.updateMany.mockResolvedValue({ count: 0 });

    await fulfillPaymentOrder('ord_race_1', 'mp_pref_99');

    expect(prismaMock.paymentOrder.updateMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.pet.update).not.toHaveBeenCalled();
  });

  it('enforces password verification and sole-admin protection on DELETE /api/auth/account', async () => {
    // 1. Sole Super Admin cannot be accidentally deleted
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 'admin_1',
      email: 'admin@ubicadog.cl',
      password: await bcrypt.hash('secret123', 4),
      role: 'admin',
    });
    prismaMock.user.count.mockResolvedValueOnce(1);

    const adminRes = createMockRes();
    await deleteAccount(
      { user: { id: 'admin_1', role: 'admin' }, body: { currentPassword: 'secret123' } } as any,
      adminRes
    );
    expect(adminRes.statusCode).toBe(403);
    expect(adminRes.body.code).toBe('SOLE_ADMIN_PROTECTED');

    // 2. Regular user with valid password deletes cleanly and records masked audit entry
    const hashed = await bcrypt.hash('claveCorrecta123', 4);
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 'usr_delete_me',
      email: 'felipe@ubicadog.cl',
      password: hashed,
      role: 'user',
    });
    prismaMock.user.delete.mockResolvedValueOnce({ id: 'usr_delete_me' });

    const userRes = createMockRes();
    await deleteAccount(
      {
        ip: '127.0.0.1',
        user: { id: 'usr_delete_me', role: 'user' },
        body: { currentPassword: 'claveCorrecta123' },
      } as any,
      userRes
    );

    expect(userRes.statusCode).toBe(200);
    expect(prismaMock.user.delete).toHaveBeenCalledWith({ where: { id: 'usr_delete_me' } });
    expect(maskEmailForAudit('felipe@ubicadog.cl')).toBe('fe***@ubicadog.cl');
    expect(getRecentSecurityEvents(1)[0]?.event).toBe('ACCOUNT_DELETED');
  });
});
