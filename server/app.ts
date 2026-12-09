import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getDatabaseStatus } from './db/connect.js';
import {
  applyCorsPolicy,
  applyResponseCompression,
  applySecurityHeaders,
  createRateLimiter,
  sanitizeRequestInputs,
} from './middleware/security.js';
import { adminRouter } from './routes/admin.js';
import { incidentsRouter } from './routes/incidents.js';
import { mapsRouter } from './routes/maps.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(applySecurityHeaders);
  app.use(applyCorsPolicy);
  app.use(applyResponseCompression);
  app.use(express.json({ limit: '2mb' }));
  app.use(sanitizeRequestInputs);

  const mapsRateLimiter = createRateLimiter({
    keyPrefix: 'maps',
    windowMs: 60 * 1000,
    max: 60,
    message: 'Too many nearby-services map requests. Please wait a moment.',
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'rescuebridge',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      database: getDatabaseStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/incidents', incidentsRouter);
  app.use('/api/maps', mapsRateLimiter, mapsRouter);
  app.use('/api/admin', adminRouter);

  // Serve built frontend static assets in production (Cloud Run)
  const clientDistDir = path.resolve(__dirname, '..', 'dist');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir, { maxAge: '1d' }));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  // Global error handler — never leak raw stack traces to clients
  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
      const syntaxErr = err as { type?: string; status?: number };
      if (syntaxErr?.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Malformed JSON request payload.' });
        return;
      }
      if (syntaxErr?.type === 'entity.too.large') {
        res.status(413).json({ error: 'Request payload exceeds size limit.' });
        return;
      }
      console.error(
        '[server] Unhandled route error:',
        err instanceof Error ? err.message : 'Unknown error'
      );
      res.status(500).json({ error: 'Unexpected server error occurred.' });
    }
  );

  return app;
}
