import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../services/prisma.js';
import { mapUser } from '../services/dbMappers.js';
import { User, Role } from '../types/index.js';

const JWT_SECRET = process.env.JWT_SECRET || 'ubicadog_super_secret_jwt_key_2025_secure';

const AUTH_CACHE_TTL_MS = 30_000;
const AUTH_CACHE_MAX_ENTRIES = 500;

interface CachedUserEntry {
  user: User;
  expiresAt: number;
}

const authUserCache = new Map<string, CachedUserEntry>();

export function primeAuthUserCache(user: User, ttlMs = AUTH_CACHE_TTL_MS): void {
  if (authUserCache.size >= AUTH_CACHE_MAX_ENTRIES && !authUserCache.has(user.id)) {
    const oldestKey = authUserCache.keys().next().value;
    if (oldestKey) {
      authUserCache.delete(oldestKey);
    }
  }
  authUserCache.set(user.id, {
    user,
    expiresAt: Date.now() + ttlMs,
  });
}

export function invalidateAuthUserCache(userId?: string): void {
  if (userId) {
    authUserCache.delete(userId);
  } else {
    authUserCache.clear();
  }
}

function getCachedAuthUser(userId: string): User | null {
  const entry = authUserCache.get(userId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    authUserCache.delete(userId);
    return null;
  }
  return entry.user;
}

export interface AuthenticatedRequest extends Request {
  user?: User;
  authDbError?: boolean;
}

export async function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.split(' ')[1];
  let decoded: { id: string; email: string; role: Role };
  try {
    decoded = jwt.verify(token, JWT_SECRET) as { id: string; email: string; role: Role };
  } catch {
    // Invalid or expired JWT: proceed unauthenticated; protected routes enforce 401 via requireAuth
    return next();
  }

  // Always read fresh user state on /api/auth/me so plan/role refreshes reflect external DB changes
  const bypassCache = req.originalUrl.startsWith('/api/auth/me');
  if (!bypassCache) {
    const cached = getCachedAuthUser(decoded.id);
    if (cached) {
      req.user = cached;
      return next();
    }
  }

  try {
    const userRow = await prisma.user.findUnique({
      where: { id: decoded.id },
    });
    if (userRow) {
      const mapped = mapUser(userRow);
      primeAuthUserCache(mapped);
      req.user = mapped;
    } else {
      invalidateAuthUserCache(decoded.id);
    }
  } catch (err) {
    // Distinguish transient PostgreSQL/pooler failures from invalid JWTs so clients never get logged out falsely
    console.error('⚠️ [AuthMiddleware] Error transitorio consultando usuario en PostgreSQL:', err);
    req.authDbError = true;
  }

  return next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    if (req.authDbError) {
      return res.status(503).json({
        code: 'DATABASE_UNAVAILABLE',
        error: 'El servidor está reconectando con la base de datos. Intenta nuevamente en unos segundos.',
      });
    }
    return res.status(401).json({ code: 'UNAUTHORIZED', error: 'Acceso no autorizado. Debe iniciar sesión.' });
  }
  return next();
}

export function requireRoles(roles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      if (req.authDbError) {
        return res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          error: 'El servidor está reconectando con la base de datos. Intenta nuevamente en unos segundos.',
        });
      }
      return res.status(401).json({ code: 'UNAUTHORIZED', error: 'Acceso no autorizado.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ code: 'FORBIDDEN', error: 'Permisos insuficientes para acceder a este recurso.' });
    }
    return next();
  };
}
