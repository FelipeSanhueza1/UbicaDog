import webPush from 'web-push';
import { PushSubscription as PrismaPushSub } from '@prisma/client';
import { prisma } from './prisma.js';
import { calculateDistanceMeters } from './geoService.js';

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  urgent?: boolean;
  type?: 'lost_pet' | 'sighting' | 'admin_broadcast' | 'perimeter_escape';
}

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let cachedVapidKeys: VapidKeys | null = null;
let initPromise: Promise<VapidKeys | null> | null = null;

/**
 * Loads VAPID keys from environment variables or persists an auto-generated pair in PostgreSQL
 * so Web Push works cleanly in both local dev and Render without manual key management.
 */
export async function initWebPush(): Promise<VapidKeys | null> {
  if (cachedVapidKeys) return cachedVapidKeys;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
      const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
      const subject = process.env.VAPID_SUBJECT || 'mailto:contacto@ubicadog.com';

      if (envPublic && envPrivate) {
        cachedVapidKeys = { publicKey: envPublic, privateKey: envPrivate };
        webPush.setVapidDetails(subject, envPublic, envPrivate);
        return cachedVapidKeys;
      }

      if (!process.env.DATABASE_URL) {
        return null;
      }

      const existing = await prisma.systemConfig.findUnique({
        where: { key: 'vapid_keys' },
      });

      if (existing) {
        const parsed = JSON.parse(existing.value) as VapidKeys;
        cachedVapidKeys = parsed;
        webPush.setVapidDetails(subject, parsed.publicKey, parsed.privateKey);
        return cachedVapidKeys;
      }

      const generated = webPush.generateVAPIDKeys();
      await prisma.systemConfig.upsert({
        where: { key: 'vapid_keys' },
        update: { value: JSON.stringify(generated) },
        create: { key: 'vapid_keys', value: JSON.stringify(generated) },
      });

      cachedVapidKeys = generated;
      webPush.setVapidDetails(subject, generated.publicKey, generated.privateKey);
      console.log('🔔 [Web Push] Llaves VAPID generadas y persistidas en PostgreSQL.');
      return cachedVapidKeys;
    } catch (error) {
      console.warn('⚠️ [Web Push] No se pudieron inicializar llaves VAPID:', error);
      return null;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

export async function getVapidPublicKey(): Promise<string | null> {
  const keys = await initWebPush();
  return keys?.publicKey || null;
}

async function dispatchToSubscriptions(
  subscriptions: PrismaPushSub[],
  payload: PushPayload
): Promise<{ sent: number; failed: number }> {
  const keys = await initWebPush();
  if (!keys || subscriptions.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const serializedPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/',
    tag: payload.tag || 'ubicadog-alert',
    urgent: Boolean(payload.urgent),
    type: payload.type || 'sighting',
  });

  let sent = 0;
  let failed = 0;

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webPush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          serializedPayload
        );
        sent++;
      } catch (err: any) {
        failed++;
        // Clean up expired or unsubscribed endpoints from PostgreSQL
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
        }
      }
    })
  );

  return { sent, failed };
}

/**
 * Sends a real Web Push notification to all devices registered to the specified user IDs.
 */
export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload
): Promise<{ sent: number; failed: number }> {
  const cleanIds = userIds.filter(Boolean);
  if (cleanIds.length === 0) return { sent: 0, failed: 0 };

  const subs = await prisma.pushSubscription.findMany({
    where: { userId: { in: cleanIds } },
  });

  return dispatchToSubscriptions(subs, payload);
}

/**
 * Sends a real Web Push notification to devices within radiusMeters of the event.
 */
export async function sendPushByProximity(
  latitude: number,
  longitude: number,
  radiusMeters: number,
  payload: PushPayload,
  excludeUserIds: string[] = []
): Promise<{ sent: number; failed: number }> {
  const allSubs = await prisma.pushSubscription.findMany({
    include: {
      user: {
        select: {
          id: true,
          homeLatitude: true,
          homeLongitude: true,
        },
      },
    },
  });

  const matching = allSubs.filter((sub) => {
    if (sub.userId && excludeUserIds.includes(sub.userId)) return false;

    const targetLat = sub.latitude ?? sub.user?.homeLatitude;
    const targetLng = sub.longitude ?? sub.user?.homeLongitude;

    if (targetLat === null || targetLat === undefined || targetLng === null || targetLng === undefined) {
      return false;
    }

    const distance = calculateDistanceMeters(latitude, longitude, targetLat, targetLng);
    return distance <= radiusMeters;
  });

  return dispatchToSubscriptions(matching, payload);
}
