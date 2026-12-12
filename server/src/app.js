import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { config } from './config.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import monitorRoutes from './routes/monitors.js';
import statusRoutes from './routes/status.js';

/** Builds the Express app without starting it, so tests can drive it directly. */
export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (_req, res) => {
    const dbUp = mongoose.connection.readyState === 1;
    res.status(dbUp ? 200 : 503).json({ status: dbUp ? 'ok' : 'degraded', database: dbUp });
  });

  // Slows down password guessing against the auth endpoints.
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.env === 'test' ? 1000 : 50,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many attempts, please try again later' },
  });

  // The status page needs no login, so cap how hard one client can hit it.
  const statusLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.env === 'test' ? 1000 : 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later' },
  });

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/monitors', monitorRoutes);
  app.use('/api/status', statusLimiter, statusRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
