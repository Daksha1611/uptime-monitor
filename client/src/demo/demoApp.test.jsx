import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Loads the app afresh, because the demo flag is read when modules load. */
async function visit(path, { demo }) {
  vi.resetModules();
  vi.stubEnv('VITE_DEMO', demo ? 'true' : '');
  const { default: App } = await import('../App.jsx');
  window.history.pushState({}, '', path);
  return render(<App />);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('demo mode', () => {
  it('opens the dashboard without a login, under a banner, with no network requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await visit('/', { demo: true });

    expect(await screen.findByRole('link', { name: 'Dragon Tracking API' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('Demo: sample data');
    expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('opens a monitor with its ongoing incident', async () => {
    await visit('/', { demo: true });

    await userEvent.click(await screen.findByRole('link', { name: 'Dragon Tracking API' }));

    expect(await screen.findByText('Ongoing')).toBeInTheDocument();
  });

  it('shows the status page with the banner', async () => {
    await visit('/status/demo', { demo: true });

    expect(await screen.findByRole('cell', { name: 'Moonbase Gift Shop' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('Demo: sample data');
  });

  it('sends the login page straight to the dashboard', async () => {
    await visit('/login', { demo: true });

    expect(await screen.findByRole('heading', { name: 'Monitors' })).toBeInTheDocument();
  });
});

describe('under the GitHub Pages sub-path', () => {
  it('loads a deep link and keeps the sub-path in links', async () => {
    vi.stubEnv('BASE_URL', '/uptime-monitor/');
    await visit('/uptime-monitor/monitors/demo-dragons', { demo: true });

    expect(await screen.findByRole('heading', { name: /Dragon Tracking API/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← All monitors' })).toHaveAttribute('href', '/uptime-monitor/');
    expect(screen.getByRole('link', { name: 'Status page' })).toHaveAttribute('href', '/uptime-monitor/status/demo');
  });
});

describe('normal mode', () => {
  it('asks for a login and shows no demo banner', async () => {
    await visit('/', { demo: false });

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.queryByRole('note')).toBeNull();
  });
});
