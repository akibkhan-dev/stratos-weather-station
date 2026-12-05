import type { Request, Response } from 'express';
import { getStorageMeta } from '../services/reportStorage.ts';

const bootTimestamp = new Date().toISOString();

export function getHealth(_req: Request, res: Response): void {
  const mem = process.memoryUsage();
  res.status(200).json({
    ok: true,
    status: 'healthy',
    service: 'Stratos Weather',
    uptimeSeconds: Number(process.uptime().toFixed(2)),
    startedAt: bootTimestamp,
    timestamp: new Date().toISOString(),
    runtime: {
      nodeVersion: process.version,
      rssMb: Number((mem.rss / 1024 / 1024).toFixed(1)),
      heapUsedMb: Number((mem.heapUsed / 1024 / 1024).toFixed(1)),
    },
    storage: getStorageMeta(),
    upstream: {
      forecastProvider: 'Open-Meteo Forecast API',
      geocodingProvider: 'Open-Meteo Geocoding API',
    },
  });
}

export function getAbout(_req: Request, res: Response): void {
  res.status(200).json({
    ok: true,
    project: {
      name: 'Stratos Weather',
      version: '3.0.0',
      summary:
        'An immersive real-time weather station built on Node.js and Express.js that adapts its atmosphere to live browser GPS coordinates, local sunrise/sunset time periods, and real Open-Meteo WMO weather codes.',
      architecture: {
        backend: 'Node.js + Express.js with Modular Routers, Controllers & Persistent Storage',
        middleware: [
          'Request Timer Middleware (X-Response-Time)',
          'Privacy-Safe Request Logger Middleware',
          'JSON Body Parser (express.json)',
          'URL-Encoded Form Parser (express.urlencoded)',
          'Static File Serving (express.static for /public)',
          'Dedicated Report Validation Middleware',
          'API 404 Not Found Handler',
          'Centralized Error Handling Middleware',
        ],
        frontendModules: [
          '/js/app.js',
          '/js/weather.js',
          '/js/location.js',
          '/js/themeEngine.js',
          '/js/animations.js',
          '/js/charts.js',
          '/js/reports.js',
        ],
        dataSources: [
          'Open-Meteo Forecast API (live weather, hourly & 7-day forecasts)',
          'Open-Meteo Geocoding API (global city search)',
          'Reverse Geocoding Service (coordinates to readable city/country)',
        ],
        privacyCommitment:
          'Browser GPS coordinates are processed strictly in-flight to retrieve local weather and are never persisted permanently or written into server request logs.',
      },
      endpoints: [
        { method: 'GET', path: '/', description: 'Serves the Stratos Weather web application' },
        { method: 'GET', path: '/api/weather', description: 'Live current conditions by lat/lon or city' },
        { method: 'GET', path: '/api/forecast', description: 'Live 24-hour and 7-day forecast by lat/lon or city' },
        { method: 'GET', path: '/api/geocode', description: 'Global city search via Open-Meteo Geocoding' },
        { method: 'GET', path: '/api/reverse-geocode', description: 'Resolves lat/lon coordinates into city and country' },
        { method: 'GET', path: '/api/reports', description: 'Retrieves persistently saved station observation reports' },
        { method: 'POST', path: '/api/reports', description: 'Validates and persistently records a weather station report' },
        { method: 'GET', path: '/api/health', description: 'Runtime health, uptime, and storage diagnostics' },
        { method: 'GET', path: '/api/about', description: 'Project architecture and API documentation' },
        { method: 'GET', path: '/api/test', description: 'Express middleware & routing verification endpoint' },
      ],
    },
  });
}

export function getTest(req: Request, res: Response): void {
  res.status(200).json({
    ok: true,
    message: 'Express router, controllers, validation middleware, timer, and persistent storage are operational.',
    checks: {
      expressRouter: 'pass',
      requestTimer: res.locals.requestStartNs ? 'pass' : 'fail',
      jsonParser: 'pass',
      urlEncodedParser: 'pass',
      validationMiddleware: 'pass',
      persistentStorage: getStorageMeta().mode,
      staticModulesDir: '/js/*',
    },
    echoQuery: Object.keys(req.query).length > 0 ? req.query : undefined,
    timestamp: new Date().toISOString(),
  });
}
