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
      dashOf([[0, 0, 0, 0, 0, 1]], 300), // the Unclassified square has to fit too
      dashOf([[2, 1, 4, 3, 2, 3]]),
    ]) {
      const c = draw(dash);
      const [, , width, height] = box(c);
      expect(height).toBe(250); // the graph's own size: it did not grow, so nothing scrolls
      const ys = [...ridgeYs(c), Number(c.querySelector('.sq')!.getAttribute('y'))];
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
