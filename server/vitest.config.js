import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: { NODE_ENV: 'test', ALLOW_PRIVATE_TARGETS: 'false' },
    setupFiles: ['./tests/setup.js'],
    // Test files share one in-memory MongoDB per worker; run files serially
    // so collections are not cleared underneath another file.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 120000, // the first run downloads a MongoDB binary
  },
});
