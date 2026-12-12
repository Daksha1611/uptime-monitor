import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import MonitorForm from '../components/MonitorForm.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { usePolling } from '../hooks/usePolling.js';
import { formatInterval, formatMs, formatPercent, formatRelative } from '../utils/format.js';

export default function Dashboard() {
  const loadMonitors = useCallback(() => api.listMonitors().then((d) => d.monitors), []);
  const { data: monitors, error, loading, reload } = usePolling(loadMonitors, 15000);
  const [showForm, setShowForm] = useState(false);

  async function handleCreate(values) {
    await api.createMonitor(values);
    setShowForm(false);
    reload();
  }

  const counts = (monitors ?? []).reduce(
    (acc, m) => {
      const key = m.active ? m.status : 'paused';
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    },
    { up: 0, down: 0, pending: 0, paused: 0 },
  );

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Monitors</h1>
          <p className="muted">Checked automatically. The page refreshes every 15 seconds.</p>
        </div>
        {!showForm && (
          <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
            + New monitor
          </button>
        )}
      </div>

      {showForm && (
        <section className="card">
          <h2>New monitor</h2>
          <MonitorForm onSubmit={handleCreate} onCancel={() => setShowForm(false)} />
        </section>
      )}

      {monitors && monitors.length > 0 && (
        <div className="summary">
          <div className="summary-item summary-up">
            <strong>{counts.up}</strong> up
          </div>
          <div className="summary-item summary-down">
            <strong>{counts.down}</strong> down
          </div>
          <div className="summary-item">
            <strong>{counts.pending}</strong> pending
          </div>
          <div className="summary-item">
            <strong>{counts.paused}</strong> paused
          </div>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          Could not load monitors: {error.message}
        </p>
      )}
      {loading && !monitors && <p className="muted">Loading monitors…</p>}

      {monitors && monitors.length === 0 && !showForm && (
        <div className="empty-state">
          <h2>No monitors yet</h2>
          <p className="muted">Add a website or API endpoint and we will start checking it.</p>
          <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
            Add your first monitor
          </button>
        </div>
      )}

      {monitors && monitors.length > 0 && (
        <div className="table-wrap stack">
          <table className="monitor-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Name</th>
                <th>Uptime (24h)</th>
                <th>Avg response</th>
                <th>Interval</th>
                <th>Last check</th>
              </tr>
            </thead>
            <tbody>
              {monitors.map((m) => (
                <tr key={m.id}>
                  <td data-label="Status">
                    <StatusBadge status={m.status} active={m.active} />
                  </td>
                  <td data-label="Name">
                    <div>
                      <Link to={`/monitors/${m.id}`} className="monitor-name">
                        {m.name}
                      </Link>
                      <div className="monitor-url">{m.url}</div>
                    </div>
                  </td>
                  <td data-label="Uptime (24h)">{formatPercent(m.stats24h?.uptimePercent)}</td>
                  <td data-label="Avg response">{formatMs(m.stats24h?.avgResponseTimeMs)}</td>
                  <td data-label="Interval">{formatInterval(m.intervalSeconds)}</td>
                  <td data-label="Last check">{formatRelative(m.lastCheckedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
