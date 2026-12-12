import { randomBytes } from 'node:crypto';
import { User } from '../models/User.js';

export const SLUG_PATTERN = /^[0-9a-f]{16}$/;

/**
 * Returns the user with a status page slug, creating one if needed. The slug is
 * random so that nobody can find a page they were not given the link to.
 */
export async function ensureStatusSlug(user) {
  if (user.statusSlug) return user;
  // Only sets a missing slug, so concurrent requests all end up with the same one.
  await User.updateOne(
    { _id: user._id, statusSlug: { $exists: false } },
    { statusSlug: randomBytes(8).toString('hex') },
  );
  return User.findById(user._id);
}
