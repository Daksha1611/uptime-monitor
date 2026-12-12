import { Router } from 'express';
import { Monitor } from '../models/Monitor.js';
import { User } from '../models/User.js';
import { getUptimeStats } from '../services/stats.js';
import { SLUG_PATTERN } from '../services/statusSlug.js';
import { asyncHandler, HttpError } from '../utils/httpError.js';

/** Public, unauthenticated routes. Anything returned here is visible to anyone with the link. */
const router = Router();

router.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const { slug } = req.params;
    const user = SLUG_PATTERN.test(slug) ? await User.findOne({ statusSlug: slug }).select('_id') : null;
    if (!user) throw new HttpError(404, 'Status page not found');

    const monitors = await Monitor.find({ owner: user._id }).select('name status active').sort({ name: 1 });
    const stats = await getUptimeStats(monitors.map((m) => m._id));

    // Built field by field: never spread a document into a public response.
    res.json({
      monitors: monitors.map((m) => ({
        name: m.name,
        status: m.active ? m.status : 'paused',
        uptimePercent: stats.get(m.id).uptimePercent,
      })),
    });
  }),
);

export default router;
