import { useCallback, useState } from 'react';
import { formatMs } from '../utils/format.js';

const DEFAULT_WIDTH = 720; // used until the card has been measured
const HEIGHT = 220;
const MARGIN = { top: 10, right: 12, bottom: 28, left: 64 };
const PLOT_BOTTOM = HEIGHT - MARGIN.bottom;
const PLOT_HEIGHT = PLOT_BOTTOM - MARGIN.top;
const CROSS = 4; // half the size of the failed-check cross

/** Round y-axis ticks from 0 up to at least `max`. */
function yTicks(max) {
  const rough = Math.max(max, 1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].find((n) => n * magnitude >= rough) * magnitude);
  const count = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

/** Splits points into unbroken runs of successful checks. */
function successRuns(points) {
  const runs = [[]];
  for (const point of points) {
    if (point.check.ok) runs.at(-1).push(point);
    else runs.push([]);
  }
  return runs.filter((run) => run.length > 0);
}

function describe(check) {
  const time = new Date(check.createdAt).toLocaleString();
  if (check.ok) return `${time} · ${formatMs(check.responseTimeMs)}`;
  return `${time} · Failed: ${check.error || `HTTP ${check.statusCode}`}`;
}

/**
 * Response time over the given checks (newest first, as the API returns them).
 * Failed checks are marked, not plotted: a refused connection returns very
 * quickly and would otherwise look like a fast response.
 */
export default function ResponseTimeChart({ checks }) {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [activeId, setActiveId] = useState(null);

  const measure = useCallback((node) => {
    if (!node || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  if (checks.length === 0) {
    return <p className="muted">No checks yet. The first one runs within a few seconds.</p>;
  }

  const ordered = [...checks].reverse(); // oldest first
  const times = ordered.map((c) => new Date(c.createdAt).getTime());
  const start = Math.min(...times);
  const span = Math.max(...times) - start;
  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 1);

  const successful = ordered.filter((c) => c.ok);
  const ticks = successful.length ? yTicks(Math.max(...successful.map((c) => c.responseTimeMs ?? 0))) : [];
  const yMax = ticks.at(-1) ?? 1;
  const yFor = (ms) => PLOT_BOTTOM - (ms / yMax) * PLOT_HEIGHT;

  const points = ordered.map((check, i) => ({
    check,
    x: MARGIN.left + (span ? (times[i] - start) / span : 0.5) * plotWidth,
    y: check.ok ? yFor(check.responseTimeMs ?? 0) : PLOT_BOTTOM,
  }));

  const failed = points.filter((p) => !p.check.ok);
  const active = points.find((p) => p.check.id === activeId);
  const formatTime = (ms) =>
    span > 24 * 3600 * 1000 ? new Date(ms).toLocaleDateString() : new Date(ms).toLocaleTimeString();

  function handlePointerMove(event) {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const nearest = points.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
    setActiveId(nearest.check.id);
  }

  function handleKeyDown(event) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    const current = active ? points.indexOf(active) : points.length - 1;
    const next = Math.min(points.length - 1, Math.max(0, current + move));
    setActiveId(points[next].check.id);
  }

  return (
    <div className="chart">
      <div className="chart-header">
        <p className="muted">
          {failed.length === 0
            ? `No failed checks in the last ${checks.length}`
            : `${failed.length} of ${checks.length} checks failed`}
        </p>
        <ul className="chart-legend">
          <li>
            <span className="chart-key chart-key-line" aria-hidden="true" /> Response time
          </li>
          <li>
            <span className="chart-key chart-key-fail" aria-hidden="true">
              ×
            </span>{' '}
            Failed check
          </li>
        </ul>
      </div>

      <div className="chart-plot" ref={measure}>
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          tabIndex={0}
          role="group"
          aria-label="Response time chart. Use the left and right arrow keys to read each check."
          onPointerMove={handlePointerMove}
          onPointerLeave={(event) => {
            // A keyboard user still has the chart focused: keep their place.
            if (document.activeElement !== event.currentTarget) setActiveId(null);
          }}
          onFocus={() => setActiveId((id) => id ?? points.at(-1).check.id)}
          onBlur={() => setActiveId(null)}
          onKeyDown={handleKeyDown}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line className="chart-grid" x1={MARGIN.left} x2={width - MARGIN.right} y1={yFor(tick)} y2={yFor(tick)} />
              <text className="chart-label" x={MARGIN.left - 8} y={yFor(tick) + 4} textAnchor="end">
                {formatMs(tick)}
              </text>
            </g>
          ))}
          <line className="chart-axis" x1={MARGIN.left} x2={width - MARGIN.right} y1={PLOT_BOTTOM} y2={PLOT_BOTTOM} />

          {failed.map(({ check, x }) => (
            <g key={check.id} className="chart-fail">
              <rect x={x - 3} y={MARGIN.top} width={6} height={PLOT_HEIGHT} />
              <path
                d={`M${x - CROSS} ${PLOT_BOTTOM - CROSS}l${CROSS * 2} ${CROSS * 2}m0 ${-CROSS * 2}l${-CROSS * 2} ${CROSS * 2}`}
              />
            </g>
          ))}

          {successRuns(points).map((run) =>
            run.length === 1 ? (
              <circle key={run[0].check.id} className="chart-point" cx={run[0].x} cy={run[0].y} r={4} />
            ) : (
              <path
                key={run[0].check.id}
                className="chart-line"
                d={run.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('')}
              />
            ),
          )}

          {active && (
            <>
              <line className="chart-crosshair" x1={active.x} x2={active.x} y1={MARGIN.top} y2={PLOT_BOTTOM} />
              {active.check.ok && <circle className="chart-point" cx={active.x} cy={active.y} r={5} />}
            </>
          )}

          {span === 0 ? (
            <text className="chart-label" x={points[0].x} y={HEIGHT - 6} textAnchor="middle">
              {formatTime(start)}
            </text>
          ) : (
            <>
              <text className="chart-label" x={MARGIN.left} y={HEIGHT - 6}>
                {formatTime(start)}
              </text>
              <text className="chart-label" x={width - MARGIN.right} y={HEIGHT - 6} textAnchor="end">
                {formatTime(start + span)}
              </text>
            </>
          )}
        </svg>

        {active && (
          // Shifting by its own share of the width keeps the tooltip inside the chart at both ends.
          <div
            className="chart-tooltip"
            role="status"
            style={{ left: `${(active.x / width) * 100}%`, transform: `translateX(-${(active.x / width) * 100}%)` }}
          >
            {describe(active.check)}
          </div>
        )}
      </div>
    </div>
  );
}
