import type { NextFunction, Request, Response } from 'express';

/**
 * Redacts precise GPS coordinates (`lat`, `lon`) from logged URLs
 * so user location privacy is never leaked into server logs.
 */
function sanitizePathForLogs(originalUrl: string): string {
  try {
    const parsed = new URL(originalUrl, 'http://localhost');
    if (parsed.searchParams.has('lat')) parsed.searchParams.set('lat', '[redacted]');
    if (parsed.searchParams.has('lon')) parsed.searchParams.set('lon', '[redacted]');
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return originalUrl.split('?')[0];
  }
}

/**
 * Custom Request Logger Middleware
 * Logs HTTP method, privacy-safe path, response status code, and timing.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const timestamp = new Date().toISOString();

  res.on('finish', () => {
    const startNs = res.locals.requestStartNs as bigint | undefined;
    const durationMs =
      typeof res.locals.responseTimeMs === 'number'
        ? res.locals.responseTimeMs
        : startNs
          ? Number((Number(process.hrtime.bigint() - startNs) / 1_000_000).toFixed(2))
          : 0;

    // Only log API and root document requests to keep logs readable
    if (req.path.startsWith('/api') || req.path === '/' || req.path.startsWith('/js/')) {
      const safePath = sanitizePathForLogs(req.originalUrl);
      console.log(`[${timestamp}] ${req.method} ${safePath} -> ${res.statusCode} (${durationMs}ms)`);
    }
  });

  next();
}
