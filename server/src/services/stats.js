import { Check } from '../models/Check.js';

/**
 * Uptime % and average response time over the last 24 hours for each
 * monitor, computed in MongoDB with one aggregation instead of loading
 * every check into Node.
 * Returns a Map of monitorId -> { totalChecks, uptimePercent, avgResponseTimeMs }.
 */
export async function getUptimeStats(monitorIds, now = new Date()) {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const rows = await Check.aggregate([
    { $match: { monitor: { $in: monitorIds }, createdAt: { $gte: since } } },
    {
      $group: {
        _id: '$monitor',
        total: { $sum: 1 },
        up: { $sum: { $cond: ['$ok', 1, 0] } },
        avgResponse: { $avg: { $cond: ['$ok', '$responseTimeMs', null] } },
      },
    },
  ]);

  const stats = new Map();
  for (const id of monitorIds) {
    stats.set(id.toString(), { totalChecks: 0, uptimePercent: null, avgResponseTimeMs: null });
  }
  for (const row of rows) {
    stats.set(row._id.toString(), {
      totalChecks: row.total,
      uptimePercent: Math.round((row.up / row.total) * 10000) / 100,
      avgResponseTimeMs: row.avgResponse === null ? null : Math.round(row.avgResponse),
    });
  }
  return stats;
}
