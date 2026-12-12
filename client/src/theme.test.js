// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');

/** The custom properties declared in the rule that starts with `selector`. */
function tokens(selector) {
  const start = css.indexOf(`\n${selector} {`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}

const dark = tokens(':root');
const themes = { dark, light: { ...dark, ...tokens(":root[data-theme='light']") } };

/** WCAG 2 contrast ratio between two hex colours. */
function contrast(a, b) {
  const luminance = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_PAIRS = [
  ['text', 'bg'],
  ['text', 'surface'],
  ['text', 'surface-2'],
  ['muted', 'bg'],
  ['muted', 'surface'],
  ['muted', 'surface-2'],
  ['muted', 'down-bg'],
  ['muted', 'paused-bg'],
  ['link', 'bg'],
  ['link', 'surface'],
  ['up', 'up-bg'],
  ['up', 'surface'],
  ['down', 'down-bg'],
  ['down', 'surface'],
  ['pending', 'pending-bg'],
  ['on-primary', 'primary'],
  ['on-primary', 'primary-hover'],
];

describe.each(Object.entries(themes))('%s theme', (_, theme) => {
  it.each(TEXT_PAIRS)('%s on %s is readable (4.5:1)', (fg, bg) => {
    expect(contrast(theme[fg], theme[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['chart-line', 'chart-fail'])('%s stands out from the card (3:1)', (mark) => {
    expect(contrast(theme[mark], theme.surface)).toBeGreaterThanOrEqual(3);
  });
});
