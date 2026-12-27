import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../services/prisma.js';
import { mapUser, sanitizeUser } from '../services/dbMappers.js';
import { isValidCoordinates } from '../services/geoService.js';
import { AuthenticatedRequest, primeAuthUserCache, invalidateAuthUserCache } from '../middleware/auth.js';
import { User } from '../types/index.js';
import { sendWelcomeEmail } from '../services/emailService.js';
import { resolveAndStoreImage, ImageValidationError } from '../services/storageService.js';
import { recordSecurityEvent } from '../services/auditService.js';

const JWT_SECRET = process.env.JWT_SECRET || 'ubicadog_super_secret_jwt_key_2025_secure';

function generateToken(user: Pick<User, 'id' | 'email' | 'role' | 'name'>): string {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export async function register(req: Request, res: Response) {
  try {
    const { email, password, name, phone } = req.body;

    if (!email || !password || !name) {
      return res.status(400).json({ code: 'MISSING_FIELDS', error: 'Todos los campos obligatorios deben completarse.' });
    }

    if (String(password).length < 6) {
      return res.status(400).json({
        code: 'WEAK_PASSWORD',
        error: 'La contraseña debe tener al menos 6 caracteres.',
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({
        code: 'INVALID_EMAIL',
        error: 'El formato del correo electrónico no es válido.',
      });
    }

    const [existingUser, passwordHash] = await Promise.all([
      prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      }),
      bcrypt.hash(String(password), 10),
    ]);

    if (existingUser) {
      return res.status(409).json({ code: 'EMAIL_EXISTS', error: 'Ya existe una cuenta registrada con este correo electrónico.' });
    }

    // Strict privilege boundary: role is ALWAYS 'user' and tier is ALWAYS 'free' regardless of req.body
    const createdRow = await prisma.user.create({
      data: {
        id: `usr_${Date.now()}`,
        email: normalizedEmail,
        password: passwordHash,
        name: String(name).trim().slice(0, 120),
        phone: phone ? String(phone).trim().slice(0, 40) : null,
        role: 'user',
        subscriptionTier: 'free',
        avatarUrl: `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(String(name).trim())}`,
      },
    });

    const newUser = mapUser(createdRow);
    primeAuthUserCache(newUser);

    recordSecurityEvent({
      event: 'AUTH_REGISTER',
      severity: 'info',
      actorId: newUser.id,
      actorEmail: newUser.email,
      ip: req.ip,
    });

    // Send welcome & confirmation email asynchronously (does not block response)
    sendWelcomeEmail(newUser.email, newUser.name).catch((err) => {
      console.warn('Could not send welcome email:', err);
    });

    const token = generateToken(newUser);

    return res.status(201).json({
      message: 'Usuario registrado exitosamente en UbicaDog.',
      user: sanitizeUser(newUser),
      token,
    });
  } catch (error) {
    console.error('Register error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error interno en el servidor.' });
  }
}

export async function login(req: Request, res: Response) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ code: 'MISSING_FIELDS', error: 'Correo y contraseña son requeridos.' });
    }

    const normalizedInput = String(email).trim();
    const userRow = await prisma.user.findFirst({
      where: { email: { equals: normalizedInput, mode: 'insensitive' } },
    });

    if (!userRow || !userRow.password) {
      recordSecurityEvent({
        event: 'AUTH_LOGIN_FAILED',
        severity: 'warn',
        actorEmail: normalizedInput,
        ip: req.ip,
        detail: 'Usuario inexistente o sin contraseña local.',
      });
      return res.status(401).json({ code: 'INVALID_CREDENTIALS', error: 'Credenciales inválidas.' });
    }

    const isValid = await bcrypt.compare(String(password), userRow.password);
    if (!isValid) {
      recordSecurityEvent({
        event: 'AUTH_LOGIN_FAILED',
        severity: 'warn',
        actorId: userRow.id,
        actorEmail: userRow.email,
        ip: req.ip,
        detail: 'Contraseña incorrecta.',
      });
      return res.status(401).json({ code: 'INVALID_CREDENTIALS', error: 'Credenciales inválidas.' });
    }

    const user = mapUser(userRow);
    primeAuthUserCache(user);
    const token = generateToken(user);

    recordSecurityEvent({
      event: 'AUTH_LOGIN_SUCCESS',
      severity: 'info',
      actorId: user.id,
      actorEmail: user.email,
      ip: req.ip,
    });

    return res.json({
      message: 'Inicio de sesión exitoso.',
      user: sanitizeUser(user),
      token,
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al iniciar sesión.' });
  }
}

