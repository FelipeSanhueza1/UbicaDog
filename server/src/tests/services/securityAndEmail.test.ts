import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Request, Response } from 'express';
import {
  securityHeadersMiddleware,
  isOriginAllowed,
  createRateLimiter,
  clearRateLimitBuckets,
} from '../../middleware/security.js';
import {
  getEmailServiceStatus,
  sendEmail,
} from '../../services/emailService.js';

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let jsonBody: unknown = undefined;

  const res: any = {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = String(v);
    },
    getHeader(k: string) {
      return headers[k.toLowerCase()];
    },
    removeHeader(k: string) {
      delete headers[k.toLowerCase()];
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      jsonBody = payload;
      return res;
    },
    _headers: () => headers,
    _status: () => statusCode,
    _json: () => jsonBody,
  };

  return res;
}

describe('Pre-Launch Security Middleware & Transactional Email Service', () => {
  beforeEach(() => {
    clearRateLimitBuckets();
    vi.restoreAllMocks();
  });

  describe('securityHeadersMiddleware', () => {
    it('applies anti-sniffing, anti-clickjacking, referrer, and permissions headers', () => {
      const req = {} as Request;
      const res = createMockRes();
      const next = vi.fn();

      securityHeadersMiddleware(req, res as unknown as Response, next);

      expect(next).toHaveBeenCalledTimes(1);
      const h = res._headers();
      expect(h['x-content-type-options']).toBe('nosniff');
      expect(h['x-frame-options']).toBe('DENY');
      expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(h['permissions-policy']).toContain('geolocation=(self)');
    });
  });

  describe('isOriginAllowed CORS policy', () => {
    it('permits server-to-server / mobile requests without Origin header even in strict mode', () => {
      expect(isOriginAllowed(undefined, { CORS_STRICT: 'true', CLIENT_URL: 'https://ubicadog.cl' })).toBe(
        true
      );
    });

    it('enforces CLIENT_URL and CORS_ALLOWED_ORIGINS when CORS_STRICT=true', () => {
      const env = {
        CORS_STRICT: 'true',
        CLIENT_URL: 'https://ubicadog.cl/',
        CORS_ALLOWED_ORIGINS: 'https://www.ubicadog.cl, https://app.ubicadog.cl',
      };

      expect(isOriginAllowed('https://ubicadog.cl', env)).toBe(true);
      expect(isOriginAllowed('https://www.ubicadog.cl', env)).toBe(true);
      expect(isOriginAllowed('http://localhost:5173', env)).toBe(true);
      expect(isOriginAllowed('https://evil-attacker.com', env)).toBe(false);
    });
  });

  describe('createRateLimiter', () => {
    it('blocks excessive requests from the same IP with 429 RATE_LIMIT_EXCEEDED', () => {
      const limiter = createRateLimiter({
        windowMs: 60_000,
        maxRequests: 2,
        keyPrefix: 'test_login',
      });

      const makeReq = () =>
        ({
          headers: { 'x-forwarded-for': '190.160.10.25' },
          ip: '190.160.10.25',
        }) as unknown as Request;

      const res1 = createMockRes();
      const next1 = vi.fn();
      limiter(makeReq(), res1 as unknown as Response, next1);
      expect(next1).toHaveBeenCalledTimes(1);
      expect(res1._headers()['x-ratelimit-remaining']).toBe('1');

      const res2 = createMockRes();
      const next2 = vi.fn();
      limiter(makeReq(), res2 as unknown as Response, next2);
      expect(next2).toHaveBeenCalledTimes(1);
      expect(res2._headers()['x-ratelimit-remaining']).toBe('0');

      const res3 = createMockRes();
      const next3 = vi.fn();
      limiter(makeReq(), res3 as unknown as Response, next3);
      expect(next3).not.toHaveBeenCalled();
      expect(res3._status()).toBe(429);
      expect((res3._json() as any).code).toBe('RATE_LIMIT_EXCEEDED');
      expect(res3._headers()['retry-after']).toBeDefined();
    });
  });

  describe('emailService (Resend + SendGrid + Simulation fallback)', () => {
    it('detects provider status accurately based on env credentials', () => {
      expect(getEmailServiceStatus({}).provider).toBe('SIMULATION');
      expect(
        getEmailServiceStatus({ RESEND_API_KEY: 're_live_1234567890abcdef' }).provider
      ).toBe('RESEND');
      expect(
        getEmailServiceStatus({ SENDGRID_API_KEY: 'SG.1234567890abcdef' }).provider
      ).toBe('SENDGRID');
    });

    it('dispatches via Resend HTTP API when RESEND_API_KEY is configured', async () => {
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
      const ok = await sendEmail(
        {
          to: ['tutor1@ubicadog.cl', 'tutor2@ubicadog.cl'],
          subject: 'Alerta Radio Hogar',
          html: '<p>Test</p>',
        },
        {
          env: {
            RESEND_API_KEY: 're_live_1234567890abcdef',
            EMAIL_FROM: 'UbicaDog <alertas@ubicadog.cl>',
          },
          fetchImpl: fetchMock as unknown as typeof fetch,
        }
      );

      expect(ok).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.resend.com/emails');
      const parsedBody = JSON.parse(init.body);
      expect(parsedBody.from).toBe('UbicaDog <alertas@ubicadog.cl>');
      expect(parsedBody.to).toEqual(['tutor1@ubicadog.cl', 'tutor2@ubicadog.cl']);
    });

    it('dispatches via SendGrid v3 API when SENDGRID_API_KEY is configured', async () => {
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => '' });
      const ok = await sendEmail(
        {
          to: 'tutor@ubicadog.cl',
          subject: 'Bienvenido',
          html: '<p>Hola</p>',
        },
        {
          env: {
            SENDGRID_API_KEY: 'SG.1234567890abcdef_secret',
            EMAIL_FROM: 'UbicaDog <hola@ubicadog.cl>',
          },
          fetchImpl: fetchMock as unknown as typeof fetch,
        }
      );

      expect(ok).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.sendgrid.com/v3/mail/send');
      const parsedBody = JSON.parse(init.body);
      expect(parsedBody.from).toEqual({ email: 'hola@ubicadog.cl', name: 'UbicaDog' });
    });
  });
});
