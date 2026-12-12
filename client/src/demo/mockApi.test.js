import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../errors.js';
import { createMockApi } from './mockApi.js';

let api;
let fetchSpy;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-12T10:00:00Z') });
  fetchSpy = vi.spyOn(globalThis, 'fetch');
  api = createMockApi();
});

afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled(); // the demo never touches the network
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const byName = async (name) => (await api.listMonitors()).monitors.find((m) => m.name === name);

describe('sample data', () => {
  it('uses only reserved .example addresses', async () => {
    const { monitors } = await api.listMonitors();

    expect(monitors).toHaveLength(4);
    for (const m of monitors) expect(new URL(m.url).hostname).toMatch(/\.example$/);
  });

  it('has one monitor down with an open incident, and one paused', async () => {
    const { monitors } = await api.listMonitors();
    const down = monitors.filter((m) => m.status === 'down');

    expect(down.map((m) => m.name)).toEqual(['Dragon Tracking API']);
    expect(down[0]).toMatchObject({ lastError: 'HTTP 503', lastStatusCode: 503 });
    expect(down[0].stats24h.uptimePercent).toBeLessThan(100);
    const { incidents } = await api.listIncidents(down[0].id);
    expect(incidents[0]).toMatchObject({ resolvedAt: null, durationMs: null });
    expect(monitors.filter((m) => !m.active)).toHaveLength(1);
  });

  it('returns checks newest first, up to the limit', async () => {
    const { checks } = await api.listChecks('demo-shop', 5);

    expect(checks).toHaveLength(5);
    const times = checks.map((c) => Date.parse(c.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it('keeps checking as time passes', async () => {
    const before = (await byName('Moonbase Gift Shop')).lastCheckedAt;

    vi.advanceTimersByTime(5 * 60_000);
    const after = await byName('Moonbase Gift Shop');

    expect(Date.parse(after.lastCheckedAt)).toBeGreaterThan(Date.parse(before));
    expect(Date.now() - Date.parse(after.lastCheckedAt)).toBeLessThan(60_000);
  });

  it('serves a status page without addresses or errors', async () => {
    const page = await api.getStatus('demo');

    expect(page.monitors).toHaveLength(4);
    for (const m of page.monitors) expect(Object.keys(m)).toEqual(['name', 'status', 'uptimePercent']);
    await expect(api.getStatus('other')).rejects.toMatchObject({ status: 404 });
  });
});

describe('changes', () => {
  it('creates, pauses, checks and deletes a monitor', async () => {
    const { monitor } = await api.createMonitor({ name: 'New', url: 'https://new.example', intervalSeconds: 60 });
    expect(monitor.status).toBe('pending');

    const { check, monitor: checked } = await api.runCheck(monitor.id);
    expect(check.ok).toBe(true);
    expect(checked.status).toBe('up');

    expect((await api.updateMonitor(monitor.id, { active: false })).monitor.active).toBe(false);

    await api.deleteMonitor(monitor.id);
    await expect(api.getMonitor(monitor.id)).rejects.toMatchObject({ status: 404 });
  });

  it('reports bad input the way the server does', async () => {
    const error = await api.createMonitor({ name: '', url: 'nope' }).catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(Object.keys(error.fieldErrors())).toEqual(['name', 'url']);
  });

  it('keeps the down monitor down, and recovers it when its address changes', async () => {
    expect((await api.runCheck('demo-dragons')).monitor.status).toBe('down');

    await api.updateMonitor('demo-dragons', { url: 'https://fixed.dragons.example' });
    expect((await api.runCheck('demo-dragons')).monitor.status).toBe('up');
    const { incidents } = await api.listIncidents('demo-dragons');
    expect(incidents.every((i) => i.resolvedAt)).toBe(true);
  });
});
