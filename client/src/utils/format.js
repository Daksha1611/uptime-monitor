export function formatRelative(date, now = Date.now()) {
  if (!date) return 'never';
  const seconds = Math.round((now - new Date(date).getTime()) / 1000);
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export function formatDuration(ms) {
  if (ms === null || ms === undefined) return 'ongoing';
  const totalSeconds = Math.round(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatInterval(seconds) {
  return seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds}s`;
}

export const formatPercent = (value) => (value === null || value === undefined ? '—' : `${value}%`);
export const formatMs = (value) => (value === null || value === undefined ? '—' : `${value} ms`);
