import { describe, it, expect } from 'vitest';
import { resolveMapEngine } from '../../components/Map/UbicaMap';
import {
  isGoogleMapsConfigured,
  loadGoogleMapsSdk,
  getConfiguredGoogleMapsApiKey,
} from '../../services/geoService';

describe('Google Maps Visual Engine & Automatic Leaflet Fallback', () => {
  it('selects Google Maps when API key is configured and authentication succeeded', () => {
    expect(
      resolveMapEngine({ googleApiKeyConfigured: true, googleAuthFailed: false })
    ).toBe('google');
  });

  it('falls back cleanly to Leaflet when API key is missing or auth fails (gm_authFailure)', () => {
    expect(
      resolveMapEngine({ googleApiKeyConfigured: false, googleAuthFailed: false })
    ).toBe('leaflet');
    expect(
      resolveMapEngine({ googleApiKeyConfigured: true, googleAuthFailed: true })
    ).toBe('leaflet');
  });

  it('exports Google Maps loader helpers safely returning null when unconfigured', async () => {
    expect(typeof loadGoogleMapsSdk).toBe('function');
    expect(typeof getConfiguredGoogleMapsApiKey).toBe('function');
    expect(typeof isGoogleMapsConfigured).toBe('function');
    expect(typeof isGoogleMapsConfigured()).toBe('boolean');

    if (!isGoogleMapsConfigured()) {
      await expect(loadGoogleMapsSdk()).resolves.toBeNull();
    }
  });
});