export async function employeeLogin(req: Request, res: Response) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ code: 'MISSING_FIELDS', error: 'Credenciales de empleado incompletas.' });
    }

    const normalizedInput = String(email).trim();
    const userRow = await prisma.user.findFirst({
      where: { email: { equals: normalizedInput, mode: 'insensitive' } },
    });

    if (!userRow || !userRow.password) {
      recordSecurityEvent({
        event: 'AUTH_EMPLOYEE_LOGIN_FAILED',
        severity: 'warn',
        actorEmail: normalizedInput,
        ip: req.ip,
        detail: 'Intento fallido en login corporativo.',
      });
      return res.status(401).json({ code: 'INVALID_CREDENTIALS', error: 'Acceso denegado: Empleado no registrado en el sistema.' });
    }

    if (userRow.role !== 'employee' && userRow.role !== 'admin') {
      recordSecurityEvent({
        event: 'AUTH_EMPLOYEE_LOGIN_FAILED',
        severity: 'warn',
        actorId: userRow.id,
        actorEmail: userRow.email,
        ip: req.ip,
        detail: 'Usuario sin rol corporativo intentó acceso de empleado.',
      });
      return res.status(403).json({ code: 'FORBIDDEN', error: 'Esta cuenta no posee rango de empleado o administrador corporativo.' });
    }

    const isValid = await bcrypt.compare(String(password), userRow.password);
    if (!isValid) {
      recordSecurityEvent({
        event: 'AUTH_EMPLOYEE_LOGIN_FAILED',
        severity: 'warn',
        actorId: userRow.id,
        actorEmail: userRow.email,
        ip: req.ip,
        detail: 'Contraseña corporativa inválida.',
      });
      return res.status(401).json({ code: 'INVALID_CREDENTIALS', error: 'Credenciales corporativas inválidas.' });
    }

    const user = mapUser(userRow);
    primeAuthUserCache(user);
    const token = generateToken(user);

    recordSecurityEvent({
      event: 'AUTH_EMPLOYEE_LOGIN_SUCCESS',
      severity: 'info',
      actorId: user.id,
      actorEmail: user.email,
      ip: req.ip,
    });

    return res.json({
      message: 'Autenticación corporativa autorizada.',
      user: sanitizeUser(user),
      token,
    });
  } catch (error) {
    console.error('Employee login error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error en acceso corporativo.' });
  }
}

interface VerifiedGoogleTokenPayload {
  email: string;
  email_verified?: string | boolean;
  name?: string;
  picture?: string;
  sub?: string;
  aud?: string;
}

export async function verifyGoogleIdToken(
  idToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<VerifiedGoogleTokenPayload | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
    const response = await fetchImpl(url, { method: 'GET', signal: controller.signal });
    if (!response.ok) return null;
    const payload = (await response.json()) as VerifiedGoogleTokenPayload;
    const isVerified = payload.email_verified === true || payload.email_verified === 'true';
    if (!payload.email || !isVerified) return null;

    const expectedClientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (expectedClientId && payload.aud !== expectedClientId) {
      return null;
    }

    return payload;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function googleLogin(req: Request, res: Response) {
  try {
    const { idToken, email: rawBodyEmail } = req.body || {};

    if (!idToken || typeof idToken !== 'string') {
      recordSecurityEvent({
        event: 'AUTH_GOOGLE_BLOCKED',
        severity: 'critical',
        actorEmail: typeof rawBodyEmail === 'string' ? rawBodyEmail : undefined,
        ip: req.ip,
        detail: 'Intento de login Google sin idToken firmado por Google OAuth.',
      });
      return res.status(401).json({
        code: 'GOOGLE_TOKEN_REQUIRED',
        error: 'Se requiere un token criptográfico válido de Google OAuth (idToken) para iniciar sesión.',
      });
    }

    const verifiedPayload = await verifyGoogleIdToken(idToken);
    if (!verifiedPayload) {
      recordSecurityEvent({
        event: 'AUTH_GOOGLE_BLOCKED',
        severity: 'warn',
        ip: req.ip,
        detail: 'idToken de Google inválido, expirado o con audiencia distinta.',
      });
      return res.status(401).json({
        code: 'INVALID_GOOGLE_TOKEN',
        error: 'El token de Google no es válido o ha expirado.',
      });
    }

    const normalizedEmail = verifiedPayload.email.trim().toLowerCase();
    const verifiedName = verifiedPayload.name?.trim();
    const verifiedAvatar = verifiedPayload.picture?.trim();
    const verifiedGoogleId = verifiedPayload.sub?.trim() || null;

    let userRow = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!userRow) {
      userRow = await prisma.user.create({
        data: {
          id: `usr_g_${Date.now()}`,
          email: normalizedEmail,
          name: verifiedName || 'Usuario Google',
          avatarUrl:
            verifiedAvatar ||
            `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(normalizedEmail)}`,
          googleId: verifiedGoogleId,
          role: 'user',
          subscriptionTier: 'free',
        },
      });
    } else if (verifiedGoogleId || (verifiedAvatar && !userRow.avatarUrl)) {
      userRow = await prisma.user.update({
        where: { id: userRow.id },
        data: {
          googleId: verifiedGoogleId ?? userRow.googleId,
          avatarUrl: !userRow.avatarUrl && verifiedAvatar ? verifiedAvatar : userRow.avatarUrl,
        },
      });
    }

    const user = mapUser(userRow);
    primeAuthUserCache(user);
    const token = generateToken(user);

    recordSecurityEvent({
      event: 'AUTH_GOOGLE_SUCCESS',
      severity: 'info',
      actorId: user.id,
      actorEmail: user.email,
      ip: req.ip,
    });

    return res.json({
      message: 'Autenticación con Google exitosa.',
      user: sanitizeUser(user),
      token,
    });
  } catch (error) {
    console.error('Google login error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al procesar login con Google.' });
  }
}

