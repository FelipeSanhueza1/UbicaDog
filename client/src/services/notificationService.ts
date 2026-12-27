import { api } from './api';

/**
 * Web Push & Service Worker Notification Service for UbicaDog
 * Supports real background push notifications (VAPID) as well as foreground mobile/desktop alerts.
 */

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getNotificationPermission(): NotificationPermission {
  if (!isNotificationSupported()) return 'denied';
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerServiceWorker(options?: {
  forceInDev?: boolean;
}): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  const isDev = Boolean(
    (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV
  );
  if (isDev && !options?.forceInDev) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    return registration;
  } catch (err) {
    console.warn('No se pudo registrar el Service Worker:', err);
    return null;
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!isNotificationSupported()) return false;

  try {
    const permission = await Notification.requestPermission();
    return permission === 'granted';
  } catch (err) {
    console.warn('Error requesting notification permission:', err);
    return false;
  }
}

export async function subscribeToWebPush(coords?: {
  lat?: number;
  lng?: number;
}): Promise<{ ok: boolean; message: string }> {
  if (!isPushSupported()) {
    return {
      ok: false,
      message: 'Tu navegador no soporta notificaciones push en segundo plano.',
    };
  }

  const granted = await requestNotificationPermission();
  if (!granted) {
    return {
      ok: false,
      message: 'Permiso de notificaciones denegado en el navegador.',
    };
  }

  try {
    await registerServiceWorker({ forceInDev: true });
    const registration = await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const keyRes = await api.get('/notifications/vapid-public-key');
      const publicKey = keyRes.data?.publicKey;
      if (!publicKey) {
        return { ok: false, message: 'Llave pública push no disponible aún.' };
      }

      const appServerKey = urlBase64ToUint8Array(publicKey);
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
    }

    await api.post('/notifications/subscribe', {
      subscription: subscription.toJSON(),
      latitude: coords?.lat,
      longitude: coords?.lng,
    });

    return {
      ok: true,
      message: '¡Alertas push en segundo plano activadas en este dispositivo!',
    };
  } catch (err: any) {
    console.warn('Error subscribing to Web Push:', err);
    return {
      ok: false,
      message:
        err?.response?.data?.error ||
        'No se pudieron activar las notificaciones push en este navegador.',
    };
  }
}

export async function syncExistingPushSubscription(coords?: {
  lat?: number;
  lng?: number;
}): Promise<void> {
  if (!isPushSupported() || Notification.permission !== 'granted') return;

  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const existing = await registration?.pushManager.getSubscription();
    if (!existing) return;

    await api.post('/notifications/subscribe', {
      subscription: existing.toJSON(),
      latitude: coords?.lat,
      longitude: coords?.lng,
    });
  } catch {
    // Silent background sync
  }
}

export async function sendTestPushNotification(): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await api.post('/notifications/test');
    return {
      ok: true,
      message: res.data?.message || 'Notificación de prueba enviada.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message:
        err?.response?.data?.error || 'No se pudo enviar la notificación de prueba.',
    };
  }
}

export async function showBrowserNotification(
  title: string,
  options?: NotificationOptions & { onClickUrl?: string }
): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const defaultIcon = '/icon.svg';
  const notifOptions: NotificationOptions = {
    icon: options?.icon || defaultIcon,
    badge: defaultIcon,
    tag: options?.tag || 'ubicadog-proximity-alert',
    body: options?.body,
    data: { url: options?.onClickUrl || '/' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      if (reg) {
        await reg.showNotification(title, notifOptions);
        return true;
      }
    }

    const notification = new Notification(title, notifOptions);
    if (options?.onClickUrl) {
      notification.onclick = () => {
        window.focus();
        window.location.href = options.onClickUrl!;
        notification.close();
      };
    }
    return true;
  } catch (err) {
    console.warn('Could not display browser notification:', err);
    return false;
  }
}
