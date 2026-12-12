import { Check } from '../models/Check.js';
import { Incident } from '../models/Incident.js';
import { Monitor } from '../models/Monitor.js';

/** Failed checks in a row before a monitor is declared down. */
export const FAILURE_THRESHOLD = 3;

/**
 * Pure state transition: given the monitor's current state and whether the
 * latest check passed, decide the new state and whether an incident opens or
 * resolves. Kept free of database code so it is easy to unit test.
 *
 * Requiring several consecutive failures avoids paging on a single dropped
 * request (a "flapping" false alarm).
 */
export function nextMonitorState({ status, consecutiveFailures }, checkOk) {
  if (checkOk) {
    return {
      status: 'up',
      consecutiveFailures: 0,
      openIncident: false,
      resolveIncident: status === 'down',
    };
  }
  const failures = consecutiveFailures + 1;
  const goesDown = failures >= FAILURE_THRESHOLD && status !== 'down';
  return {
    status: goesDown ? 'down' : status,
    consecutiveFailures: failures,
    openIncident: goesDown,
    resolveIncident: false,
  };
}

/**
 * Applies a check result to the monitor's live state. Checks can overlap (a
 * manual check during a scheduled one), so the update only lands if status and
 * failure count are still what the next state was computed from. Otherwise it
 * reloads and recomputes.
 * Returns the transition and updated monitor, or monitor: null if it was deleted.
 */
async function applyResult(monitor, result, now) {
  let current = monitor;
  while (current) {
    const next = nextMonitorState(current, result.ok);
    const updated = await Monitor.findOneAndUpdate(
      { _id: current._id, status: current.status, consecutiveFailures: current.consecutiveFailures },
      {
        status: next.status,
        consecutiveFailures: next.consecutiveFailures,
        lastCheckedAt: now,
        lastResponseTimeMs: result.responseTimeMs,
        lastStatusCode: result.statusCode,
        lastError: result.error,
      },
      { returnDocument: 'after' },
    );
    if (updated) return { next, monitor: updated };
    current = await Monitor.findById(current._id);
  }
  return { next: null, monitor: null };
}

/**
 * Records a check result: stores the Check, updates the monitor's live state,
 * and opens or resolves an incident when the state changes.
 * Returns the saved check and the updated monitor.
 */
export async function recordCheckResult(monitor, result, now = new Date()) {
  const check = await Check.create({
    monitor: monitor._id,
    ok: result.ok,
    statusCode: result.statusCode,
    responseTimeMs: result.responseTimeMs,
    error: result.error,
  });

  // Incidents are written only after the update lands, so only one of two
  // overlapping checks acts on a transition.
  const { next, monitor: updated } = await applyResult(monitor, result, now);

  if (next?.openIncident) {
    await Incident.create({
      monitor: monitor._id,
      startedAt: now,
      cause: result.error || `HTTP ${result.statusCode}`,
    });
    // A success may have landed before the incident existed, leaving nothing
    // for it to resolve. Close it here in that case.
    const latest = await Monitor.findById(monitor._id);
    if (latest?.status !== 'down') {
      await Incident.updateMany({ monitor: monitor._id, resolvedAt: null }, { resolvedAt: new Date() });
    }
  }
  if (next?.resolveIncident) {
    await Incident.updateMany({ monitor: monitor._id, resolvedAt: null }, { resolvedAt: now });
  }

  return { check, monitor: updated };
}
