import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Check } from '../src/models/Check.js';
import { Monitor } from '../src/models/Monitor.js';

const app = createApp();

async function registerUser(email = 'dev@example.com') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Dev', email, password: 'correct-horse' });
  expect(res.status).toBe(201);
  return { token: res.body.token, user: res.body.user };
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

// A public IP literal passes URL validation without a DNS lookup.
const PUBLIC_URL = 'https://1.1.1.1';

describe('auth', () => {
  it('registers, never returns the password hash, and logs in', async () => {
    const { user } = await registerUser();
    expect(user).toMatchObject({ name: 'Dev', email: 'dev@example.com' });
    expect(user.passwordHash).toBeUndefined();

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'DEV@example.com', password: 'correct-horse' });
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();

    const me = await request(app).get('/api/auth/me').set(auth(login.body.token));
    expect(me.body.user.email).toBe('dev@example.com');
  });

  it('rejects invalid registration input with field-level errors', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: '', email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    const fields = res.body.details.map((d) => d.field).sort();
    expect(fields).toEqual(['email', 'name', 'password']);
  });

  it('rejects a duplicate email with 409', async () => {
    await registerUser();
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Dev', email: 'dev@example.com', password: 'correct-horse' });
    expect(res.status).toBe(409);
  });

  it('gives the same error for unknown email and wrong password', async () => {
    await registerUser();
    const wrongPw = await request(app)
      .post('/api/auth/login')
      .send({ email: 'dev@example.com', password: 'wrong-password' });
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ghost@example.com', password: 'wrong-password' });
    expect(wrongPw.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrongPw.body.error).toBe(unknown.body.error);
  });

  it('rejects missing and invalid tokens', async () => {
    expect((await request(app).get('/api/monitors')).status).toBe(401);
    const bad = await request(app).get('/api/monitors').set(auth('garbage'));
    expect(bad.status).toBe(401);
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not valid JSON/);
  });
});

describe('monitors', () => {
  let token;
  beforeEach(async () => {
    ({ token } = await registerUser());
  });

  it('creates, lists, updates and deletes a monitor', async () => {
    const created = await request(app)
      .post('/api/monitors')
      .set(auth(token))
      .send({ name: 'Cloudflare DNS', url: PUBLIC_URL, intervalSeconds: 120 });
    expect(created.status).toBe(201);
    expect(created.body.monitor).toMatchObject({ status: 'pending', intervalSeconds: 120, active: true });
    const { id } = created.body.monitor;

    const list = await request(app).get('/api/monitors').set(auth(token));
    expect(list.body.monitors).toHaveLength(1);
    expect(list.body.monitors[0].stats24h).toEqual({
      totalChecks: 0,
      uptimePercent: null,
      avgResponseTimeMs: null,
    });

    const paused = await request(app).patch(`/api/monitors/${id}`).set(auth(token)).send({ active: false });
    expect(paused.body.monitor.active).toBe(false);

    const del = await request(app).delete(`/api/monitors/${id}`).set(auth(token));
    expect(del.status).toBe(204);
    expect(await Monitor.countDocuments()).toBe(0);
  });

  it('validates monitor input', async () => {
    const res = await request(app)
      .post('/api/monitors')
      .set(auth(token))
      .send({ name: '', url: 'ftp://example.com', intervalSeconds: 5 });
    expect(res.status).toBe(400);
    expect(res.body.details.map((d) => d.field).sort()).toEqual(['intervalSeconds', 'name']);

    const badUrl = await request(app)
      .post('/api/monitors')
      .set(auth(token))
      .send({ name: 'x', url: 'ftp://example.com' });
    expect(badUrl.status).toBe(400);
    expect(badUrl.body.details[0]).toMatchObject({ field: 'url' });
  });

  it('refuses internal targets (SSRF protection)', async () => {
    for (const url of ['http://localhost:5000', 'http://169.254.169.254/latest/meta-data']) {
      const res = await request(app).post('/api/monitors').set(auth(token)).send({ name: 'x', url });
      expect(res.status).toBe(400);
      expect(res.body.details[0].message).toMatch(/Private and internal/);
    }
  });

  it('rejects an empty update', async () => {
    const { body } = await request(app)
      .post('/api/monitors')
      .set(auth(token))
      .send({ name: 'x', url: PUBLIC_URL });
    const res = await request(app).patch(`/api/monitors/${body.monitor.id}`).set(auth(token)).send({});
    expect(res.status).toBe(400);
  });

  it('returns 400 for a malformed id and 404 for an unknown one', async () => {
    expect((await request(app).get('/api/monitors/not-an-id').set(auth(token))).status).toBe(400);
    const missing = await request(app).get('/api/monitors/507f1f77bcf86cd799439011').set(auth(token));
    expect(missing.status).toBe(404);
  });

  it("hides other users' monitors", async () => {
    const { body } = await request(app)
      .post('/api/monitors')
      .set(auth(token))
      .send({ name: 'mine', url: PUBLIC_URL });
    const other = await registerUser('other@example.com');

    const list = await request(app).get('/api/monitors').set(auth(other.token));
    expect(list.body.monitors).toHaveLength(0);
    const get = await request(app).get(`/api/monitors/${body.monitor.id}`).set(auth(other.token));
    expect(get.status).toBe(404);
    const del = await request(app).delete(`/api/monitors/${body.monitor.id}`).set(auth(other.token));
    expect(del.status).toBe(404);
    expect(await Monitor.countDocuments()).toBe(1);
  });

  it('computes 24h uptime stats from stored checks', async () => {
    const { body } = await request(app)
      .post('/api/monitors')
      .set(auth(token))
      .send({ name: 'x', url: PUBLIC_URL });
    const monitor = body.monitor.id;
    await Check.create([
      { monitor, ok: true, statusCode: 200, responseTimeMs: 100 },
      { monitor, ok: true, statusCode: 200, responseTimeMs: 300 },
      { monitor, ok: true, statusCode: 200, responseTimeMs: 200 },
      { monitor, ok: false, statusCode: 500, responseTimeMs: 50, error: 'HTTP 500' },
    ]);
    const res = await request(app).get(`/api/monitors/${monitor}`).set(auth(token));
    expect(res.body.monitor.stats24h).toEqual({
      totalChecks: 4,
      uptimePercent: 75,
      avgResponseTimeMs: 200, // failed checks are excluded from the average
    });

    const checks = await request(app).get(`/api/monitors/${monitor}/checks?limit=2`).set(auth(token));
    expect(checks.body.checks).toHaveLength(2);
    const badLimit = await request(app).get(`/api/monitors/${monitor}/checks?limit=0`).set(auth(token));
    expect(badLimit.status).toBe(400);
  });
});

it('returns JSON 404 for unknown routes', async () => {
  const res = await request(app).get('/api/nope');
  expect(res.status).toBe(404);
  expect(res.body.error).toMatch(/Route not found/);
});
