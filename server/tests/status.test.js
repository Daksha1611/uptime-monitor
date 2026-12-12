import bcrypt from 'bcryptjs';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { Check } from '../src/models/Check.js';
import { Incident } from '../src/models/Incident.js';
import { Monitor } from '../src/models/Monitor.js';
import { User } from '../src/models/User.js';

const app = createApp();

const PASSWORD = 'correct-horse';

// The unique index on statusSlug must exist, or the sparse tests prove nothing.
beforeAll(async () => {
  await User.init();
});

async function registerUser(email = 'dev@example.com', name = 'Dev') {
  const res = await request(app).post('/api/auth/register').send({ name, email, password: PASSWORD });
  expect(res.status).toBe(201);
  return { token: res.body.token, user: res.body.user };
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const getStatus = (slug) => request(app).get(`/api/status/${slug}`);
const addMonitor = (owner, fields = {}) =>
  Monitor.create({ owner, name: 'API', url: 'https://1.1.1.1', ...fields });
const login = (email) => request(app).post('/api/auth/login').send({ email, password: PASSWORD });

/** An account from before status pages existed: written past Mongoose, with no slug. */
async function insertLegacyUser(email = 'legacy@example.com') {
  const { insertedId } = await User.collection.insertOne({
    name: 'Legacy',
    email,
    passwordHash: await bcrypt.hash(PASSWORD, 4),
  });
  return insertedId.toString();
}

describe('public status page', () => {
  it('works with no token, and ignores a bad one', async () => {
    const { user } = await registerUser();
    await addMonitor(user.id);

    const anonymous = await getStatus(user.statusSlug);
    expect(anonymous.status).toBe(200);
    expect(anonymous.body.monitors).toHaveLength(1);
    expect((await getStatus(user.statusSlug).set(auth('garbage'))).status).toBe(200);
  });

  it('returns exactly name, status and uptimePercent for each monitor', async () => {
    const { user } = await registerUser();
    const monitor = await addMonitor(user.id, { name: 'Website', status: 'up' });
    await Check.create({ monitor: monitor._id, ok: true, statusCode: 200, responseTimeMs: 100 });

    const res = await getStatus(user.statusSlug);

    expect(res.body).toEqual({ monitors: [{ name: 'Website', status: 'up', uptimePercent: 100 }] });
  });

  it('leaks no URL, error text, owner details or ids for a failing monitor', async () => {
    const { user } = await registerUser('owner-private@example.com', 'Ophelia Ownername');
    const url = 'https://secret-host.example.com/health?token=s3cr3t-token';
    const lastError = 'ECONNREFUSED 10.9.8.7:443';
    const checkError = 'TLS handshake failed for internal-cert';
    const cause = 'HTTP 503 from upstream-db-7';
    const monitor = await addMonitor(user.id, {
      name: 'Payments',
      url,
      status: 'down',
      consecutiveFailures: 3,
      lastCheckedAt: new Date(),
      lastStatusCode: 503,
      lastError,
    });
    const check = await Check.create({
      monitor: monitor._id,
      ok: false,
      statusCode: 503,
      responseTimeMs: 50,
      error: checkError,
    });
    const incident = await Incident.create({ monitor: monitor._id, startedAt: new Date(), cause });

    const res = await getStatus(user.statusSlug);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ monitors: [{ name: 'Payments', status: 'down', uptimePercent: 0 }] });
    const secrets = [
      url,
      'secret-host',
      's3cr3t-token',
      lastError,
      '10.9.8.7',
      checkError,
      cause,
      'owner-private@example.com',
      'Ophelia',
      'Ownername',
      user.id,
      monitor.id,
      check.id,
      incident.id,
    ];
    for (const secret of secrets) expect(res.text).not.toContain(secret);
  });

  it("shows paused monitors as 'paused' and unchecked ones as pending with no uptime", async () => {
    const { user } = await registerUser();
    await addMonitor(user.id, { name: 'A', status: 'down', active: false });
    await addMonitor(user.id, { name: 'B' });

    const res = await getStatus(user.statusSlug);

    expect(res.body.monitors).toEqual([
      { name: 'A', status: 'paused', uptimePercent: null },
      { name: 'B', status: 'pending', uptimePercent: null },
    ]);
  });

  it("lists only that user's monitors, sorted by name", async () => {
    const mine = await registerUser();
    const theirs = await registerUser('other@example.com');
    await addMonitor(mine.user.id, { name: 'Zulu' });
    await addMonitor(mine.user.id, { name: 'Alpha' });
    await addMonitor(theirs.user.id, { name: 'Not mine' });

    const res = await getStatus(mine.user.statusSlug);

    expect(res.body.monitors.map((m) => m.name)).toEqual(['Alpha', 'Zulu']);
  });

  it('returns 404 for unknown and malformed slugs', async () => {
    const { user } = await registerUser();
    const bad = [
      '0123456789abcdef', // well formed, nobody's
      user.statusSlug.slice(0, 15),
      `${user.statusSlug}0`,
      'not-a-slug',
      user.id,
      '%24ne',
    ];
    for (const value of bad) {
      const res = await getStatus(value);
      expect(res.status, value).toBe(404);
      expect(res.body, value).toEqual({ error: 'Status page not found' });
    }
  });
});

describe('undecodable addresses', () => {
  it('get a 400, not a 500', async () => {
    const res = await getStatus('%ZZ');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Bad request' });
  });
});

describe('status slugs', () => {
  it('gives each new account its own slug that stays the same', async () => {
    const first = await registerUser();
    const second = await registerUser('other@example.com');
    expect(first.user.statusSlug).toMatch(/^[0-9a-f]{16}$/);
    expect(second.user.statusSlug).not.toBe(first.user.statusSlug);

    const again = await login('dev@example.com');
    expect(again.body.user.statusSlug).toBe(first.user.statusSlug);
  });

  it('lets several accounts without a slug coexist, then gives each one on login', async () => {
    await insertLegacyUser('one@example.com');
    const id = await insertLegacyUser('two@example.com'); // would collide without a sparse index
    await addMonitor(id, { name: 'Old monitor' });

    const res = await login('two@example.com');

    expect(res.body.user.statusSlug).toMatch(/^[0-9a-f]{16}$/);
    const page = await getStatus(res.body.user.statusSlug);
    expect(page.body.monitors.map((m) => m.name)).toEqual(['Old monitor']);
    expect((await login('one@example.com')).body.user.statusSlug).not.toBe(res.body.user.statusSlug);
  });

  it('gives an already signed-in legacy account one slug, even for concurrent requests', async () => {
    const id = await insertLegacyUser();
    const headers = auth(signToken({ id, _id: id }));

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => request(app).get('/api/auth/me').set(headers)),
    );

    const slugs = responses.map((r) => r.body.user.statusSlug);
    expect(slugs[0]).toMatch(/^[0-9a-f]{16}$/);
    expect(new Set(slugs).size).toBe(1);
  });
});
