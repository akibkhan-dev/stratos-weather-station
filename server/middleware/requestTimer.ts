import type { NextFunction, Request, Response } from 'express';

/**
 * Request Timer Middleware
 * Measures exact request execution duration in milliseconds and exposes
 * the timing metric via the `X-Response-Time` HTTP header and `res.locals`.
 */
export function requestTimer(req: Request, res: Response, next: NextFunction): void {
  const startNs = process.hrtime.bigint();
  res.locals.requestStartNs = startNs;

  const originalEnd = res.end.bind(res);
  res.end = function (...args: Parameters<Response['end']>) {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    res.locals.responseTimeMs = Number(durationMs.toFixed(2));
    if (!res.headersSent) {
      res.setHeader('X-Response-Time', `${res.locals.responseTimeMs}ms`);
    }
    return originalEnd(...args);
  } as Response['end'];

  next();
}
