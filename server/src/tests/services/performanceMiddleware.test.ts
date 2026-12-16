import { describe, it, expect, vi, beforeEach } from 'vitest';
import zlib from 'zlib';
import jwt from 'jsonwebtoken';
import { Request, Response } from 'express';
import { gzipCompressionMiddleware } from '../../middleware/compression.js';
import {
  authMiddleware,
  requireAuth,
  invalidateAuthUserCache,
  AuthenticatedRequest,
} from '../../middleware/auth.js';
import { prisma } from '../../services/prisma.js';
import { computePrismaSchemaHash } from '../../start.js';

const JWT_SECRET = process.env.JWT_SECRET || 'ubicadog_super_secret_jwt_key_2025_secure';

function createMockRes() {
  const headers: Record<string, string> = {};
  let sentBody: unknown = undefined;
  let statusCode = 200;

  const res: any = {
    statusCode: 200,
    headersSent: false,
    setHeader(name: string, val: string) {
      headers[name.toLowerCase()] = String(val);
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    removeHeader(name: string) {
      delete headers[name.toLowerCase()];
    },
    status(code: number) {
      statusCode = code;
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(JSON.stringify(payload));
    },
    send(body: unknown) {
      sentBody = body;
      return res;
    },
    _getHeaders: () => headers,
    _getBody: () => sentBody,
    _getStatus: () => statusCode,
  };

  return res;
}

describe('Backend Performance & Resilience (Compression, Auth Cache, Boot Hash)', () => {
  beforeEach(() => {
    invalidateAuthUserCache();
    vi.restoreAllMocks();
  });

  describe('gzipCompressionMiddleware', () => {
    it('compresses JSON payloads >= 1KB when Accept-Encoding includes gzip', () => {
      const middleware = gzipCompressionMiddleware(1024);
      const req = {
        method: 'GET',
        headers: { 'accept-encoding': 'gzip, deflate, br' },
      } as unknown as Request;
      const res = createMockRes();
      const next = vi.fn();

      middleware(req, res as unknown as Response, next);
      expect(next).toHaveBeenCalledTimes(1);

      const largePayload = {
        pets: Array.from({ length: 30 }, (_, idx) => ({
          id: `pet_${idx}`,
          name: `Mascota ${idx}`,
          homeAddress: 'Av. Providencia 1240, Santiago, Chile',
        })),
      };
      res.json(largePayload);

      const headers = res._getHeaders();
      const body = res._getBody();
      expect(headers['content-encoding']).toBe('gzip');
      expect(headers['vary']).toBe('Accept-Encoding');
      expect(Buffer.isBuffer(body)).toBe(true);

      const decompressed = JSON.parse(zlib.gunzipSync(body as Buffer).toString('utf8'));
      expect(decompressed.pets).toHaveLength(30);
    });

    it('skips compression for small responses below threshold', () => {
      const middleware = gzipCompressionMiddleware(1024);
      const req = {
        method: 'GET',
        headers: { 'accept-encoding': 'gzip' },
      } as unknown as Request;
      const res = createMockRes();

      middleware(req, res as unknown as Response, vi.fn());
      res.json({ status: 'PONG' });

      expect(res._getHeaders()['content-encoding']).toBeUndefined();
      expect(typeof res._getBody()).toBe('string');
    });
  });

  describe('authMiddleware cache & 503 resilience', () => {
    it('serves repeated authenticated requests from TTL cache and invalidates cleanly', async () => {
      const token = jwt.sign({ id: 'usr_cache_1', email: 'cache@test.cl', role: 'user' }, JWT_SECRET);
      const findSpy = vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        id: 'usr_cache_1',
        email: 'cache@test.cl',
        password: null,
        name: 'Usuario Cache',
        role: 'user',
        phone: null,
        avatarUrl: null,
        homeAddress: null,
        homeLatitude: null,
        homeLongitude: null,
        googleId: null,
        subscriptionTier: 'free',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const req1 = {
        headers: { authorization: `Bearer ${token}` },
        originalUrl: '/api/pets/my-pets',
      } as unknown as AuthenticatedRequest;
      await authMiddleware(req1, createMockRes(), vi.fn());
      expect(req1.user?.id).toBe('usr_cache_1');
      expect(findSpy).toHaveBeenCalledTimes(1);

      // Second request within TTL hits in-memory cache (zero extra DB call)
      const req2 = {
        headers: { authorization: `Bearer ${token}` },
        originalUrl: '/api/pets/pet_1',
      } as unknown as AuthenticatedRequest;
      await authMiddleware(req2, createMockRes(), vi.fn());
      expect(req2.user?.id).toBe('usr_cache_1');
      expect(findSpy).toHaveBeenCalledTimes(1);

      // Explicit invalidation forces fresh DB lookup on next request
      invalidateAuthUserCache('usr_cache_1');
      const req3 = {
        headers: { authorization: `Bearer ${token}` },
        originalUrl: '/api/pets/my-pets',
      } as unknown as AuthenticatedRequest;
      await authMiddleware(req3, createMockRes(), vi.fn());
      expect(findSpy).toHaveBeenCalledTimes(2);
    });

    it('returns 503 DATABASE_UNAVAILABLE (not 401) when DB transiently fails for a valid JWT', async () => {
      const token = jwt.sign({ id: 'usr_db_err', email: 'err@test.cl', role: 'user' }, JWT_SECRET);
      vi.spyOn(prisma.user, 'findUnique').mockRejectedValue(new Error('Pool timeout'));

      const req = {
        headers: { authorization: `Bearer ${token}` },
        originalUrl: '/api/pets/register',
      } as unknown as AuthenticatedRequest;
      const res = createMockRes();

      await authMiddleware(req, res, vi.fn());
      expect(req.user).toBeUndefined();
      expect(req.authDbError).toBe(true);

      const nextProtected = vi.fn();
      requireAuth(req, res, nextProtected);
      expect(nextProtected).not.toHaveBeenCalled();
      expect(res._getStatus()).toBe(503);
      expect(JSON.parse(res._getBody() as string).code).toBe('DATABASE_UNAVAILABLE');
    });

    it('returns 401 UNAUTHORIZED for invalid JWT tokens', async () => {
      const req = {
        headers: { authorization: 'Bearer invalid.jwt.token' },
        originalUrl: '/api/pets/my-pets',
      } as unknown as AuthenticatedRequest;
      const res = createMockRes();

      await authMiddleware(req, res, vi.fn());
      requireAuth(req, res, vi.fn());
      expect(res._getStatus()).toBe(401);
      expect(JSON.parse(res._getBody() as string).code).toBe('UNAUTHORIZED');
    });
  });

  describe('computePrismaSchemaHash', () => {
    it('returns a deterministic SHA-256 hex digest for prisma/schema.prisma', () => {
      const hash1 = computePrismaSchemaHash();
      const hash2 = computePrismaSchemaHash();
      expect(hash1).toMatch(/^[a-f0-9]{64}$/);
      expect(hash1).toBe(hash2);
    });
  });
});
