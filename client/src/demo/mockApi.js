// Stands in for the server in the demo: same methods and response shapes as the
// real client in api.js, held in memory, with no network requests.
import { ApiError } from '../errors.js';
import { validateMonitor } from '../utils/validation.js';
import { createSampleData, DEMO_USER, sampleCheck } from './data.js';

const DAY = 24 * 60 * 60 * 1000;
const FAILURE_THRESHOLD = 3; // as on the server
const MAX_MONITORS = 20; // as on the server
const MAX_CHECKS = 3000;

/** Applies one check the way the server does: state, then incidents. */
function record(monitor, time) {
  const check = sampleCheck(monitor.id, time, {
    ok: !monitor.broken,
    base: monitor.base,
    cause: 'HTTP 503',
    n: monitor.checks.length,
  });
  // Two checks in the same millisecond must not share an id.
  if (monitor.checks[0]?.id === check.id) check.id += `-${monitor.checks.length}`;
  monitor.checks = [check, ...monitor.checks].slice(0, MAX_CHECKS);

  monitor.consecutiveFailures = check.ok ? 0 : monitor.consecutiveFailures + 1;
  if (check.ok) {
    monitor.status = 'up';
    for (const incident of monitor.incidents) incident.resolvedAt ??= check.createdAt;
  } else if (monitor.status !== 'down' && monitor.consecutiveFailures >= FAILURE_THRESHOLD) {
    monitor.status = 'down';
    monitor.incidents.unshift({
      id: `${check.id}-incident`,
      cause: check.error,
      startedAt: check.createdAt,
      resolvedAt: null,
    });
  }
  return check;
}

function stats(monitor) {
  const recent = monitor.checks.filter((c) => Date.parse(c.createdAt) >= Date.now() - DAY);
  const up = recent.filter((c) => c.ok);
  return {
    totalChecks: recent.length,
    uptimePercent: recent.length ? Math.round((up.length / recent.length) * 10000) / 100 : null,
    avgResponseTimeMs: up.length ? Math.round(up.reduce((sum, c) => sum + c.responseTimeMs, 0) / up.length) : null,
  };
}

/** What the API returns for a monitor, without the mock's own bookkeeping. */
function view(monitor) {
  const newest = monitor.checks[0];
  return {
    id: monitor.id,
    name: monitor.name,
    url: monitor.url,
    intervalSeconds: monitor.intervalSeconds,
    active: monitor.active,
    status: monitor.status,
    consecutiveFailures: monitor.consecutiveFailures,
    lastCheckedAt: newest?.createdAt ?? null,
    lastResponseTimeMs: newest?.responseTimeMs ?? null,
    lastStatusCode: newest?.statusCode ?? null,
    lastError: newest?.error ?? null,
  };
}

function assertValid(values) {
  const details = Object.entries(validateMonitor(values)).map(([field, message]) => ({ field, message }));
  if (details.length) throw new ApiError(400, 'Validation failed', details);
}

export function createMockApi() {
  let monitors = null;
  let created = 0;

  /** The sample data, with any checks that have come due since the last read. */
  function current() {
    const now = Date.now();
    monitors ??= createSampleData(now);
    for (const monitor of monitors) {
      if (!monitor.active) continue;
      const step = monitor.intervalSeconds * 1000;
      // After a long sleep, only fill in the most recent hundred.
      monitor.nextAt = Math.max(monitor.nextAt, now - 100 * step);
      for (; monitor.nextAt <= now; monitor.nextAt += step) record(monitor, monitor.nextAt);
    }
    return monitors;
  }

  function find(id) {
    const monitor = current().find((m) => m.id === id);
    if (!monitor) throw new ApiError(404, 'Monitor not found');
    return monitor;
  }

  const session = async () => ({ token: 'demo', user: { ...DEMO_USER } });

  return {
    register: session,
    login: session,
    me: async () => ({ user: { ...DEMO_USER } }),

    async getStatus(slug) {
      if (slug !== DEMO_USER.statusSlug) throw new ApiError(404, 'Status page not found');
      return {
        monitors: [...current()]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((m) => ({
            name: m.name,
            status: m.active ? m.status : 'paused',
            uptimePercent: stats(m).uptimePercent,
          })),
      };
    },

    async listMonitors() {
      return { monitors: current().map((m) => ({ ...view(m), stats24h: stats(m) })) };
    },

    async getMonitor(id) {
      const monitor = find(id);
      return { monitor: { ...view(monitor), stats24h: stats(monitor) } };
    },

    async createMonitor({ name, url, intervalSeconds = 60 }) {
      assertValid({ name, url });
      if (current().length >= MAX_MONITORS) {
        throw new ApiError(400, `You can have at most ${MAX_MONITORS} monitors`);
      }
      created += 1;
      const monitor = {
        id: `demo-new-${created}`,
        name,
        url,
        intervalSeconds,
        base: 160,
        broken: false,
        active: true,
        status: 'pending',
        consecutiveFailures: 0,
        nextAt: Date.now() + 3000,
        checks: [],
        incidents: [],
      };
      monitors.unshift(monitor);
      return { monitor: view(monitor) };
    },

    async updateMonitor(id, changes) {
      const monitor = find(id);
      assertValid({ name: monitor.name, url: monitor.url, ...changes });
      if (changes.url && changes.url !== monitor.url) {
        // A new target says nothing about the old one's health: start fresh.
        Object.assign(monitor, { status: 'pending', consecutiveFailures: 0, broken: false });
        for (const incident of monitor.incidents) incident.resolvedAt ??= new Date().toISOString();
      }
      if (changes.active === true && !monitor.active) monitor.nextAt = Date.now();
      Object.assign(monitor, changes);
      return { monitor: view(monitor) };
    },

    async deleteMonitor(id) {
      const monitor = find(id);
      monitors = monitors.filter((m) => m !== monitor);
      return null;
    },

    async runCheck(id) {
      const monitor = find(id);
      const check = record(monitor, Date.now());
      return { check: { ...check }, monitor: view(monitor) };
    },

    async listChecks(id, limit = 50) {
      return { checks: find(id).checks.slice(0, limit).map((c) => ({ ...c })) };
    },

    async listIncidents(id) {
      return {
        incidents: find(id).incidents.map((i) => ({
          ...i,
          durationMs: i.resolvedAt ? Date.parse(i.resolvedAt) - Date.parse(i.startedAt) : null,
        })),
      };
    },
  };
}
