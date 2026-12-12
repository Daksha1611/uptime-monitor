import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { Check } from '../src/models/Check.js';
import { Monitor } from '../src/models/Monitor.js';
import { Incident } from '../src/models/Incident.js';
import { performCheck } from '../src/services/checker.js';
import { FAILURE_THRESHOLD } from '../src/services/incidents.js';
import { runCheck, tick } from '../src/services/scheduler.js';

// Replace the real HTTP check so the scheduler can be tested without network.
vi.mock('../src/services/checker.js', () => ({
  performCheck: vi.fn(async () => ({ ok: true, statusCode: 200, responseTimeMs: 42, error: null })),
}));

const owner = new mongoose.Types.ObjectId();
const base = { owner, name: 'svc', url: 'https://example.com', intervalSeconds: 60 };

describe('scheduler tick', () => {
  it('checks only active monitors that are due, then reschedules them', async () => {
    const now = new Date('2026-12-12T10:00:00Z');
    const due = await Monitor.create({ ...base, nextCheckAt: new Date(now - 1000) });
    await Monitor.create({ ...base, name: 'later', nextCheckAt: new Date(now.getTime() + 60_000) });
    await Monitor.create({ ...base, name: 'paused', active: false, nextCheckAt: new Date(now - 1000) });

    const checked = await tick(now);

    expect(checked).toBe(1);
    expect(await Check.countDocuments()).toBe(1);
    const after = await Monitor.findById(due._id);
    expect(after.status).toBe('up');
    expect(after.lastResponseTimeMs).toBe(42);
    expect(after.nextCheckAt.getTime()).toBe(now.getTime() + 60_000);
  });

  it('does not check the same monitor twice when two ticks race', async () => {
    const now = new Date('2026-12-12T10:00:00Z');
    await Monitor.create({ ...base, nextCheckAt: new Date(now - 1000) });

    const [a, b] = await Promise.all([tick(now), tick(now)]);

    expect(a + b).toBe(1);
    expect(await Check.countDocuments()).toBe(1);
  });

  it('counts both failures and opens one incident when a manual check overlaps a tick', async () => {
    const now = new Date('2026-12-12T10:00:00Z');
    const { _id } = await Monitor.create({
      ...base,
      status: 'up',
      consecutiveFailures: FAILURE_THRESHOLD - 1,
      nextCheckAt: new Date(now - 1000),
    });
    const manualCopy = await Monitor.findById(_id);

    const failure = { ok: false, statusCode: 503, responseTimeMs: 80, error: 'HTTP 503' };
    const original = vi.mocked(performCheck).getMockImplementation();
    let finishManualCheck;
    const manualResult = new Promise((resolve) => {
      finishManualCheck = () => resolve(failure);
    });
    vi.mocked(performCheck)
      .mockImplementation(async () => failure) // the tick's check
      .mockImplementationOnce(() => manualResult); // the manual check, held open

    try {
      const manual = runCheck(manualCopy); // starts first...
      expect(await tick(now)).toBe(1); // ...the tick runs to completion meanwhile...
      finishManualCheck(); // ...then the manual check returns with a stale copy
      await manual;
    } finally {
      vi.mocked(performCheck).mockImplementation(original);
    }

    expect(await Check.countDocuments({ monitor: _id })).toBe(2);
    expect(await Monitor.findById(_id)).toMatchObject({
      status: 'down',
      consecutiveFailures: FAILURE_THRESHOLD + 1,
    });
    expect(await Incident.countDocuments({ monitor: _id })).toBe(1);
  });
});
