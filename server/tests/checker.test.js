import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { performCheck } from '../src/services/checker.js';

let server;
let base;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/ok') return res.end('fine');
    if (req.url === '/redirect') {
      res.writeHead(302, { location: 'http://169.254.169.254/' });
      return res.end();
    }
    if (req.url === '/error') {
      res.writeHead(500);
      return res.end();
    }
    if (req.url === '/slow') return setTimeout(() => res.end('late'), 2000);
    res.writeHead(404);
    return res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

// The test server runs on localhost, so these opt in to private targets.
const opts = { allowPrivate: true, timeoutMs: 500 };

describe('performCheck', () => {
  it('reports a 200 as up with a response time', async () => {
    const result = await performCheck(`${base}/ok`, opts);
    expect(result).toMatchObject({ ok: true, statusCode: 200, error: null });
    expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('counts a redirect as up without following it', async () => {
    const result = await performCheck(`${base}/redirect`, opts);
    expect(result).toMatchObject({ ok: true, statusCode: 302 });
  });

  it('reports a 5xx as down', async () => {
    const result = await performCheck(`${base}/error`, opts);
    expect(result).toMatchObject({ ok: false, statusCode: 500, error: 'HTTP 500' });
  });

  it('times out slow responses', async () => {
    const result = await performCheck(`${base}/slow`, opts);
    expect(result).toMatchObject({ ok: false, statusCode: null, error: 'Timed out after 500ms' });
  });

  it('reports connection failures instead of throwing', async () => {
    const result = await performCheck('http://127.0.0.1:1/', opts);
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/ECONNREFUSED/);
  });

  it('blocks private IP literals when private targets are not allowed', async () => {
    const result = await performCheck(`${base}/ok`, { timeoutMs: 500 });
    expect(result).toMatchObject({ ok: false, error: 'Blocked private address 127.0.0.1' });
  });

  it('blocks hostnames that resolve to private addresses', async () => {
    const port = server.address().port;
    const result = await performCheck(`http://localhost:${port}/ok`, { timeoutMs: 500 });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/Blocked private address/);
  });
});
