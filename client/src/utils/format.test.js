import { describe, expect, it } from 'vitest';
import { formatDuration, formatInterval, formatRelative } from './format.js';

describe('format helpers', () => {
  const now = new Date('2026-12-12T12:00:00Z').getTime();

  it('formats relative times', () => {
    expect(formatRelative(null, now)).toBe('never');
    expect(formatRelative(new Date(now - 2000), now)).toBe('just now');
    expect(formatRelative(new Date(now - 45_000), now)).toBe('45s ago');
    expect(formatRelative(new Date(now - 5 * 60_000), now)).toBe('5m ago');
    expect(formatRelative(new Date(now - 3 * 3_600_000), now)).toBe('3h ago');
  });

  it('formats incident durations', () => {
    expect(formatDuration(null)).toBe('ongoing');
    expect(formatDuration(42_000)).toBe('42s');
    expect(formatDuration(125_000)).toBe('2m 5s');
    expect(formatDuration(3_725_000)).toBe('1h 2m');
  });

  it('formats check intervals', () => {
    expect(formatInterval(30)).toBe('30s');
    expect(formatInterval(300)).toBe('5 min');
  });
});
