import { describe, it, expect, vi } from 'vitest';
import {
  parseImageDataUrl,
  getStorageConfigStatus,
  resolveAndStoreImage,
  ImageValidationError,
  MAX_IMAGE_BYTES,
} from '../../services/storageService.js';

const SAMPLE_JPEG_B64 = Buffer.from('fake-jpeg-bytes-1234567890').toString('base64');
const SAMPLE_JPEG_DATA_URL = `data:image/jpeg;base64,${SAMPLE_JPEG_B64}`;

describe('Media Storage Service (Supabase Storage + Transparent Fallback)', () => {
  describe('parseImageDataUrl boundary validation', () => {
    it('accepts valid JPEG, PNG and WebP data URLs and normalizes image/jpg', () => {
      const jpgParsed = parseImageDataUrl(`data:image/jpg;base64,${SAMPLE_JPEG_B64}`);
      expect(jpgParsed.mimeType).toBe('image/jpeg');
      expect(jpgParsed.extension).toBe('jpg');
      expect(jpgParsed.buffer.byteLength).toBeGreaterThan(0);

      const pngParsed = parseImageDataUrl(`data:image/png;base64,${SAMPLE_JPEG_B64}`);
      expect(pngParsed.extension).toBe('png');

      const webpParsed = parseImageDataUrl(`data:image/webp;base64,${SAMPLE_JPEG_B64}`);
      expect(webpParsed.extension).toBe('webp');
    });

    it('rejects disallowed formats such as SVG or malformed data URLs', () => {
      const svgB64 = Buffer.from('<svg></svg>').toString('base64');
      expect(() => parseImageDataUrl(`data:image/svg+xml;base64,${svgB64}`)).toThrowError(
        ImageValidationError
      );

      try {
        parseImageDataUrl(`data:image/svg+xml;base64,${svgB64}`);
      } catch (err) {
        expect(err).toBeInstanceOf(ImageValidationError);
        expect((err as ImageValidationError).code).toBe('INVALID_IMAGE_FORMAT');
        expect((err as ImageValidationError).statusCode).toBe(400);
      }

      expect(() => parseImageDataUrl('data:text/plain;base64,SGVsbG8=')).toThrowError(
        ImageValidationError
      );
    });

    it('rejects images exceeding MAX_IMAGE_BYTES (5 MB)', () => {
      const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 16, 1).toString('base64');
      try {
        parseImageDataUrl(`data:image/jpeg;base64,${oversized}`);
        expect.unreachable('Should have thrown IMAGE_TOO_LARGE');
      } catch (err) {
        expect(err).toBeInstanceOf(ImageValidationError);
        expect((err as ImageValidationError).code).toBe('IMAGE_TOO_LARGE');
      }
    });
  });

  describe('getStorageConfigStatus', () => {
    it('returns INLINE_FALLBACK when env vars are missing or placeholders', () => {
      expect(getStorageConfigStatus({}).mode).toBe('INLINE_FALLBACK');
      expect(
        getStorageConfigStatus({
          SUPABASE_URL: 'https://YOUR_PROJECT.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'placeholder_key_value_12345',
        }).mode
      ).toBe('INLINE_FALLBACK');
    });

    it('returns SUPABASE_STORAGE when real credentials are provided', () => {
      const status = getStorageConfigStatus({
        SUPABASE_URL: 'https://abcdefgh.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validsecretkey',
        SUPABASE_STORAGE_BUCKET: 'pet-photos',
      });
      expect(status.configured).toBe(true);
      expect(status.mode).toBe('SUPABASE_STORAGE');
      expect(status.bucket).toBe('pet-photos');
    });
  });

  describe('resolveAndStoreImage', () => {
    it('passes through existing HTTPS URLs without calling fetch', async () => {
      const fetchSpy = vi.fn();
      const result = await resolveAndStoreImage('https://cdn.example.com/dog.jpg', {
        folder: 'pets',
        entityId: 'pet_1',
        fetchImpl: fetchSpy as unknown as typeof fetch,
        env: {
          SUPABASE_URL: 'https://abcdefgh.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validsecretkey',
        },
      });

      expect(result.url).toBe('https://cdn.example.com/dog.jpg');
      expect(result.storedInCloud).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('keeps compressed Data URL when Supabase Storage is not configured', async () => {
      const result = await resolveAndStoreImage(SAMPLE_JPEG_DATA_URL, {
        folder: 'pets',
        entityId: 'pet_1',
        env: {},
      });
      expect(result.url).toBe(SAMPLE_JPEG_DATA_URL);
      expect(result.storedInCloud).toBe(false);
    });

    it('uploads to Supabase Storage and returns CDN public URL when configured', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => '',
      });

      const result = await resolveAndStoreImage(SAMPLE_JPEG_DATA_URL, {
        folder: 'pets',
        entityId: 'pet_42',
        fetchImpl: fetchMock as unknown as typeof fetch,
        env: {
          SUPABASE_URL: 'https://myproj.supabase.co/',
          SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validsecretkey',
          SUPABASE_STORAGE_BUCKET: 'ubicadog-media',
        },
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [calledUrl, calledInit] = fetchMock.mock.calls[0];
      expect(calledUrl).toMatch(/^https:\/\/myproj\.supabase\.co\/storage\/v1\/object\/ubicadog-media\/pets\/pet_42_/);
      expect(calledInit.method).toBe('POST');
      expect(calledInit.headers['Content-Type']).toBe('image/jpeg');

      expect(result.storedInCloud).toBe(true);
      expect(result.url).toMatch(/^https:\/\/myproj\.supabase\.co\/storage\/v1\/object\/public\/ubicadog-media\/pets\/pet_42_.*\.jpg$/);
    });

    it('falls back cleanly to inline Data URL if Supabase Storage upload fails', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        text: async () => 'Bucket unavailable',
      });

      const result = await resolveAndStoreImage(SAMPLE_JPEG_DATA_URL, {
        folder: 'sightings',
        entityId: 'sight_99',
        fetchImpl: fetchMock as unknown as typeof fetch,
        env: {
          SUPABASE_URL: 'https://myproj.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validsecretkey',
        },
      });

      expect(result.storedInCloud).toBe(false);
      expect(result.url).toBe(SAMPLE_JPEG_DATA_URL);
    });
  });
});
