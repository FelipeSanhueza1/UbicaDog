import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  classifyGpsAccuracy,
  formatGpsAccuracyFeedback,
  normalizeChileanStreetQuery,
  getUserCoordinates,
} from '../../services/geoService';

describe('Frontend Progressive GPS & Chilean Address Normalization', () => {
  const originalGeolocation = navigator.geolocation;

  afterEach(() => {
    Object.defineProperty(navigator, 'geolocation', {
      value: originalGeolocation,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it('classifies GPS accuracy meters into high, medium, and approximate tiers', () => {
    expect(classifyGpsAccuracy(12)).toBe('high');
    expect(classifyGpsAccuracy(35)).toBe('high');
    expect(classifyGpsAccuracy(80)).toBe('medium');
    expect(classifyGpsAccuracy(450)).toBe('approximate');

    const feedbackHigh = formatGpsAccuracyFeedback({
      lat: -33.4372,
      lng: -70.627,
      accuracy: 14,
      precisionLevel: 'high',
    });
    expect(feedbackHigh.severity).toBe('success');
    expect(feedbackHigh.label).toContain('±14 m');

    const feedbackApprox = formatGpsAccuracyFeedback({
      lat: -33.4372,
      lng: -70.627,
      accuracy: 650,
      precisionLevel: 'approximate',
    });
    expect(feedbackApprox.severity).toBe('warning');
    expect(feedbackApprox.label).toContain('Señal aproximada');
  });

  it('normalizes common Chilean street abbreviations cleanly', () => {
    expect(normalizeChileanStreetQuery('Av. Providencia #1240')).toBe('Avenida Providencia 1240');
    expect(normalizeChileanStreetQuery('pje los aromos 88')).toBe('Pasaje los aromos 88');
    expect(normalizeChileanStreetQuery('Gral. Mackenna 150')).toBe('General Mackenna 150');
  });

  it('refines coarse initial watchPosition fixes to select high-accuracy satellite reading', async () => {
    const clearWatchMock = vi.fn();
    const progressUpdates: number[] = [];

    const watchPositionMock = vi.fn((onSuccess: PositionCallback) => {
      // 1st fix: coarse cell-tower fix (480m accuracy)
      setTimeout(() => {
        onSuccess({
          coords: {
            latitude: -33.45,
            longitude: -70.66,
            accuracy: 480,
          },
          timestamp: Date.now(),
        } as GeolocationPosition);
      }, 10);

      // 2nd fix: refined GPS satellite fix (16m accuracy <= 25m target)
      setTimeout(() => {
        onSuccess({
          coords: {
            latitude: -33.43721,
            longitude: -70.62705,
            accuracy: 16,
          },
          timestamp: Date.now(),
        } as GeolocationPosition);
      }, 35);

      return 77;
    });

    Object.defineProperty(navigator, 'geolocation', {
      value: {
        watchPosition: watchPositionMock,
        clearWatch: clearWatchMock,
        getCurrentPosition: vi.fn(),
      },
      configurable: true,
    });

    const result = await getUserCoordinates({
      desiredAccuracyMeters: 25,
      refinementWindowMs: 500,
      timeoutMs: 2000,
      onProgress: (c) => {
        if (c.accuracy) progressUpdates.push(c.accuracy);
      },
    });

    expect(result.lat).toBeCloseTo(-33.43721, 5);
    expect(result.accuracy).toBe(16);
    expect(result.precisionLevel).toBe('high');
    expect(progressUpdates).toEqual([480, 16]);
    expect(clearWatchMock).toHaveBeenCalledWith(77);
  });
});
