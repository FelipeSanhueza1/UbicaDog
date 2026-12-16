import { describe, it, expect } from 'vitest';
import { shouldRetryApiError, getApiErrorMessage } from '../../services/api';
import { estimateDataUrlBytes } from '../../utils/imageCompressor';

describe('Frontend API Cold-Start Resilience & Image Compression Helpers', () => {
  describe('shouldRetryApiError', () => {
    it('retries GET requests on network drop, timeout, or 502/503/504 up to maxRetries', () => {
      expect(shouldRetryApiError({ config: { method: 'get', __retryCount: 0 } })).toBe(true);
      expect(
        shouldRetryApiError({ code: 'ECONNABORTED', config: { method: 'GET', __retryCount: 1 } })
      ).toBe(true);
      expect(
        shouldRetryApiError({ response: { status: 503 }, config: { method: 'get', __retryCount: 0 } })
      ).toBe(true);
      expect(
        shouldRetryApiError({ response: { status: 503 }, config: { method: 'get', __retryCount: 2 } })
      ).toBe(false);
    });

    it('never retries 4xx validation, auth, or domain limit responses', () => {
      for (const status of [400, 401, 403, 404, 409]) {
        expect(
          shouldRetryApiError({ response: { status }, config: { method: 'get', __retryCount: 0 } })
        ).toBe(false);
        expect(
          shouldRetryApiError({ response: { status }, config: { method: 'post', __retryCount: 0 } })
        ).toBe(false);
      }
    });

    it('retries POST only on explicit 502/503 gateway/DB errors and never on timeout (prevents duplicates)', () => {
      expect(
        shouldRetryApiError({ response: { status: 503 }, config: { method: 'post', __retryCount: 0 } })
      ).toBe(true);
      expect(
        shouldRetryApiError({ response: { status: 502 }, config: { method: 'post', __retryCount: 0 } })
      ).toBe(true);
      expect(
        shouldRetryApiError({ code: 'ECONNABORTED', config: { method: 'post', __retryCount: 0 } })
      ).toBe(false);
      expect(
        shouldRetryApiError({ config: { method: 'post', __retryCount: 0 } })
      ).toBe(false);
    });

    it('retries PUT/PATCH on 502/503/504 gateway errors', () => {
      expect(
        shouldRetryApiError({ response: { status: 504 }, config: { method: 'put', __retryCount: 0 } })
      ).toBe(true);
      expect(
        shouldRetryApiError({ response: { status: 503 }, config: { method: 'patch', __retryCount: 0 } })
      ).toBe(true);
    });
  });

  describe('getApiErrorMessage', () => {
    it('returns backend structured error message when provided', () => {
      const msg = getApiErrorMessage(
        { response: { status: 409, data: { error: 'Microchip duplicado.' } } },
        'Fallback'
      );
      expect(msg).toBe('Microchip duplicado.');
    });

    it('returns clear Spanish cold-start message on 503 and timeout', () => {
      const msg503 = getApiErrorMessage({ response: { status: 503 } }, 'Fallback');
      expect(msg503).toContain('despertando o reconectando');

      const msgTimeout = getApiErrorMessage({ code: 'ECONNABORTED' }, 'Fallback');
      expect(msgTimeout).toContain('arranque en frío');
    });
  });

  describe('estimateDataUrlBytes', () => {
    it('calculates decoded byte length accurately from Base64 Data URLs', () => {
      // "hello" -> 5 bytes -> "aGVsbG8=" (8 chars, 1 padding)
      expect(estimateDataUrlBytes('data:image/jpeg;base64,aGVsbG8=')).toBe(5);
      // "hi" -> 2 bytes -> "aGk=" (4 chars, 1 padding)
      expect(estimateDataUrlBytes('data:image/jpeg;base64,aGk=')).toBe(2);
      // "a" -> 1 byte -> "YQ==" (4 chars, 2 padding)
      expect(estimateDataUrlBytes('data:image/jpeg;base64,YQ==')).toBe(1);
    });
  });
});
