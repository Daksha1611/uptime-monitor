import 'dotenv/config';

const env = process.env.NODE_ENV || 'development';

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config = {
  env,
  port: Number(process.env.PORT) || 5000,
  mongoUri: required('MONGO_URI', env === 'production' ? undefined : 'mongodb://127.0.0.1:27017/uptime-monitor'),
  // A fixed dev secret keeps local setup simple; production must set its own.
  jwtSecret: required('JWT_SECRET', env === 'production' ? undefined : 'dev-only-secret'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  // Lets you monitor localhost / LAN targets during local development.
  // Keep false anywhere the app is reachable by other people (SSRF protection).
  allowPrivateTargets: process.env.ALLOW_PRIVATE_TARGETS === 'true',
  schedulerEnabled: process.env.SCHEDULER_ENABLED !== 'false' && env !== 'test',
  schedulerTickMs: Number(process.env.SCHEDULER_TICK_MS) || 5000,
  checkTimeoutMs: Number(process.env.CHECK_TIMEOUT_MS) || 10000,
};