export function getProfile(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    if (req.authDbError) {
      return res.status(503).json({
        code: 'DATABASE_UNAVAILABLE',
        error: 'El servidor está reconectando con la base de datos. Intenta nuevamente en unos segundos.',
      });
    }
    return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });
  }
  return res.json({ user: sanitizeUser(req.user) });
}

export async function updateProfile(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });
    }

    const {
      name,
      email,
      phone,
      avatarUrl,
      homeAddress,
      homeLatitude,
      homeLongitude,
      currentPassword,
      newPassword,
    } = req.body;

    // Validate pure input rules before hitting PostgreSQL
    const requestedEmail = email ? String(email).trim().toLowerCase() : null;
    if (requestedEmail) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(requestedEmail)) {
        return res.status(400).json({ code: 'INVALID_EMAIL', error: 'El formato de correo electrónico no es válido.' });
      }
    }

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ code: 'MISSING_FIELDS', error: 'Debes ingresar tu contraseña actual para cambiarla.' });
      }
      if (String(newPassword).length < 6) {
        return res.status(400).json({ code: 'WEAK_PASSWORD', error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
      }
    }

    const emailChanged = Boolean(requestedEmail && requestedEmail !== req.user.email.toLowerCase());
    const hasNewAvatarData = typeof avatarUrl === 'string' && avatarUrl.trim().startsWith('data:');

    // Run independent DB lookups and optional cloud avatar upload concurrently
    const [currentRow, duplicateEmailRow, storedAvatar] = await Promise.all([
      prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          id: true,
          email: true,
          password: true,
          homeLatitude: true,
          homeLongitude: true,
        },
      }),
      emailChanged && requestedEmail
        ? prisma.user.findFirst({
            where: {
              email: requestedEmail,
              id: { not: req.user.id },
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      hasNewAvatarData
        ? resolveAndStoreImage(avatarUrl, { folder: 'avatars', entityId: req.user.id })
        : Promise.resolve(null),
    ]);

    if (!currentRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Usuario no encontrado en la base de datos.' });
    }

    const updateData: {
      email?: string;
      password?: string;
      name?: string;
      phone?: string | null;
      avatarUrl?: string;
      homeAddress?: string | null;
      homeLatitude?: number | null;
      homeLongitude?: number | null;
    } = {};

    if (emailChanged && requestedEmail) {
      if (duplicateEmailRow) {
        return res.status(409).json({ code: 'EMAIL_EXISTS', error: 'Ese correo electrónico ya está registrado por otra cuenta.' });
      }
      updateData.email = requestedEmail;
    }

    // Handle password change if requested
    if (newPassword) {
      if (currentRow.password) {
        const isMatch = await bcrypt.compare(String(currentPassword), currentRow.password);
        if (!isMatch) {
          return res.status(400).json({ code: 'INVALID_PASSWORD', error: 'La contraseña actual ingresada es incorrecta.' });
        }
      }
      updateData.password = await bcrypt.hash(String(newPassword), 10);
    }

    if (homeLatitude !== undefined || homeLongitude !== undefined) {
      const latNum = homeLatitude !== undefined && homeLatitude !== null ? Number(homeLatitude) : currentRow.homeLatitude;
      const lngNum = homeLongitude !== undefined && homeLongitude !== null ? Number(homeLongitude) : currentRow.homeLongitude;
      if (latNum !== null && lngNum !== null && !isValidCoordinates(latNum, lngNum)) {
        return res.status(400).json({ code: 'INVALID_COORDINATES', error: 'Coordenadas de hogar fuera de rango válido.' });
      }
      if (homeLatitude !== undefined) updateData.homeLatitude = homeLatitude === null ? null : Number(homeLatitude);
      if (homeLongitude !== undefined) updateData.homeLongitude = homeLongitude === null ? null : Number(homeLongitude);
    }

    if (name) updateData.name = String(name).trim();
    if (phone !== undefined) updateData.phone = phone ? String(phone).trim() : null;
    if (storedAvatar?.url) {
      updateData.avatarUrl = storedAvatar.url;
    } else if (avatarUrl && typeof avatarUrl === 'string' && avatarUrl.trim()) {
      updateData.avatarUrl = avatarUrl.trim();
    }
    if (homeAddress !== undefined) updateData.homeAddress = homeAddress ? String(homeAddress) : null;

    const updatedRow = await prisma.user.update({
      where: { id: currentRow.id },
      data: updateData,
    });

    const user = mapUser(updatedRow);
    primeAuthUserCache(user);
    const token = generateToken(user);

    return res.json({
      message: 'Perfil de usuario actualizado exitosamente.',
      user: sanitizeUser(user),
      token,
    });
  } catch (error) {
    if (error instanceof ImageValidationError) {
      return res.status(error.statusCode).json({ code: error.code, error: error.message });
    }
    console.error('Update profile error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al actualizar el perfil de usuario.' });
  }
}

