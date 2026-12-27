import { Request, Response, NextFunction } from 'express';
import { CorsOptions } from 'cors';
import { recordSecurityEvent } from '../services/auditService.js';

/**
 * Baseline HTTP Security Headers Middleware (Helmet-equivalent zero-dependency layer).
 * Protects against MIME sniffing, clickjacking, referrer leakage, and enables HSTS in production.
 * Extensible foundation ready for additional CSP/WAF rules.
 */
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');

  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  return next();
}

/**
 * Evaluates whether a browser Origin header is permitted.
 * - Always permits requests without Origin (mobile apps, webhooks from Mercado Pago/Flow/Stripe, server-to-server).
 * - Always permits configured CLIENT_URL, CORS_ALLOWED_ORIGINS (comma-separated), and localhost dev ports.
 * - When CORS_STRICT !== 'true', permits Vercel preview deployments and unconfigured origins for smooth staging;
 *   set CORS_STRICT=true in production to lock cross-origin browser requests strictly to your domain list.
 */
export function isOriginAllowed(
  origin: string | undefined,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (!origin) return true;

  const strict = env.CORS_STRICT === 'true';
  if (!strict) {
    return true;
  }

  const normalizedOrigin = origin.trim().replace(/\/+$/, '').toLowerCase();
  const allowed = new Set<string>([
    'http://localhost:5173',
    'http://localhost:5001',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5001',
  ]);

  if (env.CLIENT_URL) {
    allowed.add(env.CLIENT_URL.trim().replace(/\/+$/, '').toLowerCase());
  }

  if (env.CORS_ALLOWED_ORIGINS) {
    for (const item of env.CORS_ALLOWED_ORIGINS.split(',')) {
      const cleaned = item.trim().replace(/\/+$/, '').toLowerCase();
      if (cleaned) allowed.add(cleaned);
    }
  }

  return allowed.has(normalizedOrigin);
}

export function createCorsOptions(env: NodeJS.ProcessEnv = process.env): CorsOptions {
  return {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin, env)) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed by UbicaDog CORS policy'));
      }
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  };
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
  message?: string;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();
const MAX_TRACKED_BUCKETS = 5_000;

export function clearRateLimitBuckets(): void {
  rateBuckets.clear();
}

export function resolveClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

/**
 * Lightweight in-memory sliding/fixed-window rate limiter to mitigate credential stuffing,
 * brute-force login attempts, and public QR scan spam.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const {
    windowMs,
    maxRequests,
    keyPrefix = 'rl',
    message = 'Demasiadas solicitudes desde tu conexión. Espera un momento antes de volver a intentar.',
  } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const clientIp = resolveClientIp(req);
    const bucketKey = `${keyPrefix}:${clientIp}`;

    // Periodic bounded eviction to prevent unbounded memory growth
    if (rateBuckets.size >= MAX_TRACKED_BUCKETS && !rateBuckets.has(bucketKey)) {
      for (const [k, v] of rateBuckets) {
        if (now >= v.resetAt) {
          rateBuckets.delete(k);
        }
        if (rateBuckets.size < MAX_TRACKED_BUCKETS * 0.8) break;
      }
    }

    let bucket = rateBuckets.get(bucketKey);
    if (!bucket || now >= bucket.resetAt) {
      bucket = {
        count: 1,
        resetAt: now + windowMs,
      };
      rateBuckets.set(bucketKey, bucket);
    } else {
      bucket.count += 1;
    }

    const remaining = Math.max(0, maxRequests - bucket.count);
    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (bucket.count > maxRequests) {
      if (bucket.count === maxRequests + 1) {
        recordSecurityEvent({
          event: 'RATE_LIMIT_TRIGGERED',
          severity: 'warn',
          ip: clientIp,
          detail: `Límite excedido en bucket "${keyPrefix}" (${maxRequests} req / ${Math.round(windowMs / 1000)}s).`,
        });
      }
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        code: 'RATE_LIMIT_EXCEEDED',
        error: message,
        retryAfterSeconds: retryAfterSec,
      });
    }

    return next();
  };
}

export const authAttemptRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 25,
  keyPrefix: 'auth',
  message:
    'Demasiados intentos de autenticación seguidos. Por seguridad, espera unos minutos antes de reintentar.',
});

export const publicQrScanRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000, // 5 minutes
  maxRequests: 15,
  keyPrefix: 'qr_scan',
  message:
    'Se alcanzó el límite temporal de envíos de ubicación para esta placa QR. Si es una urgencia, llama directamente al tutor.',
});
