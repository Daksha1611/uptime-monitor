import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { Check } from '../src/models/Check.js';
import { Monitor } from '../src/models/Monitor.js';
import { tick } from '../src/services/scheduler.js';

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
});
