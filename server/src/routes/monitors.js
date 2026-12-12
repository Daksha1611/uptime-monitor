import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { validate, validateObjectId } from '../middleware/validate.js';
import { Check } from '../models/Check.js';
import { Incident } from '../models/Incident.js';
import { Monitor } from '../models/Monitor.js';
import { runCheck } from '../services/scheduler.js';
import { getUptimeStats } from '../services/stats.js';
import { validateTargetUrl } from '../services/urlGuard.js';
import { asyncHandler, HttpError } from '../utils/httpError.js';

const router = Router();
router.use(requireAuth);

const MAX_MONITORS_PER_USER = 20;

const monitorFields = {
  name: z.string().trim().min(1, 'Name is required').max(80),
  // Format check here so it is reported together with other field errors;
  // the deeper SSRF/DNS check runs afterwards in assertValidUrl.
  url: z
    .string()
    .trim()
    .min(1, 'URL is required')
    .max(2048)
    .refine((v) => URL.canParse(v) && /^https?:$/.test(new URL(v).protocol), {
      message: 'Must be a valid http or https URL',
    }),
  intervalSeconds: z.coerce
    .number()
    .int()
    .min(30, 'Interval must be at least 30 seconds')
    .max(3600, 'Interval must be at most 3600 seconds'),
  active: z.boolean(),
};

const createSchema = z.object({
  name: monitorFields.name,
  url: monitorFields.url,
  intervalSeconds: monitorFields.intervalSeconds.default(60),
});

const updateSchema = z
  .object(monitorFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update');

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(50),
});

async function assertValidUrl(url) {
  const problem = await validateTargetUrl(url, { allowPrivate: config.allowPrivateTargets });
  if (problem) throw new HttpError(400, 'Validation failed', [{ field: 'url', message: problem }]);
}

/** Loads a monitor owned by the current user, or 404s (never reveals others' monitors). */
async function findOwnedMonitor(req) {
  const monitor = await Monitor.findOne({ _id: req.params.id, owner: req.userId });
  if (!monitor) throw new HttpError(404, 'Monitor not found');
  return monitor;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const monitors = await Monitor.find({ owner: req.userId }).sort({ createdAt: -1 });
    const stats = await getUptimeStats(monitors.map((m) => m._id));
    res.json({
      monitors: monitors.map((m) => ({ ...m.toJSON(), stats24h: stats.get(m.id) })),
    });
  }),
);

router.post(
  '/',
  validate(createSchema),
  asyncHandler(async (req, res) => {
    if ((await Monitor.countDocuments({ owner: req.userId })) >= MAX_MONITORS_PER_USER) {
      throw new HttpError(400, `You can have at most ${MAX_MONITORS_PER_USER} monitors`);
    }
    await assertValidUrl(req.body.url);
    const monitor = await Monitor.create({ ...req.body, owner: req.userId });
    res.status(201).json({ monitor });
  }),
);

router.get(
  '/:id',
  validateObjectId(),
  asyncHandler(async (req, res) => {
    const monitor = await findOwnedMonitor(req);
    const stats = await getUptimeStats([monitor._id]);
    res.json({ monitor: { ...monitor.toJSON(), stats24h: stats.get(monitor.id) } });
  }),
);

router.patch(
  '/:id',
  validateObjectId(),
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const monitor = await findOwnedMonitor(req);
    if (req.body.url && req.body.url !== monitor.url) {
      await assertValidUrl(req.body.url);
      // A new target says nothing about the old one's health: start fresh.
      Object.assign(monitor, { status: 'pending', consecutiveFailures: 0 });
      await Incident.updateMany({ monitor: monitor._id, resolvedAt: null }, { resolvedAt: new Date() });
    }
    if (req.body.active === true && !monitor.active) monitor.nextCheckAt = new Date();
    Object.assign(monitor, req.body);
    await monitor.save();
    res.json({ monitor });
  }),
);

router.delete(
  '/:id',
  validateObjectId(),
  asyncHandler(async (req, res) => {
    const monitor = await findOwnedMonitor(req);
    await Promise.all([
      Check.deleteMany({ monitor: monitor._id }),
      Incident.deleteMany({ monitor: monitor._id }),
      monitor.deleteOne(),
    ]);
    res.status(204).end();
  }),
);

router.post(
  '/:id/check',
  validateObjectId(),
  asyncHandler(async (req, res) => {
    const monitor = await findOwnedMonitor(req);
    const { check, monitor: updated } = await runCheck(monitor);
    res.json({ check, monitor: updated });
  }),
);

router.get(
  '/:id/checks',
  validateObjectId(),
  validate(listQuery, 'query'),
  asyncHandler(async (req, res) => {
    const monitor = await findOwnedMonitor(req);
    const checks = await Check.find({ monitor: monitor._id })
      .sort({ createdAt: -1 })
      .limit(req.validatedQuery.limit);
    res.json({ checks });
  }),
);

router.get(
  '/:id/incidents',
  validateObjectId(),
  validate(listQuery, 'query'),
  asyncHandler(async (req, res) => {
    const monitor = await findOwnedMonitor(req);
    const incidents = await Incident.find({ monitor: monitor._id })
      .sort({ startedAt: -1 })
      .limit(req.validatedQuery.limit);
    res.json({ incidents });
  }),
);

export default router;
