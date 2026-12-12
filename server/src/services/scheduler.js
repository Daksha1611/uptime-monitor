import { config } from '../config.js';
import { Monitor } from '../models/Monitor.js';
import { performCheck } from './checker.js';
import { recordCheckResult } from './incidents.js';

const BATCH_SIZE = 25;

/** Runs a check for one monitor and stores the outcome. */
export async function runCheck(monitor) {
  const result = await performCheck(monitor.url, {
    timeoutMs: config.checkTimeoutMs,
    allowPrivate: config.allowPrivateTargets,
  });
  return recordCheckResult(monitor, result);
}

/**
 * One scheduler pass: find active monitors whose nextCheckAt has passed,
 * claim each one by pushing its nextCheckAt forward, then check them in
 * parallel.
 *
 * The claim is a conditional update on the nextCheckAt value we read, so if
 * two server instances race for the same monitor only one wins and the check
 * is not duplicated.
 */
export async function tick(now = new Date()) {
  const due = await Monitor.find({ active: true, nextCheckAt: { $lte: now } })
    .sort({ nextCheckAt: 1 })
    .limit(BATCH_SIZE);

  const claimed = [];
  for (const monitor of due) {
    const won = await Monitor.findOneAndUpdate(
      { _id: monitor._id, nextCheckAt: monitor.nextCheckAt },
      { nextCheckAt: new Date(now.getTime() + monitor.intervalSeconds * 1000) },
      { returnDocument: 'after' },
    );
    if (won) claimed.push(won);
  }

  const results = await Promise.allSettled(claimed.map(runCheck));
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      console.error(`Check failed to record for monitor ${claimed[i].id}:`, r.reason);
    }
  });
  return claimed.length;
}

/** Starts the polling loop. Returns a function that stops it. */
export function startScheduler({ tickMs = config.schedulerTickMs } = {}) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return; // previous pass still in progress: skip, don't pile up
    running = true;
    try {
      await tick();
    } catch (err) {
      console.error('Scheduler tick failed:', err);
    } finally {
      running = false;
    }
  }, tickMs);
  return () => clearInterval(timer);
}
