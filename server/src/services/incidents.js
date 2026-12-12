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

  const next = nextMonitorState(monitor, result.ok);

  if (next.openIncident) {
    await Incident.create({
      monitor: monitor._id,
      startedAt: now,
      cause: result.error || `HTTP ${result.statusCode}`,
    });
  }
  if (next.resolveIncident) {
    await Incident.updateMany({ monitor: monitor._id, resolvedAt: null }, { resolvedAt: now });
  }

  const updated = await Monitor.findByIdAndUpdate(
    monitor._id,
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

  return { check, monitor: updated };
}
