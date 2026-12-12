import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.js';
import StatusBadge from '../components/StatusBadge.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { usePolling } from '../hooks/usePolling.js';
import { formatPercent } from '../utils/format.js';

function StatusContent({ data, error, loading }) {
  if (loading && !data) return <p className="muted">Loading…</p>;
  if (error?.status === 404 || !data) {
    return (
      <div className="empty-state">
        <h2>{error?.status === 404 ? 'Status page not found' : 'Something went wrong'}</h2>
        <p className="muted">{error?.status === 404 ? 'Check that the link is complete.' : error?.message}</p>
      </div>
    );
  }

  return (
    <>
      {/* Old results must not pass for current ones. */}
      {error && (
        <p className="form-error" role="alert">
          Could not refresh. The statuses below may be out of date.
        </p>
      )}
      {data.monitors.length === 0 ? (
        <p className="muted">No services are listed yet.</p>
      ) : (
        <div className="table-wrap stack">
          <table>
            <thead>
              <tr>
                <th>Service</th>
                <th>Status</th>
                <th>Uptime (24h)</th>
              </tr>
            </thead>
            <tbody>
              {data.monitors.map((m, i) => (
                // Names can repeat and the public response has no ids.
                <tr key={i}>
                  <td data-label="Service">{m.name}</td>
                  <td data-label="Status">
                    <StatusBadge status={m.status} active={m.status !== 'paused'} />
                  </td>
                  <td data-label="Uptime (24h)">{formatPercent(m.uptimePercent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Public page: no login, and no account header. */
export default function StatusPage() {
  const { slug } = useParams();
  const load = useCallback(() => api.getStatus(slug), [slug]);
  const state = usePolling(load, 30000);

  return (
    <>
      <header className="topbar">
        {/* Not a link: visitors have no account to go to. */}
        <span className="brand">
          <span className="brand-mark" aria-hidden="true" />
          Uptime Monitor
        </span>
        <ThemeToggle />
      </header>
      <main className="container">
        <div className="page-header">
          <h1>Service status</h1>
        </div>
        <StatusContent {...state} />
      </main>
    </>
  );
}
