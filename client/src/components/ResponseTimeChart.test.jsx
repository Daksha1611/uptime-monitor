import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import ResponseTimeChart from './ResponseTimeChart.jsx';

const BASE = Date.parse('2026-01-15T12:00:00Z');
const at = (minute) => new Date(BASE + minute * 60_000).toISOString();

const ok = (minute, responseTimeMs = 100) => ({
  id: `c${minute}`,
  ok: true,
  statusCode: 200,
  responseTimeMs,
  error: null,
  createdAt: at(minute),
});

const fail = (minute, overrides = {}) => ({
  id: `c${minute}`,
  ok: false,
  statusCode: 503,
  responseTimeMs: 5,
  error: 'HTTP 503',
  createdAt: at(minute),
  ...overrides,
});

/** Takes checks oldest first for readability; the component gets them newest first, like the API. */
const renderChart = (...oldestFirst) => render(<ResponseTimeChart checks={[...oldestFirst].reverse()} />);

/** The line's vertices as [x, y] pairs. */
const vertices = (path) =>
  [...path.getAttribute('d').matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

const tooltipText = (check, detail) => `${new Date(check.createdAt).toLocaleString()} · ${detail}`;

function expectNoInvalidNumbers(container) {
  for (const element of container.querySelectorAll('svg, svg *, .chart-tooltip')) {
    for (const { name, value } of element.attributes) {
      expect(`${element.tagName} ${name}="${value}"`).not.toMatch(/NaN|Infinity|undefined/);
    }
  }
}

describe('ResponseTimeChart', () => {
  it('plots a successful check and marks a failed one with a cross instead', () => {
    const { container } = renderChart(ok(0), fail(1));

    expect(container.querySelectorAll('.chart-point')).toHaveLength(1);
    expect(container.querySelectorAll('.chart-fail')).toHaveLength(1);
    expect(container.querySelector('.chart-line')).toBeNull();
  });

  it('breaks the line at a failure, keeping oldest on the left', () => {
    const { container } = renderChart(ok(0), ok(1), ok(2), fail(3), ok(4));

    const lines = container.querySelectorAll('.chart-line');
    expect(lines).toHaveLength(1);
    const xs = vertices(lines[0]).map(([x]) => x);
    expect(xs).toHaveLength(3);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));

    const points = container.querySelectorAll('.chart-point');
    expect(points).toHaveLength(1);
    const failX = Number(container.querySelector('.chart-fail rect').getAttribute('x')) + 3;
    expect(xs.at(-1)).toBeLessThan(failX);
    expect(Number(points[0].getAttribute('cx'))).toBeGreaterThan(failX);
  });

  it('draws a separate line on each side of a failure', () => {
    const { container } = renderChart(ok(0), ok(1), fail(2), ok(3), ok(4));

    const lines = container.querySelectorAll('.chart-line');
    expect(lines).toHaveLength(2);
    lines.forEach((line) => expect(vertices(line)).toHaveLength(2));
  });

  it('counts the failed checks', () => {
    renderChart(ok(0), fail(1), fail(2), ok(3));

    expect(screen.getByText('2 of 4 checks failed')).toBeInTheDocument();
  });

  it('says when no checks failed', () => {
    renderChart(ok(0), ok(1), ok(2));

    expect(screen.getByText('No failed checks in the last 3')).toBeInTheDocument();
  });

  it('reads each check with keyboard focus and the arrow keys, stopping at both ends', async () => {
    const user = userEvent.setup();
    const oldest = ok(0, 120);
    const middle = fail(1, { statusCode: null, error: 'Connection refused' });
    const newest = ok(2, 80);
    renderChart(oldest, middle, newest);
    expect(screen.queryByRole('status')).toBeNull();

    await user.tab();
    expect(screen.getByRole('group', { name: /Response time chart/ })).toHaveFocus();
    const tooltip = screen.getByRole('status');
    expect(tooltip).toHaveTextContent(tooltipText(newest, '80 ms'));

    await user.keyboard('{ArrowRight}');
    expect(tooltip).toHaveTextContent(tooltipText(newest, '80 ms'));

    await user.keyboard('{ArrowLeft}');
    expect(tooltip).toHaveTextContent(tooltipText(middle, 'Failed: Connection refused'));

    await user.keyboard('{ArrowLeft}');
    expect(tooltip).toHaveTextContent(tooltipText(oldest, '120 ms'));

    await user.keyboard('{ArrowLeft}');
    expect(tooltip).toHaveTextContent(tooltipText(oldest, '120 ms'));

    await user.keyboard('{ArrowRight}');
    expect(tooltip).toHaveTextContent(tooltipText(middle, 'Failed: Connection refused'));
  });

  it('keeps the keyboard selection when the pointer leaves a focused chart', async () => {
    const user = userEvent.setup();
    const oldest = ok(0, 120);
    renderChart(oldest, ok(1), ok(2));
    await user.tab();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');

    fireEvent.pointerLeave(screen.getByRole('group'));

    expect(screen.getByRole('status')).toHaveTextContent(tooltipText(oldest, '120 ms'));
  });

  it('falls back to the HTTP status when a failure has no error message', async () => {
    const user = userEvent.setup();
    const check = fail(0, { statusCode: 502, error: null });
    renderChart(check);

    await user.tab();

    expect(screen.getByRole('status')).toHaveTextContent(tooltipText(check, 'Failed: HTTP 502'));
  });

  it('hides the tooltip when the chart loses focus', async () => {
    const user = userEvent.setup();
    renderChart(ok(0), ok(1));

    await user.tab();
    expect(screen.getByRole('status')).toBeInTheDocument();
    await user.tab();

    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows only crosses and no y-axis labels when every check failed', () => {
    const { container } = renderChart(fail(0), fail(1), fail(2));

    expect(screen.getByText('3 of 3 checks failed')).toBeInTheDocument();
    expect(container.querySelectorAll('.chart-fail')).toHaveLength(3);
    expect(container.querySelectorAll('.chart-line, .chart-point, .chart-grid')).toHaveLength(0);
    expect(screen.queryByText(/^\d+ ms$/)).toBeNull();

    act(() => screen.getByRole('group').focus());
    expectNoInvalidNumbers(container);
  });

  it.each([
    ['successful', ok(0)],
    ['failed', fail(0)],
    ['zero-millisecond', ok(0, 0)],
  ])('renders a single %s check with valid SVG numbers', (_, check) => {
    const { container } = renderChart(check);
    expectNoInvalidNumbers(container);

    act(() => screen.getByRole('group').focus());
    expectNoInvalidNumbers(container);
  });

  it('shows a message instead of a chart when there are no checks', () => {
    const { container } = render(<ResponseTimeChart checks={[]} />);

    expect(screen.getByText(/No checks yet/)).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
  });
});