export async function deleteAccount(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });
    }

    const { currentPassword, confirmText } = req.body || {};

    const currentRow = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, email: true, password: true, role: true },
    });

    if (!currentRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Cuenta no encontrada.' });
    }

    if (currentRow.role === 'admin') {
      const adminCount = await prisma.user.count({ where: { role: 'admin' } });
      if (adminCount <= 1) {
        return res.status(403).json({
          code: 'SOLE_ADMIN_PROTECTED',
          error:
            'No es posible eliminar la única cuenta Super Administrador activa del sistema.',
        });
      }
    }

    if (currentRow.password) {
      if (!currentPassword || typeof currentPassword !== 'string') {
        return res.status(400).json({
          code: 'PASSWORD_CONFIRMATION_REQUIRED',
          error: 'Debes ingresar tu contraseña actual para confirmar la eliminación definitiva de tu cuenta.',
        });
      }
      const isMatch = await bcrypt.compare(currentPassword, currentRow.password);
      if (!isMatch) {
        return res.status(400).json({
          code: 'INVALID_PASSWORD',
          error: 'La contraseña ingresada no coincide.',
        });
      }
    } else if (String(confirmText || '').trim().toUpperCase() !== 'ELIMINAR') {
      return res.status(400).json({
        code: 'CONFIRMATION_REQUIRED',
        error: 'Escribe la palabra ELIMINAR para confirmar el borrado definitivo de tu cuenta.',
      });
    }

    await prisma.user.delete({ where: { id: currentRow.id } });
    invalidateAuthUserCache(currentRow.id);

    recordSecurityEvent({
      event: 'ACCOUNT_DELETED',
      severity: 'info',
      actorId: currentRow.id,
      actorEmail: currentRow.email,
      ip: req.ip,
      detail: 'Eliminación voluntaria de cuenta y datos personales asociados (cascada).',
    });

    return res.json({
      message: 'Tu cuenta y tus datos personales asociados fueron eliminados permanentemente.',
    });
  } catch (error) {
    console.error('Delete account error:', error);
    return res.status(500).json({
      code: 'INTERNAL_ERROR',
      error: 'No se pudo completar la eliminación de la cuenta. Intenta nuevamente.',
    });
  }
}

