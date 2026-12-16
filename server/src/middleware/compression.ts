import { Request, Response, NextFunction } from 'express';
import zlib from 'zlib';

const DEFAULT_THRESHOLD_BYTES = 1024;

function isCompressibleContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  return (
    lower.includes('application/json') ||
    lower.includes('text/') ||
    lower.includes('application/javascript') ||
    lower.includes('image/svg+xml')
  );
}

/**
 * Lightweight zero-dependency gzip compression middleware for JSON/text API responses.
 * Reduces bandwidth significantly when payloads contain pet lists, sightings, or inline photos.
 */
export function gzipCompressionMiddleware(thresholdBytes = DEFAULT_THRESHOLD_BYTES) {
  return (req: Request, res: Response, next: NextFunction) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!acceptEncoding.includes('gzip') || req.method === 'HEAD') {
      return next();
    }

    const originalSend = res.send.bind(res);

    res.send = ((body?: unknown): Response => {
      // Avoid double compression or compressing empty/redirect/not-modified responses
      if (
        res.headersSent ||
        res.getHeader('Content-Encoding') ||
        res.statusCode === 204 ||
        res.statusCode === 304 ||
        body === undefined ||
        body === null
      ) {
        return originalSend(body);
      }

      let rawBuffer: Buffer | null = null;
      let contentType = String(res.getHeader('Content-Type') || '');

      if (Buffer.isBuffer(body)) {
        rawBuffer = body;
      } else if (typeof body === 'string') {
        rawBuffer = Buffer.from(body, 'utf8');
        if (!contentType) {
          contentType = 'text/html; charset=utf-8';
        }
      } else if (typeof body === 'object') {
        rawBuffer = Buffer.from(JSON.stringify(body), 'utf8');
        if (!contentType) {
          contentType = 'application/json; charset=utf-8';
          res.setHeader('Content-Type', contentType);
        }
      }

      if (
        !rawBuffer ||
        rawBuffer.byteLength < thresholdBytes ||
        (contentType && !isCompressibleContentType(contentType))
      ) {
        return originalSend(body);
      }

      try {
        const compressed = zlib.gzipSync(rawBuffer, { level: zlib.constants.Z_BEST_SPEED });
        // Only send compressed payload if it actually saves bytes
        if (compressed.byteLength >= rawBuffer.byteLength) {
          return originalSend(body);
        }

        if (contentType) {
          res.setHeader('Content-Type', contentType);
        }
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.removeHeader('Content-Length');
        return originalSend(compressed);
      } catch {
        return originalSend(body);
      }
    }) as Response['send'];

    return next();
  };
}
