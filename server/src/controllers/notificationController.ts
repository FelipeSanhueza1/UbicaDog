import { Request, Response } from 'express';
import { prisma } from '../services/prisma.js';
import { isValidCoordinates } from '../services/geoService.js';
import { getVapidPublicKey, sendPushToUsers } from '../services/pushService.js';
import { AuthenticatedRequest } from '../middleware/auth.js';

export async function getPublicVapidKey(req: Request, res: Response) {
  try {
    const publicKey = await getVapidPublicKey();
    if (!publicKey) {
      return res.status(503).json({
        code: 'PUSH_UNAVAILABLE',
        error: 'Servicio Web Push no disponible aún.',
      });
    }
    return res.json({ publicKey });
  } catch (error) {
    console.error('getPublicVapidKey error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al obtener llave pública VAPID.' });
  }
}

export async function subscribePush(req: AuthenticatedRequest, res: Response) {
  try {
    const { subscription, latitude, longitude } = req.body;

    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return res.status(400).json({
        code: 'INVALID_SUBSCRIPTION',
        error: 'Datos de suscripción Web Push incompletos.',
      });
    }

    let latNum: number | null = null;
    let lngNum: number | null = null;

    if (latitude !== undefined && latitude !== null && longitude !== undefined && longitude !== null) {
      latNum = Number(latitude);
      lngNum = Number(longitude);
      if (!isValidCoordinates(latNum, lngNum)) {
        return res.status(400).json({
          code: 'INVALID_COORDINATES',
          error: 'Coordenadas de suscripción fuera de rango válido.',
        });
      }
    } else if (req.user?.homeLatitude !== undefined && req.user?.homeLongitude !== undefined) {
      latNum = req.user.homeLatitude;
      lngNum = req.user.homeLongitude;
    }

    const saved = await prisma.pushSubscription.upsert({
      where: { endpoint: String(subscription.endpoint) },
      update: {
        userId: req.user?.id ?? undefined,
        p256dh: String(subscription.keys.p256dh),
        auth: String(subscription.keys.auth),
        latitude: latNum,
        longitude: lngNum,
      },
      create: {
        userId: req.user?.id ?? null,
        endpoint: String(subscription.endpoint),
        p256dh: String(subscription.keys.p256dh),
        auth: String(subscription.keys.auth),
        latitude: latNum,
        longitude: lngNum,
      },
    });

    return res.status(201).json({
      message: 'Notificaciones push en segundo plano activadas en este dispositivo.',
      subscriptionId: saved.id,
    });
  } catch (error) {
    console.error('subscribePush error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al registrar suscripción Web Push.' });
  }
}

export async function unsubscribePush(req: AuthenticatedRequest, res: Response) {
  try {
    const { endpoint } = req.body;
    if (!endpoint) {
      return res.status(400).json({ code: 'MISSING_FIELDS', error: 'Endpoint requerido.' });
    }

    await prisma.pushSubscription.deleteMany({
      where: { endpoint: String(endpoint) },
    });

    return res.json({ message: 'Suscripción de notificaciones desactivada.' });
  } catch (error) {
    console.error('unsubscribePush error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al desactivar suscripción.' });
  }
}

export async function sendTestPush(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });
  }

  try {
    const count = await prisma.pushSubscription.count({
      where: { userId: req.user.id },
    });

    if (count === 0) {
      return res.status(400).json({
        code: 'NO_PUSH_SUBSCRIPTION',
        error: 'Este navegador aún no tiene activadas las notificaciones push. Presiona primero "Activar Alertas Push".',
      });
    }

    const result = await sendPushToUsers([req.user.id], {
      title: '🛡️ Prueba de Alerta UbicaDog',
      body: '¡Excelente! Recibirás avisos inmediatos en este dispositivo si tu mascota sale del perímetro seguro o hay avistamientos cerca.',
      url: '/my-pets',
      tag: 'ubicadog-test-push',
      urgent: true,
      type: 'admin_broadcast',
    });

    return res.json({
      message: `Notificación de prueba enviada (${result.sent} dispositivo(s)).`,
      ...result,
    });
  } catch (error) {
    console.error('sendTestPush error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al enviar notificación de prueba.' });
  }
}
