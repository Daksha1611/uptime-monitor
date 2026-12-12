// Invented sample data. The .example domain is reserved, so none of these exist.

export const DEMO_USER = {
  id: 'demo-user',
  name: 'Demo Visitor',
  email: 'visitor@demo.example',
  statusSlug: 'demo',
};

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

const SERVICES = [
  { id: 'demo-shop', name: 'Moonbase Gift Shop', url: 'https://shop.moonbase.example', intervalSeconds: 60, base: 140 },
  {
    id: 'demo-dragons',
    name: 'Dragon Tracking API',
    url: 'https://api.dragons.example/health',
    intervalSeconds: 60,
    base: 230,
    broken: true,
    // Minutes before now: an outage that is still going on.
    outages: [{ from: 25, to: 0, cause: 'HTTP 503' }],
  },
  {
    id: 'demo-time',
    name: 'Time Machine Bookings',
    url: 'https://book.timemachine.example',
    intervalSeconds: 300,
    base: 310,
    outages: [{ from: 190, to: 160, cause: 'Timed out after 10000ms' }],
  },
  {
    id: 'demo-unicorn',
    name: 'Unicorn Newsletter',
    url: 'https://news.unicorn.example',
    intervalSeconds: 600,
    base: 180,
    active: false,
  },
];

export function sampleCheck(id, time, { ok, base, cause, n }) {
  const statusCode = ok ? 200 : cause.startsWith('HTTP ') ? Number(cause.slice(5)) : null;
  return {
    id: `${id}-${time}`,
    ok,
    statusCode,
    // Varies from check to check, but the same way on every visit.
    responseTimeMs: ok ? base + ((n * 37) % 90) : cause.startsWith('Timed out') ? 10000 : 45,
    error: ok ? null : cause,
    createdAt: new Date(time).toISOString(),
  };
}

/** A day of history for each service, ending at `now`. */
export function createSampleData(now) {
  return SERVICES.map(({ outages = [], broken = false, active = true, base, ...service }) => {
    const step = service.intervalSeconds * 1000;
    // A paused monitor stopped being checked a few hours ago.
    const newest = now - (active ? step / 2 : 3 * 60 * MINUTE);
    const checks = []; // newest first, like the API
    for (let n = 0; n * step < DAY; n += 1) {
      const time = newest - n * step;
      const outage = outages.find((o) => time >= now - o.from * MINUTE && time <= now - o.to * MINUTE);
      checks.push(sampleCheck(service.id, time, { ok: !outage, base, cause: outage?.cause, n }));
    }

    const incidents = outages.map((o, i) => ({
      id: `${service.id}-incident-${i}`,
      cause: o.cause,
      startedAt: new Date(now - o.from * MINUTE).toISOString(),
      resolvedAt: o.to === 0 ? null : new Date(now - o.to * MINUTE).toISOString(),
    }));

    return {
      ...service,
      base,
      broken,
      active,
      status: broken ? 'down' : 'up',
      consecutiveFailures: broken ? checks.findIndex((c) => c.ok) : 0,
      nextAt: newest + step,
      checks,
      incidents,
    };
  });
}
