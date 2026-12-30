// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Dashboard } from '../core/dashboard';
import { openSqlJs } from '../core/db/sqljs';
import { cleanScales, FIT, type Scales } from '../core/scales';
import { STATUSES } from '../core/lifecycle/types';
import { inBrowser } from '../testing/browser';
import { App } from './App';
import { SpectrumPanel, smoothPath } from './SpectrumPanel';

// Scenario names match docs/requirements/features/spectrum-axis-scales.feature.

const wasm = readFileSync(resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'));
const wasmBinary = wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer;

afterEach(cleanup);
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

/** Only what the panel reads. `counts` is one row per repository, in STATUSES order. */
function dashOf(counts: number[][], unclassified = 0): Dashboard {
  const visibleIds = counts.map((_, i) => `demo/repo-${i}`);
  const stories = counts.flatMap((row, i) => row.flatMap((n, k) => Array.from({ length: n }, () => ({ repoId: visibleIds[i], status: STATUSES[k] as string | null }))));
  for (let i = 0; i < unclassified; i++) stories.push({ repoId: visibleIds[i % visibleIds.length], status: null });
  const statusCounts = Object.fromEntries([...STATUSES.map((s, k) => [s, counts.reduce((sum, row) => sum + row[k]!, 0)]), ['Unclassified', unclassified]]);
  return { visibleIds, stories, statusCounts } as unknown as Dashboard;
}
const draw = (dash: Dashboard, scales: Scales = FIT) => render(<SpectrumPanel dash={dash} expanded onToggle={() => {}} scales={scales} onScales={() => {}} />).container;
const box = (c: HTMLElement) => c.querySelector('svg')!.getAttribute('viewBox')!.split(' ').map(Number) as [number, number, number, number];
/** Every y a ridge line can reach: a curve stays between its end points and its control points. */
const ridgeYs = (c: HTMLElement) => [...c.querySelectorAll('.trace')].flatMap((p) => [...p.getAttribute('d')!.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2])));
const ridgeXs = (c: HTMLElement) => [...c.querySelectorAll('.trace')].flatMap((p) => [...p.getAttribute('d')!.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[1])));

