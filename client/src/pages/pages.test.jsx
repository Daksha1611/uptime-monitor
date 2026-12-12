import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Dashboard from './Dashboard.jsx';
import MonitorDetail from './MonitorDetail.jsx';

const monitor = {
  id: 'm1',
  name: 'Payments API',
  url: 'https://payments.example.com/health',
  intervalSeconds: 60,
  active: true,
  status: 'down',
  lastCheckedAt: new Date().toISOString(),
  lastError: 'HTTP 503',
  stats24h: { totalChecks: 4, uptimePercent: 75, avgResponseTimeMs: 210 },
};

/** Routes fetch calls to canned JSON responses keyed by "METHOD path". */
function mockApi(routes) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    const key = `${opts.method || 'GET'} ${url.replace(/\?.*$/, '')}`;
    const body = routes[key];
    if (body === undefined) return new Response(JSON.stringify({ error: 'nope' }), { status: 404 });
    return new Response(JSON.stringify(body), { status: 200 });
  });
}

beforeEach(() => localStorage.setItem('uptime.token', 'test-token'));
afterEach(() => vi.restoreAllMocks());

describe('Dashboard', () => {
  it('lists monitors with status, uptime and a status summary', async () => {
    mockApi({ 'GET /api/monitors': { monitors: [monitor] } });
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    const row = (await screen.findByRole('link', { name: 'Payments API' })).closest('tr');
    expect(within(row).getByText('Down')).toBeInTheDocument();
    expect(within(row).getByText('75%')).toBeInTheDocument();
    expect(within(row).getByText('210 ms')).toBeInTheDocument();
    expect(screen.getByText('down', { selector: '.summary-down' })).toBeInTheDocument();
  });

  it('shows an empty state and opens the form', async () => {
    mockApi({ 'GET /api/monitors': { monitors: [] } });
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Add your first monitor' }));
    expect(screen.getByLabelText('URL')).toBeInTheDocument();
  });

  it('shows an error when the API is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/Cannot reach the server/);
  });
});

describe('MonitorDetail', () => {
  function renderDetail() {
    return render(
      <MemoryRouter initialEntries={['/monitors/m1']}>
        <Routes>
          <Route path="/monitors/:id" element={<MonitorDetail />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('shows stats, an ongoing incident and recent checks', async () => {
    mockApi({
      'GET /api/monitors/m1': { monitor },
      'GET /api/monitors/m1/checks': {
        checks: [
          { id: 'c1', ok: false, statusCode: 503, responseTimeMs: 90, error: 'HTTP 503', createdAt: new Date().toISOString() },
        ],
      },
      'GET /api/monitors/m1/incidents': {
        incidents: [
          { id: 'i1', cause: 'HTTP 503', startedAt: new Date().toISOString(), resolvedAt: null, durationMs: null },
        ],
      },
    });
    renderDetail();

    expect(await screen.findByRole('heading', { name: /Payments API/ })).toBeInTheDocument();
    expect(screen.getByText('Ongoing')).toBeInTheDocument();
    expect(screen.getByText('Last error: HTTP 503')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '503' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Response time (last check)' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /Response time chart/ })).toBeInTheDocument();
    expect(screen.getByText('1 of 1 checks failed')).toBeInTheDocument();
  });

  it('shows "not found" for a monitor that does not exist', async () => {
    mockApi({});
    renderDetail();
    expect(await screen.findByRole('heading', { name: 'Monitor not found' })).toBeInTheDocument();
  });
});
