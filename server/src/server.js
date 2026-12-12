import mongoose from 'mongoose';
import { createApp } from './app.js';
import { config } from './config.js';
import { startScheduler } from './services/scheduler.js';

async function main() {
  await mongoose.connect(config.mongoUri);
  console.log('Connected to MongoDB');

  const server = createApp().listen(config.port, () => {
    console.log(`API listening on http://localhost:${config.port}`);
  });

  const stopScheduler = config.schedulerEnabled ? startScheduler() : () => {};
  if (config.schedulerEnabled) console.log('Check scheduler started');

  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down`);
    stopScheduler();
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
