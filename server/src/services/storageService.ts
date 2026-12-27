import crypto from 'crypto';

export type MediaFolder = 'pets' | 'sightings' | 'avatars';

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB decoded limit
const DEFAULT_STORAGE_BUCKET = 'ubicadog-media';
const UPLOAD_TIMEOUT_MS = 10_000;

export class ImageValidationError extends Error {
  public readonly code: 'INVALID_IMAGE_FORMAT' | 'IMAGE_TOO_LARGE';
  public readonly statusCode: number;

  constructor(code: 'INVALID_IMAGE_FORMAT' | 'IMAGE_TOO_LARGE', message: string) {
    super(message);
    this.name = 'ImageValidationError';
    this.code = code;
    this.statusCode = 400;
  }
}

export interface ParsedImageDataUrl {
  mimeType: string;
  extension: 'jpg' | 'png' | 'webp';
  buffer: Buffer;
}

export interface StoredImageResult {
  url: string;
  storedInCloud: boolean;
  objectPath?: string;
}

export interface StorageConfigStatus {
  configured: boolean;
  mode: 'SUPABASE_STORAGE' | 'INLINE_FALLBACK';
  bucket: string;
}

function isRealEnvValue(value?: string, minLength = 10): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < minLength) return false;
  if (
    trimmed.includes('placeholder') ||
    trimmed.includes('YOUR_') ||
    trimmed.includes('TU_') ||
    trimmed.includes('<RESPALDAR')
  ) {
    return false;
  }
  return true;
}

export function getStorageConfigStatus(env: NodeJS.ProcessEnv = process.env): StorageConfigStatus {
  const rawUrl = env.SUPABASE_URL?.trim();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = env.SUPABASE_STORAGE_BUCKET?.trim() || DEFAULT_STORAGE_BUCKET;

  const hasValidUrl = Boolean(rawUrl && /^https?:\/\/.+/i.test(rawUrl) && isRealEnvValue(rawUrl, 12));
  const hasValidKey = isRealEnvValue(serviceKey, 20);
  const configured = hasValidUrl && hasValidKey;

  return {
    configured,
    mode: configured ? 'SUPABASE_STORAGE' : 'INLINE_FALLBACK',
    bucket,
  };
}

/**
 * Inspects binary magic bytes (file signature) to prevent disguised scripts/polyglots
 * ("web shell disguised as photo" — OWASP unrestricted file upload mitigation).
 */
export function detectImageMagicBytes(
  buffer: Buffer
): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  // JPEG: FF D8 FF
  if (
    buffer.byteLength >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" [4-byte length] "WEBP"
  if (
    buffer.byteLength >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Validates and decodes an image Data URL (`data:image/jpeg;base64,...`).
 * Blocks non-raster formats (such as SVG), disguised script/web-shell payloads,
 * and payloads exceeding MAX_IMAGE_BYTES.
 */
export function parseImageDataUrl(dataUrl: string): ParsedImageDataUrl {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new ImageValidationError(
      'INVALID_IMAGE_FORMAT',
      'Formato de imagen no válido. Usa una foto en formato JPG, PNG o WebP.'
    );
  }

  let mimeType = match[1].toLowerCase();
  if (mimeType === 'image/jpg') {
    mimeType = 'image/jpeg';
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    throw new ImageValidationError(
      'INVALID_IMAGE_FORMAT',
      'Solo se admiten imágenes JPG, PNG o WebP.'
    );
  }

  const base64Payload = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Payload, 'base64');

  if (buffer.byteLength === 0) {
    throw new ImageValidationError(
      'INVALID_IMAGE_FORMAT',
      'La imagen enviada está vacía o dañada.'
    );
  }

  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new ImageValidationError(
      'IMAGE_TOO_LARGE',
      'La imagen supera el límite máximo permitido de 5 MB.'
    );
  }

  const detectedMagicMime = detectImageMagicBytes(buffer);
  if (!detectedMagicMime) {
    throw new ImageValidationError(
      'INVALID_IMAGE_FORMAT',
      'El contenido binario del archivo no corresponde a una imagen válida (JPG, PNG o WebP).'
    );
  }

  const effectiveMime = detectedMagicMime;
  const extension: 'jpg' | 'png' | 'webp' =
    effectiveMime === 'image/png' ? 'png' : effectiveMime === 'image/webp' ? 'webp' : 'jpg';

  return { mimeType: effectiveMime, extension, buffer };
}

function sanitizeSegment(raw?: string): string {
  if (!raw) return 'img';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return cleaned || 'img';
}

/**
 * Resolves an image input:
 * - Existing HTTP(S) URLs pass through unchanged without extra I/O.
 * - Base64 Data URLs are validated; if Supabase Storage credentials are configured,
 *   the binary is uploaded to the public CDN bucket and its public URL is returned.
 * - If Supabase Storage is not configured or transiently unavailable, falls back
 *   transparently to storing the compressed Data URL so saves never break.
 */
export async function resolveAndStoreImage(
  imageInput: string | undefined | null,
  options: {
    folder: MediaFolder;
    entityId?: string;
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
  }
): Promise<StoredImageResult> {
  const trimmed = typeof imageInput === 'string' ? imageInput.trim() : '';
  if (!trimmed) {
    return { url: '', storedInCloud: false };
  }

  // Already a hosted URL or relative asset -> nothing to upload
  if (!trimmed.startsWith('data:')) {
    return { url: trimmed, storedInCloud: false };
  }

  // Validate format & size even in fallback mode (boundary validation)
  const parsed = parseImageDataUrl(trimmed);

  const env = options.env || process.env;
  const status = getStorageConfigStatus(env);
  if (!status.configured) {
    return { url: trimmed, storedInCloud: false };
  }

  const supabaseUrl = env.SUPABASE_URL!.trim().replace(/\/+$/, '');
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  const bucket = status.bucket;
  const randomSuffix = crypto.randomBytes(6).toString('hex');
  const safeEntity = sanitizeSegment(options.entityId);
  const objectPath = `${options.folder}/${safeEntity}_${Date.now()}_${randomSuffix}.${parsed.extension}`;
  const uploadUrl = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;
  const publicUrl = `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;

  const fetchFn = options.fetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);

  try {
    const response = await fetchFn(uploadUrl, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': parsed.mimeType,
        'x-upsert': 'true',
        'cache-control': '31536000',
      },
      body: new Uint8Array(parsed.buffer),
      signal: controller.signal,
    });

    if (response.ok) {
      return {
        url: publicUrl,
        storedInCloud: true,
        objectPath,
      };
    }

    const errText = await response.text().catch(() => '');
    console.warn(
      `⚠️ [Storage] Supabase Storage respondió ${response.status} al subir ${objectPath}. Usando fallback inline.`,
      errText.slice(0, 200)
    );
    return { url: trimmed, storedInCloud: false };
  } catch (err) {
    console.warn(
      `⚠️ [Storage] Error de red/timeout subiendo ${objectPath} a Supabase Storage. Usando fallback inline.`,
      err instanceof Error ? err.message : err
    );
    return { url: trimmed, storedInCloud: false };
  } finally {
    clearTimeout(timer);
  }
}
