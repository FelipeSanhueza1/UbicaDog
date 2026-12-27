/**
 * Smart Mobile Store & PWA Install Routing Utility for UbicaDog.
 *
 * Behavior when user taps "Instalar App en el Celular":
 * 1. On Android: if VITE_GOOGLE_PLAY_URL is configured (and not trapped inside an in-app browser
 *    that blocks external intents), redirects directly to the native Google Play Store app.
 * 2. On iPhone / iPad (iOS): if VITE_APPLE_APP_STORE_URL is configured (and not trapped inside an
 *    in-app browser), redirects directly to the native Apple App Store app.
 * 3. On Android/Desktop Chrome when native 1-tap `beforeinstallprompt` is ready: triggers the native
 *    OS installation bottom-sheet immediately.
 * 4. Otherwise (e.g. iOS Safari before App Store link is live, Instagram/WhatsApp in-app WebView,
 *    or Desktop): opens the visual, step-by-step InstallAppDialog (never a raw browser alert).
 */

export type DevicePlatform = 'ios' | 'android' | 'desktop';
export type InAppBrowserName = 'Instagram' | 'WhatsApp' | 'Facebook' | 'TikTok' | null;

export interface InstallEnvironment {
  platform: DevicePlatform;
  isInAppBrowser: boolean;
  inAppName: InAppBrowserName;
  isStandalone: boolean;
}

export interface ConfiguredStoreUrls {
  googlePlayUrl: string | null;
  appleAppStoreUrl: string | null;
}

export type PrimaryInstallAction =
  | {
      type: 'redirect_store';
      store: 'google_play' | 'apple_app_store';
      url: string;
    }
  | {
      type: 'trigger_native_pwa_prompt';
    }
  | {
      type: 'open_visual_dialog';
    };

export function detectInstallEnvironment(options?: {
  userAgent?: string;
  maxTouchPoints?: number;
  isStandaloneDisplay?: boolean;
}): InstallEnvironment {
  const ua =
    options?.userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  const touchPoints =
    options?.maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0);

  const isStandalone =
    options?.isStandaloneDisplay ??
    (typeof window !== 'undefined' &&
      ((typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches) ||
        (navigator as unknown as { standalone?: boolean }).standalone === true));

  const isAndroid = /Android/i.test(ua);
  const isClassicIos = /iPhone|iPad|iPod/i.test(ua);
  const isIpadDesktopMode = /Macintosh/i.test(ua) && touchPoints > 1;
  const isIos = !isAndroid && (isClassicIos || isIpadDesktopMode);

  const platform: DevicePlatform = isAndroid ? 'android' : isIos ? 'ios' : 'desktop';

  let inAppName: InAppBrowserName = null;
  if (/Instagram/i.test(ua)) {
    inAppName = 'Instagram';
  } else if (/WhatsApp/i.test(ua)) {
    inAppName = 'WhatsApp';
  } else if (/FBAN|FBAV|FB_IAB/i.test(ua)) {
    inAppName = 'Facebook';
  } else if (/BytedanceWebview|musical_ly|TikTok/i.test(ua)) {
    inAppName = 'TikTok';
  }

  return {
    platform,
    isInAppBrowser: inAppName !== null,
    inAppName,
    isStandalone,
  };
}

function sanitizeOfficialStoreUrl(
  rawUrl: string | undefined,
  allowedKind: 'google_play' | 'apple_app_store'
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (
    !trimmed ||
    trimmed.includes('<') ||
    trimmed.includes('OPCIONAL') ||
    trimmed.includes('YOUR_') ||
    trimmed.includes('TU_')
  ) {
    return null;
  }

  if (allowedKind === 'google_play') {
    if (trimmed.startsWith('market://details?id=')) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'play.google.com' || parsed.hostname.endsWith('.play.google.com'))
      ) {
        return parsed.toString();
      }
    } catch {
      return null;
    }
    return null;
  }

  if (trimmed.startsWith('itms-apps://apps.apple.com/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && parsed.hostname === 'apps.apple.com') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function getConfiguredStoreUrls(
  rawEnv?: Record<string, string | undefined>
): ConfiguredStoreUrls {
  const metaEnv =
    rawEnv ??
    ((import.meta as unknown as { env?: Record<string, string | undefined> }).env || {});

  return {
    googlePlayUrl: sanitizeOfficialStoreUrl(metaEnv.VITE_GOOGLE_PLAY_URL, 'google_play'),
    appleAppStoreUrl: sanitizeOfficialStoreUrl(
      metaEnv.VITE_APPLE_APP_STORE_URL,
      'apple_app_store'
    ),
  };
}

export function resolvePrimaryInstallAction(params: {
  environment: InstallEnvironment;
  stores: ConfiguredStoreUrls;
  hasDeferredPwaPrompt: boolean;
}): PrimaryInstallAction {
  const { environment, stores, hasDeferredPwaPrompt } = params;

  // Direct native store redirect on mobile when official store link is configured
  if (environment.platform === 'android' && stores.googlePlayUrl) {
    return {
      type: 'redirect_store',
      store: 'google_play',
      url: stores.googlePlayUrl,
    };
  }

  if (environment.platform === 'ios' && stores.appleAppStoreUrl) {
    return {
      type: 'redirect_store',
      store: 'apple_app_store',
      url: stores.appleAppStoreUrl,
    };
  }

  // In-app browsers (Instagram / WhatsApp) block PWA installation: show clear visual dialog
  if (environment.isInAppBrowser) {
    return { type: 'open_visual_dialog' };
  }

  // 1-tap native Android/Desktop browser installation sheet
  if (hasDeferredPwaPrompt) {
    return { type: 'trigger_native_pwa_prompt' };
  }

  return { type: 'open_visual_dialog' };
}

export function getInstallButtonSubtitle(params: {
  environment: InstallEnvironment;
  stores: ConfiguredStoreUrls;
  hasDeferredPwaPrompt: boolean;
}): string {
  const { environment, stores, hasDeferredPwaPrompt } = params;
  if (environment.isStandalone) {
    return 'App instalada en este dispositivo ✓';
  }
  if (environment.platform === 'android' && stores.googlePlayUrl) {
    return 'Abrir directo en Google Play';
  }
  if (environment.platform === 'ios' && stores.appleAppStoreUrl) {
    return 'Abrir directo en App Store';
  }
  if (hasDeferredPwaPrompt) {
    return 'Instalación directa en 1 toque';
  }
  if (environment.platform === 'ios') {
    return 'Disponible para iPhone y iPad';
  }
  if (environment.platform === 'android') {
    return 'Disponible para Android';
  }
  return 'Abrir directo en Android o iPhone';
}
