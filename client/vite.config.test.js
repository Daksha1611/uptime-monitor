// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import config from './vite.config.js';

const build = (demo) => {
  vi.stubEnv('VITE_DEMO', demo);
  return config({ mode: 'production', command: 'build' });
};

afterEach(() => vi.unstubAllEnvs());

describe('vite config', () => {
  it('serves the normal app from the root', () => {
    const normal = build('');

    expect(normal.base).toBe('/');
    expect(normal.plugins.filter(Boolean).map((p) => p.name)).not.toContain('spa-fallback');
  });

  it('serves the demo from /uptime-monitor/ with a 404.html fallback', () => {
    const demo = build('true');

    expect(demo.base).toBe('/uptime-monitor/');
    expect(demo.plugins.flat().filter(Boolean).map((p) => p.name)).toContain('spa-fallback');
  });
});
