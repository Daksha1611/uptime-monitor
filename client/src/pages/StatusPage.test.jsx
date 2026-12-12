import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';

const SLUG = '0123456789abcdef';

/** Routes fetch calls to canned JSON responses keyed by path. */
function mockApi(routes) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const body = routes[url];
    if (body === undefined) {
      return new Response(JSON.stringify({ error: 'Status page not found' }), { status: 404 });
    }
    return new Response(JSON.stringify(body), { status: 200 });
  });
}

/** Renders the whole app at `path`, so routing and the login guard are covered. */
function visit(path) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('StatusPage', () => {
  it('shows names, status and uptime to a visitor who is not logged in', async () => {
    mockApi({
      [`/api/status/${SLUG}`]: {
        monitors: [
          { name: 'Website', status: 'up', uptimePercent: 99.5 },
          { name: 'Worker', status: 'paused', uptimePercent: null },
        ],
      },
    });
    visit(`/status/${SLUG}`);

    const website = (await screen.findByRole('cell', { name: 'Website' })).closest('tr');
    expect(within(website).getByText('Up')).toBeInTheDocument();
    expect(within(website).getByText('99.5%')).toBeInTheDocument();
    const worker = screen.getByRole('cell', { name: 'Worker' }).closest('tr');
    expect(within(worker).getByText('Paused')).toBeInTheDocument();
    expect(within(worker).getByText('—')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull();
  });

  it('says so when the page does not exist', async () => {
    mockApi({});
    visit('/status/ffffffffffffffff');

    expect(await screen.findByRole('heading', { name: 'Status page not found' })).toBeInTheDocument();
  });

  it('handles an account with no monitors', async () => {
    mockApi({ [`/api/status/${SLUG}`]: { monitors: [] } });
    visit(`/status/${SLUG}`);

    expect(await screen.findByText('No services are listed yet.')).toBeInTheDocument();
  });

  it('links a logged-in user to their own page from the header', async () => {
    localStorage.setItem('uptime.token', 'test-token');
    mockApi({
      '/api/auth/me': { user: { id: 'u1', name: 'Dev', statusSlug: SLUG } },
      '/api/monitors': { monitors: [] },
    });
    visit('/');

    expect(await screen.findByRole('link', { name: 'Status page' })).toHaveAttribute('href', `/status/${SLUG}`);
  });
});
