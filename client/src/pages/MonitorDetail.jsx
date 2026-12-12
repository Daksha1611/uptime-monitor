import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import MonitorForm from '../components/MonitorForm.jsx';
import ResponseTimeChart from '../components/ResponseTimeChart.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { usePolling } from '../hooks/usePolling.js';
import {
  formatDuration,
  formatInterval,
  formatMs,
  formatPercent,
  formatRelative,
} from '../utils/format.js';

export default function MonitorDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    const [{ monitor }, { checks }, { incidents }] = await Promise.all([
      api.getMonitor(id),
      api.listChecks(id, 50),
      api.listIncidents(id),
    ]);
    return { monitor, checks, incidents };
  }, [id]);
  const { data, error, loading, reload } = usePolling(load, 15000);

  async function act(fn) {
    setBusy(true);
    setActionError('');
    try {
      await fn();
      await reload();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Delete "${data.monitor.name}" and all of its history?`)) return;
    setBusy(true);
    try {
      await api.deleteMonitor(id);
      navigate('/', { replace: true });
    } catch (err) {
      setActionError(err.message);
      setBusy(false);
    }
  }

  async function handleEdit(values) {
    await api.updateMonitor(id, values);
    setEditing(false);
    await reload();
  }

  if (loading && !data) return <p className="muted">Loading…</p>;
  if (error && !data) {
    return (
      <div className="empty-state">
        <h2>{error.status === 404 ? 'Monitor not found' : 'Something went wrong'}</h2>
        <p className="muted">{error.message}</p>
        <Link to="/" className="btn">
          Back to monitors
        </Link>
      </div>
    );
  }

  const { monitor, checks, incidents } = data;
  const stats = monitor.stats24h;

  return (
    <>
      <Link to="/" className="back-link">
        ← All monitors
      </Link>

      <div className="page-header">
        <div>
          <h1 className="detail-title">
            {monitor.name} <StatusBadge status={monitor.status} active={monitor.active} />
          </h1>
          <a href={monitor.url} target="_blank" rel="noreferrer" className="monitor-url">
            {monitor.url}
          </a>
        </div>
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={() => act(() => api.runCheck(id))}>
            Check now
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => act(() => api.updateMonitor(id, { active: !monitor.active }))}
          >
            {monitor.active ? 'Pause' : 'Resume'}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => setEditing((v) => !v)}>
            Edit
          </button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={handleDelete}>
            Delete
          </button>
        </div>
      </div>

      {actionError && (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      )}

      {editing && (
        <section className="card">
          <h2>Edit monitor</h2>
          <MonitorForm
            initial={monitor}
            submitLabel="Save changes"
            onSubmit={handleEdit}
            onCancel={() => setEditing(false)}
          />
        </section>
      )}

      <div className="stats">
        <div className="stat">
          <span className="stat-label">Uptime (24h)</span>
          <span className="stat-value">{formatPercent(stats?.uptimePercent)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Avg response (24h)</span>
          <span className="stat-value">{formatMs(stats?.avgResponseTimeMs)}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Checks (24h)</span>
          <span className="stat-value">{stats?.totalChecks ?? 0}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Interval</span>
          <span className="stat-value">{formatInterval(monitor.intervalSeconds)}</span>
        </div>
      </div>

      {monitor.lastError && monitor.status !== 'up' && (
        <p className="form-error">Last error: {monitor.lastError}</p>
      )}

      {/* With no checks, "Recent checks" below already says so. */}
      {checks.length > 0 && (
        <section className="card">
          <h2>Response time (last {checks.length === 1 ? 'check' : `${checks.length} checks`})</h2>
          <ResponseTimeChart checks={checks} />
        </section>
      )}

      <section className="card">
        <h2>Incidents</h2>
        {incidents.length === 0 ? (
          <p className="muted">No incidents recorded. A monitor goes down after 3 failed checks in a row.</p>
        ) : (
          <ul className="incident-list">
            {incidents.map((inc) => (
              <li key={inc.id} className={inc.resolvedAt ? 'incident' : 'incident incident-open'}>
                <div>
                  <strong>{inc.resolvedAt ? 'Resolved' : 'Ongoing'}</strong>
                  <span className="muted"> · {inc.cause}</span>
                </div>
                <div className="muted">
                  Started {new Date(inc.startedAt).toLocaleString()} · Duration{' '}
                  {formatDuration(inc.durationMs)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Recent checks</h2>
        {checks.length === 0 ? (
          <p className="muted">No checks yet. The first one runs within a few seconds.</p>
        ) : (
          <div className="table-wrap">
            <table className="check-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Result</th>
                  <th>Status code</th>
                  <th>Response time</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {checks.map((c) => (
                  <tr key={c.id}>
                    <td title={new Date(c.createdAt).toLocaleString()}>{formatRelative(c.createdAt)}</td>
                    <td>
                      <span className={c.ok ? 'text-up' : 'text-down'}>{c.ok ? 'Up' : 'Down'}</span>
                    </td>
                    <td>{c.statusCode ?? '—'}</td>
                    <td>{formatMs(c.responseTimeMs)}</td>
                    <td className="muted">{c.error ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
