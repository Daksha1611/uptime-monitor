import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/**
 * GitHub Pages serves 404.html for any path it has no file for. A copy of the
 * app there lets a deep link or a refresh load the right page.
 */
const spaFallback = {
  name: 'spa-fallback',
  apply: 'build',
  enforce: 'post',
  generateBundle(_options, bundle) {
    this.emitFile({ type: 'asset', fileName: '404.html', source: bundle['index.html'].source });
  },
};

export default defineConfig(({ mode }) => {
  const demo = loadEnv(mode, process.cwd(), 'VITE_').VITE_DEMO === 'true';

  return {
    // The demo is published under the repository name on GitHub Pages.
    base: demo ? '/uptime-monitor/' : '/',
    plugins: [react(), demo && spaFallback],
    server: {
      // Forward API calls to the Express server during development, so the
      // client can use relative /api URLs in every environment.
      proxy: { '/api': 'http://localhost:5000' },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
    },
  };
});
