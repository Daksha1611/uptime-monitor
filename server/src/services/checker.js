import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { isPrivateAddress, safeLookup } from './urlGuard.js';

/**
 * Performs one HTTP GET against `url` and reports what happened.
 * Never throws: network failures are a normal outcome for an uptime checker,
 * so they are returned as { ok: false, error }.
 *
 * - 2xx and 3xx count as up. Redirects are not followed, so a redirect cannot
 *   bounce the request to an internal address.
 * - Response time is measured until the response headers arrive.
 */
export function performCheck(url, { timeoutMs = 10000, allowPrivate = false } = {}) {
  return new Promise((resolve) => {
    const start = performance.now();
    const elapsed = () => Math.round(performance.now() - start);
    let settled = false;
    let timer; // declared up front: early failures call finish() before it is set
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const fail = (message) =>
      finish({ ok: false, statusCode: null, responseTimeMs: elapsed(), error: message });

    let target;
    try {
      target = new URL(url);
    } catch {
      fail('Invalid URL');
      return;
    }

    // Node skips the DNS lookup for IP literals, so check those directly.
    const host = target.hostname.replace(/^\[|\]$/g, '');
    if (!allowPrivate && net.isIP(host) && isPrivateAddress(host)) {
      fail(`Blocked private address ${host}`);
      return;
    }

    const client = target.protocol === 'https:' ? https : http;
    const req = client.request(
      target,
      {
        method: 'GET',
        headers: { 'user-agent': 'UptimeMonitor/1.0', accept: '*/*' },
        lookup: allowPrivate ? undefined : safeLookup,
      },
      (res) => {
        const statusCode = res.statusCode;
        finish({
          ok: statusCode >= 200 && statusCode < 400,
          statusCode,
          responseTimeMs: elapsed(),
          error: statusCode >= 400 ? `HTTP ${statusCode}` : null,
        });
        res.destroy(); // the body is not needed
      },
    );

    // Overall deadline covering DNS, connect, TLS and waiting for headers.
    timer = setTimeout(() => {
      fail(`Timed out after ${timeoutMs}ms`);
      req.destroy();
    }, timeoutMs);

    req.on('error', (err) => fail(err.code ? `${err.code}: ${err.message}` : err.message));
    req.end();
  });
}
