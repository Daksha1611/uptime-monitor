export const INTERVAL_OPTIONS = [30, 60, 300, 600, 1800, 3600];

/**
 * Client-side checks mirror the server's rules so users get instant feedback.
 * The server still validates everything (it is the source of truth) and also
 * rejects private/internal addresses, which the browser cannot detect.
 */
export function validateMonitor({ name, url }) {
  const errors = {};
  if (!name.trim()) errors.name = 'Name is required';
  else if (name.trim().length > 80) errors.name = 'Name must be 80 characters or fewer';

  if (!url.trim()) {
    errors.url = 'URL is required';
  } else {
    try {
      const parsed = new URL(url.trim());
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        errors.url = 'URL must start with http:// or https://';
      }
    } catch {
      errors.url = 'Enter a full URL, e.g. https://example.com';
    }
  }
  return errors;
}
