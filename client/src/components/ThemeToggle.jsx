import { useState } from 'react';

// index.html reads the same key before the app loads.
const STORAGE_KEY = 'uptime.theme';

/** Switches between the dark (default) and light themes and remembers it. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  );
  const next = theme === 'dark' ? 'light' : 'dark';

  function toggle() {
    document.documentElement.dataset.theme = next;
    setTheme(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage is blocked: the choice still applies until the page is closed.
    }
  }

  return (
    <button type="button" className="btn btn-small theme-toggle" onClick={toggle} aria-label={`Switch to ${next} theme`}>
      <span aria-hidden="true">{next === 'light' ? '☀' : '☾'}</span>
      <span className="theme-toggle-text">{next === 'light' ? 'Light' : 'Dark'}</span>
    </button>
  );
}