describe('Adjustable scales on the lifecycle spectrum (Classic)', () => {
  it('The line fits by default', () => {
    for (const dash of [
      dashOf([[0, 0, 3, 0, 0, 120]]),
      dashOf([[90, 2, 0, 0, 40, 200], [5, 0, 60, 0, 0, 3], [0, 0, 0, 0, 0, 0], [1, 80, 0, 0, 7, 75]]),
      dashOf([[0, 0, 0, 0, 0, 1]], 300), // Unclassified is only a label, so many of them change nothing
      dashOf([[2, 1, 4, 3, 2, 3]]),
    ]) {
      const c = draw(dash);
      const [, , width, height] = box(c);
      expect(height).toBe(250); // the graph's own size: it did not grow, so nothing scrolls
      const ys = ridgeYs(c);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...ys)).toBeLessThanOrEqual(height);
      expect(Math.max(...ridgeXs(c))).toBeLessThanOrEqual(width);
      cleanup();
    }
  });

  it('keeps a curve between the graph\'s edges even when its neighbours pull it past them', () => {
    const d = smoothPath([[0, 100], [10, 20], [20, 25], [30, 100]], 20, 100);
    for (const [, , y] of d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) {
      expect(Number(y)).toBeGreaterThanOrEqual(20);
      expect(Number(y)).toBeLessThanOrEqual(100);
    }
  });

  it('I can change the scales', async () => {
    const db = await openSqlJs({ wasmBinary });
    render(<App open={() => Promise.resolve(db)} />);
    const panel = await screen.findByRole('region', { name: 'Lifecycle spectrum' }, { timeout: 15_000 });
    await within(panel).findByRole('img', { name: /Done [1-9]/ }, { timeout: 15_000 });
    const slide = (name: string, value: number) => fireEvent.change(within(panel).getByRole('slider', { name }), { target: { value: String(value) } });
    const height = () => Math.max(...ridgeYs(panel)) - Math.min(...ridgeYs(panel));
    const width = () => Math.max(...ridgeXs(panel)) - Math.min(...ridgeXs(panel));
    const [w, h] = [width(), height()];

    slide('X scale', 200);
    expect(width()).toBeGreaterThan(w * 1.8);
    expect(height()).toBeCloseTo(h, 0);
    slide('Y scale', 300);
    expect(height()).toBeGreaterThan(h * 1.5);
    expect(Math.min(...ridgeYs(panel))).toBeGreaterThanOrEqual(0); // the drawing grew with it, so nothing is cut off
    expect(within(panel).getByText('300%')).toBeTruthy();

    await userEvent.click(within(panel).getByRole('button', { name: 'Fit' }));
    expect(width()).toBeCloseTo(w, 0);
    expect(height()).toBeCloseTo(h, 0);
  }, 40_000);

  it('The scales are kept', async () => {
    const db = await openSqlJs({ wasmBinary });
    const open = () => Promise.resolve(db);
    render(<App open={open} />);
    fireEvent.change(await screen.findByRole('slider', { name: 'X scale' }, { timeout: 15_000 }), { target: { value: '150' } });
    fireEvent.change(screen.getByRole('slider', { name: 'Y scale' }), { target: { value: '225' } });
    cleanup();
    render(<App open={open} />); // a restart that keeps its data
    expect((await screen.findByRole('slider', { name: 'X scale' }, { timeout: 15_000 }) as HTMLInputElement).value).toBe('150');
    expect((screen.getByRole('slider', { name: 'Y scale' }) as HTMLInputElement).value).toBe('225');
  }, 40_000);

  it('falls back to Fit when the saved scales make no sense', () => {
    expect(cleanScales(undefined)).toEqual(FIT);
    expect(cleanScales({ x: 'wide', y: Number.NaN })).toEqual(FIT);
    expect(cleanScales({ x: 9000, y: -4 })).toEqual({ x: 300, y: 50 });
    expect(cleanScales({ x: 150, y: 75 })).toEqual({ x: 150, y: 75 });
  });
});

// Scenario names match docs/requirements/features/unclassified-label.feature.
describe('"Unclassified" stops looking like a button (Classic)', () => {
  const label = (c: HTMLElement) => [...c.querySelectorAll('svg text')].find((t) => t.textContent === 'Unclassified')!;

  it('It reads as a label', () => {
    const c = draw(dashOf([[3, 1, 5, 3, 2, 4]], 7));
    expect(c.querySelector('svg')!.querySelector('rect, button, a, [role="button"], [tabindex]')).toBeNull();
    const seen = inBrowser<{ cursor: string[]; colour: string[] }>({
      css: ['src/ui/tokens.css', 'src/ui/app.css'].map((f) => readFileSync(f, 'utf8')).join('\n'),
      body: c.innerHTML,
      script: `const words = [...document.querySelectorAll('svg text')];
        const at = words.findIndex((t) => t.textContent === 'Unclassified');
        const mine = [words[at], words[at + 1]].map((t) => getComputedStyle(t));
        const muted = getComputedStyle(words.find((t) => t.textContent === 'Planning')).fill;
        return { cursor: mine.map((s) => s.cursor), colour: mine.map((s) => s.fill === muted ? 'muted' : s.fill) };`,
    });
    expect(label(c).nextElementSibling!.textContent).toBe('7');
    expect(seen).toEqual({ cursor: ['default', 'default'], colour: ['muted', 'muted'] });
  }, 60_000);

  it('It sits on the left', () => {
    const c = draw(dashOf([[3, 1, 5, 3, 2, 4]], 7));
    const x = Number(label(c).getAttribute('x'));
    expect(x).toBeLessThan(Math.min(...ridgeXs(c)));
    const planning = [...c.querySelectorAll('svg text')].find((t) => t.textContent === 'Planning')!;
    expect(label(c).getAttribute('y')).toBe(planning.getAttribute('y'));
  });
});
