import 'dotenv/config';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';

import { pool } from './config/database.js';
import { isSmtpConfigured } from './utils/emailService.js';
import { csrfProtection } from './middleware/csrf.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';

import authRoutes from './routes/authRoutes.js';
import taskRoutes from './routes/taskRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import profileRoutes from './routes/profileRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');

const PAGES = [
  'index',
  'login',
  'register',
  'dashboard',
  'tasks',
  'calendar',
  'categories',
  'analytics',
  'profile',
  'settings',
];

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      frameguard: false,
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(express.json({ limit: '512kb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));
  app.use(cookieParser());

  // Health check endpoint (reports MySQL connectivity and SMTP readiness without leaking secrets)
  app.get('/api/health', async (_req, res) => {
    let database = 'unavailable';
    try {
      await pool.query('SELECT 1');
      database = 'connected';
    } catch {
      database = 'unavailable';
    }

    res.json({
      success: true,
      service: 'TaskFlow API',
      database,
      smtpConfigured: isSmtpConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  // Protected & public REST API routes
  app.use('/api', apiRateLimiter, csrfProtection);
  app.use('/api/auth', authRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/profile', profileRoutes);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, error: 'API endpoint not found.' });
  });

  // Serve bundled Chart.js and Lucide Icons directly from node_modules
  app.get('/vendor/chart.umd.min.js', (_req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'node_modules/chart.js/dist/chart.umd.min.js'));
  });
  app.get('/vendor/lucide.min.js', (_req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'node_modules/lucide/dist/umd/lucide.min.js'));
  });

  // Static frontend assets
  app.use('/css', express.static(path.join(FRONTEND_DIR, 'css')));
  app.use('/js', express.static(path.join(FRONTEND_DIR, 'js')));
  app.use('/assets', express.static(path.join(FRONTEND_DIR, 'assets')));

  // Root & clean page routes (both /page and /page.html)
  app.get('/', (_req, res) => {
    res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
  });

  for (const page of PAGES) {
    app.get(`/${page}`, (_req, res) => {
      res.sendFile(path.join(FRONTEND_DIR, `${page}.html`));
    });
    app.get(`/${page}.html`, (_req, res) => {
      res.sendFile(path.join(FRONTEND_DIR, `${page}.html`));
    });
  }

  // Fallback for unknown web routes
  app.use((_req, res) => {
    res.status(404).sendFile(path.join(FRONTEND_DIR, 'index.html'));
  });

  // Global Express error handler
  app.use((err, _req, res, _next) => {
    console.error('Unhandled server error:', err);
    if (res.headersSent) return;
    res.status(500).json({
      success: false,
      error: 'An unexpected server error occurred.',
    });
  });

  return app;
}

export async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  const host = '0.0.0.0';

  return await new Promise((resolve) => {
    const server = app.listen(port, host, () => {
      console.log(`TaskFlow server listening on http://${host}:${port}`);
      resolve(server);
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer();
}
