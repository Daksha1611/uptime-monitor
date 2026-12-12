import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { Check } from '../src/models/Check.js';
import { Incident } from '../src/models/Incident.js';
import { Monitor } from '../src/models/Monitor.js';
import { FAILURE_THRESHOLD, nextMonitorState, recordCheckResult } from '../src/services/incidents.js';

const UP = { ok: true, statusCode: 200, responseTimeMs: 120, error: null };
const DOWN = { ok: false, statusCode: 503, responseTimeMs: 80, error: 'HTTP 503' };

describe('nextMonitorState', () => {
  it('marks a pending monitor up on its first successful check', () => {
    expect(nextMonitorState({ status: 'pending', consecutiveFailures: 0 }, true)).toEqual({
      status: 'up',
      consecutiveFailures: 0,
      openIncident: false,
      resolveIncident: false,
    });
  });

  it('does not go down before the failure threshold', () => {
    const next = nextMonitorState({ status: 'up', consecutiveFailures: FAILURE_THRESHOLD - 2 }, false);
    expect(next.status).toBe('up');
    expect(next.openIncident).toBe(false);
  });

  it('goes down and opens an incident exactly at the threshold', () => {
    const next = nextMonitorState({ status: 'up', consecutiveFailures: FAILURE_THRESHOLD - 1 }, false);
    expect(next).toMatchObject({ status: 'down', consecutiveFailures: FAILURE_THRESHOLD, openIncident: true });
  });

  it('does not open a second incident while already down', () => {
    const next = nextMonitorState({ status: 'down', consecutiveFailures: 7 }, false);
    expect(next).toMatchObject({ status: 'down', consecutiveFailures: 8, openIncident: false });
  });

  it('resolves the incident on recovery', () => {
    const next = nextMonitorState({ status: 'down', consecutiveFailures: 5 }, true);
    expect(next).toMatchObject({ status: 'up', consecutiveFailures: 0, resolveIncident: true });
  });

  it('resets the failure count after a success while up (no flapping alarm)', () => {
    const next = nextMonitorState({ status: 'up', consecutiveFailures: 2 }, true);
    expect(next).toMatchObject({ consecutiveFailures: 0, resolveIncident: false });
  });
});

describe('recordCheckResult', () => {
  async function makeMonitor(overrides = {}) {
    return Monitor.create({
      owner: new mongoose.Types.ObjectId(),
      name: 'API',
      url: 'https://example.com',
      ...overrides,
    });
  }

  /** A monitor one failure short of going down. */
  function makeMonitorAboutToGoDown() {
    return makeMonitor({ status: 'up', consecutiveFailures: FAILURE_THRESHOLD - 1 });
  }

  /** Two copies of the same state, as two overlapping checks would hold. */
  function loadTwoCopies({ _id }) {
    return Promise.all([Monitor.findById(_id), Monitor.findById(_id)]);
  }

  it('stores checks and runs the full down -> incident -> recovery cycle', async () => {
    let monitor = await makeMonitor();

    for (let i = 0; i < FAILURE_THRESHOLD; i += 1) {
      ({ monitor } = await recordCheckResult(monitor, DOWN));
    }
    expect(monitor.status).toBe('down');
    let incidents = await Incident.find({ monitor: monitor._id });
    expect(incidents).toHaveLength(1);
    expect(incidents[0].resolvedAt).toBeNull();
    expect(incidents[0].cause).toBe('HTTP 503');

    ({ monitor } = await recordCheckResult(monitor, DOWN)); // still down: no new incident
    expect(await Incident.countDocuments({ monitor: monitor._id })).toBe(1);

    ({ monitor } = await recordCheckResult(monitor, UP));
    expect(monitor).toMatchObject({ status: 'up', consecutiveFailures: 0, lastStatusCode: 200 });
    incidents = await Incident.find({ monitor: monitor._id });
    expect(incidents[0].resolvedAt).toBeInstanceOf(Date);

    expect(await Check.countDocuments({ monitor: monitor._id })).toBe(FAILURE_THRESHOLD + 2);
  });

  it('counts both failures when they are recorded from stale copies', async () => {
    const { _id } = await makeMonitor();
    const [first, second] = await loadTwoCopies({ _id });

    await recordCheckResult(first, DOWN);
    const { monitor } = await recordCheckResult(second, DOWN);

    expect(monitor.consecutiveFailures).toBe(2);
    expect((await Monitor.findById(_id)).consecutiveFailures).toBe(2);
    expect(await Check.countDocuments({ monitor: _id })).toBe(2);
  });

  it('opens exactly one incident when stale copies both cross the threshold', async () => {
    const { _id } = await makeMonitorAboutToGoDown();
    const [first, second] = await loadTwoCopies({ _id });

    await recordCheckResult(first, DOWN);
    await recordCheckResult(second, DOWN);

    expect(await Incident.countDocuments({ monitor: _id })).toBe(1);
    expect(await Monitor.findById(_id)).toMatchObject({
      status: 'down',
      consecutiveFailures: FAILURE_THRESHOLD + 1,
    });
  });

  it('leaves no open incident when a success lands while one is being opened', async () => {
    const { _id } = await makeMonitorAboutToGoDown();
    const [failing, succeeding] = await loadTwoCopies({ _id });
    const create = Incident.create.bind(Incident);
    const spy = vi.spyOn(Incident, 'create').mockImplementationOnce(async (doc) => {
      await recordCheckResult(succeeding, UP);
      return create(doc);
    });

    try {
      await recordCheckResult(failing, DOWN);
      expect(spy).toHaveBeenCalledTimes(1); // proves the success really interleaved
    } finally {
      spy.mockRestore();
    }

    expect(await Monitor.findById(_id)).toMatchObject({ status: 'up', consecutiveFailures: 0 });
    expect(await Incident.countDocuments({ monitor: _id })).toBe(1);
    expect(await Incident.countDocuments({ monitor: _id, resolvedAt: null })).toBe(0);
  });

  it('returns a null monitor if it was deleted while being checked', async () => {
    const monitor = await makeMonitorAboutToGoDown();
    await Monitor.deleteOne({ _id: monitor._id });

    const result = await recordCheckResult(monitor, DOWN);

    expect(result.monitor).toBeNull();
    expect(await Incident.countDocuments({ monitor: monitor._id })).toBe(0);
  });
});
