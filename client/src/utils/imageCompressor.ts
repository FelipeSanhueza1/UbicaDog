/**
 * Client-side image compression utility using HTMLCanvasElement.
 * Resizes large camera photos (5MB - 15MB) and iteratively caps payload size
 * (~120KB - 180KB for pets/sightings, ~75KB for avatars) so uploads remain fast
 * even on mobile 4G networks and free cloud tiers.
 */

export interface CompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  mimeType?: string;
  maxBytes?: number;
}

const DEFAULT_MAX_WIDTH = 960;
const DEFAULT_MAX_HEIGHT = 960;
const DEFAULT_QUALITY = 0.78;
const DEFAULT_MAX_BYTES = 180 * 1024; // ~180 KB decoded binary (~240 KB Base64)
const MIN_QUALITY = 0.48;

/**
 * Estimates the decoded binary byte size of a Base64 Data URL.
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export async function compressImage(
  fileOrDataUrl: File | string,
  options: CompressionOptions = {}
): Promise<string> {
  const {
    maxWidth = DEFAULT_MAX_WIDTH,
    maxHeight = DEFAULT_MAX_HEIGHT,
    quality = DEFAULT_QUALITY,
    mimeType = 'image/jpeg',
    maxBytes = DEFAULT_MAX_BYTES,
  } = options;

  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      let { width, height } = img;

      // Calculate proportional dimensions
      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else {
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('No se pudo inicializar el contexto de imagen.'));
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);

      // Iteratively adjust JPEG/WebP quality if photo detail pushes bytes above target cap
      let currentQuality = quality;
      let compressedDataUrl = canvas.toDataURL(mimeType, currentQuality);

      while (
        maxBytes > 0 &&
        currentQuality > MIN_QUALITY &&
        estimateDataUrlBytes(compressedDataUrl) > maxBytes
      ) {
        currentQuality = Math.max(MIN_QUALITY, Number((currentQuality - 0.1).toFixed(2)));
        compressedDataUrl = canvas.toDataURL(mimeType, currentQuality);
      }

      resolve(compressedDataUrl);
    };

    img.onerror = () => {
      reject(new Error('Error al cargar la imagen para compresión.'));
    };

    if (typeof fileOrDataUrl === 'string') {
      img.src = fileOrDataUrl;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result) {
          img.src = e.target.result as string;
        } else {
          reject(new Error('Error al leer el archivo.'));
        }
      };
      reader.onerror = () => reject(new Error('Error de lectura de archivo.'));
      reader.readAsDataURL(fileOrDataUrl);
    }
  });
}
