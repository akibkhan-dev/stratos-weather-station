import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiNotFoundHandler, errorHandler } from './server/middleware/errorHandler.ts';
import { requestLogger } from './server/middleware/requestLogger.ts';
import { requestTimer } from './server/middleware/requestTimer.ts';
import { reportsRouter } from './server/routes/reportsRouter.ts';
import { systemRouter } from './server/routes/systemRouter.ts';
import { weatherRouter } from './server/routes/weatherRouter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

/**
 * Resolves the production frontend build directory (`dist/index.html`).
 * If Render or another host skipped `npm run build` during the build phase,
 * executes a real Vite production build once before serving traffic.
 */
async function ensureProductionFrontendBuild(): Promise<{
  distDir: string;
  indexHtmlPath: string;
  ready: boolean;
}> {
  const candidates = [
    path.resolve(__dirname, 'dist'),
    path.resolve(process.cwd(), 'dist'),
  ];

  for (const dir of candidates) {
    const indexPath = path.join(dir, 'index.html');
    if (fs.existsSync(indexPath)) {
      return { distDir: dir, indexHtmlPath: indexPath, ready: true };
    }
  }

  const targetDistDir = path.resolve(__dirname, 'dist');
  const targetIndexPath = path.join(targetDistDir, 'index.html');

  console.warn(
    `[Frontend] Production bundle not found at ${targetIndexPath}. Building Vite production bundle now...`
  );

  try {
    const { build } = await import('vite');
    await build({
      root: __dirname,
      logLevel: 'info',
    });

    if (fs.existsSync(targetIndexPath)) {
      console.log(`[Frontend] Built production bundle successfully at ${targetDistDir}`);
      return { distDir: targetDistDir, indexHtmlPath: targetIndexPath, ready: true };
    }
  } catch (err) {
    console.error('[Frontend] Automatic production build failed:', err);
  }

  return { distDir: targetDistDir, indexHtmlPath: targetIndexPath, ready: false };
}

async function startServer(): Promise<void> {
  const app = express();

  // Trust Render / Cloud reverse proxy for accurate HTTPS protocol & client handling
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Production-safe response headers (explicitly permitting same-origin Geolocation over HTTPS)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self)');
    next();
  });

  // 1. Custom timing & privacy-safe logging middleware
  app.use(requestTimer);
  app.use(requestLogger);

  // 2. Built-in JSON & URL-encoded form parsers
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // 3. Static file serving for public/ assets (including /js/*.js modular architecture)
  const publicDir = path.resolve(__dirname, 'public');
  if (fs.existsSync(publicDir)) {
    app.use(
      express.static(publicDir, {
        maxAge: isProd ? '1h' : 0,
      })
    );
  }

  // 4. Modular Express API routers
  app.use('/api', weatherRouter);
  app.use('/api', reportsRouter);
  app.use('/api', systemRouter);

  // 5. Dedicated 404 handler for unknown /api/* routes
  app.use('/api', apiNotFoundHandler);

  // 6. Frontend serving: Vite middleware in development, built dist/ through Express in production
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const frontend = await ensureProductionFrontendBuild();

    if (frontend.ready) {
      console.log(`[Frontend] Serving production React build from ${frontend.distDir}`);
      app.use(
        express.static(frontend.distDir, {
          maxAge: '1h',
          index: 'index.html',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );

      // SPA fallback for client routes (Express automatically supports both GET and HEAD)
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(frontend.indexHtmlPath);
      });
    } else {
      console.error(
        `[Frontend] Unable to locate or build ${frontend.indexHtmlPath}. Returning HTTP 503 for non-API routes.`
      );
      app.get('*', (_req, res) => {
        res
          .status(503)
          .send(
            'Frontend production build is unavailable. Ensure "npm run build" completes during deployment.'
          );
      });
    }
  }

  // 7. Centralized error handling middleware (must be registered last)
  app.use(errorHandler);

  const server = app.listen(PORT, HOST, () => {
    console.log(
      `Stratos Weather (${isProd ? 'production' : 'development'}) listening on http://${HOST}:${PORT}`
    );
  });

  // Graceful shutdown for Render zero-downtime deploys and container lifecycle signals
  const shutdown = (signal: string) => {
    console.log(`[${signal}] Shutting down Stratos Weather gracefully...`);
    server.close((err) => {
      if (err) {
        console.error('Error while closing HTTP server:', err);
        process.exit(1);
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start Express server:', err);
  process.exit(1);
});
