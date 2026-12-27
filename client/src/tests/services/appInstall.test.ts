import { describe, it, expect } from 'vitest';
import {
  detectInstallEnvironment,
  getConfiguredStoreUrls,
  resolvePrimaryInstallAction,
  getInstallButtonSubtitle,
} from '../../utils/appInstall';

describe('Smart Mobile App Store & PWA Install Router (appInstall.ts)', () => {
  it('redirects Android users directly to native Google Play Store when VITE_GOOGLE_PLAY_URL is configured', () => {
    const env = detectInstallEnvironment({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
      isStandaloneDisplay: false,
    });
    const stores = getConfiguredStoreUrls({
      VITE_GOOGLE_PLAY_URL: 'https://play.google.com/store/apps/details?id=cl.ubicadog.app',
    });

    const action = resolvePrimaryInstallAction({
      environment: env,
      stores,
      hasDeferredPwaPrompt: true,
    });

    expect(env.platform).toBe('android');
    expect(action).toEqual({
      type: 'redirect_store',
      store: 'google_play',
      url: 'https://play.google.com/store/apps/details?id=cl.ubicadog.app',
    });
    expect(
      getInstallButtonSubtitle({ environment: env, stores, hasDeferredPwaPrompt: true })
    ).toBe('Abrir directo en Google Play');
  });

  it('redirects iPhone / iPad users directly to native Apple App Store when VITE_APPLE_APP_STORE_URL is configured', () => {
    const env = detectInstallEnvironment({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      isStandaloneDisplay: false,
    });
    const stores = getConfiguredStoreUrls({
      VITE_APPLE_APP_STORE_URL: 'https://apps.apple.com/cl/app/ubicadog/id6730000000',
    });

    const action = resolvePrimaryInstallAction({
      environment: env,
      stores,
      hasDeferredPwaPrompt: false,
    });

    expect(env.platform).toBe('ios');
    expect(action).toEqual({
      type: 'redirect_store',
      store: 'apple_app_store',
      url: 'https://apps.apple.com/cl/app/ubicadog/id6730000000',
    });
    expect(
      getInstallButtonSubtitle({ environment: env, stores, hasDeferredPwaPrompt: false })
    ).toBe('Abrir directo en App Store');
  });

  it('rejects untrusted or placeholder store URLs so open redirects are impossible', () => {
    const stores = getConfiguredStoreUrls({
      VITE_GOOGLE_PLAY_URL: 'https://evil-phishing.example.com/ubicadog.apk',
      VITE_APPLE_APP_STORE_URL: '<OPCIONAL_APP_STORE>',
    });

    expect(stores.googlePlayUrl).toBeNull();
    expect(stores.appleAppStoreUrl).toBeNull();
  });

  it('detects Instagram and WhatsApp in-app browsers and opens visual rescue dialog when store URLs are unset', () => {
    const igEnv = detectInstallEnvironment({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0.0.0',
      isStandaloneDisplay: false,
    });
    const stores = getConfiguredStoreUrls({});

    expect(igEnv.isInAppBrowser).toBe(true);
    expect(igEnv.inAppName).toBe('Instagram');
    expect(
      resolvePrimaryInstallAction({
        environment: igEnv,
        stores,
        hasDeferredPwaPrompt: true,
      })
    ).toEqual({ type: 'open_visual_dialog' });
  });

  it('triggers 1-tap native PWA prompt on Android Chrome when store link is not yet live', () => {
    const androidEnv = detectInstallEnvironment({
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/126.0 Mobile Safari/537.36',
      isStandaloneDisplay: false,
    });
    const stores = getConfiguredStoreUrls({});

    expect(
      resolvePrimaryInstallAction({
        environment: androidEnv,
        stores,
        hasDeferredPwaPrompt: true,
      })
    ).toEqual({ type: 'trigger_native_pwa_prompt' });
  });
});
