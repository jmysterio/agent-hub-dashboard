// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRuntime } from '../app/runtime';
import type { Dashboard } from '../core/dashboard';
import type { SqlDb } from '../core/db/sqldb';
import { openSqlJs } from '../core/db/sqljs';
import { LowerDecks } from './atmosphere/LowerDecks';
import { AgentsPanel } from './OpsPanels';

// Scenario names match docs/requirements/features/agent-retry-graphs.feature. The counting itself is tested in core/ops.test.ts.

const wasm = readFileSync(resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'));
const wasmBinary = wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer;

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  vi.stubGlobal('Image', class { onload?: () => void; set src(_: string) { queueMicrotask(() => this.onload?.()); } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The demo after a sync, with the saved runs changed by `sql`. */
async function demo(sql?: string): Promise<Dashboard> {
  const db: SqlDb = await openSqlJs({ wasmBinary });
  const rt = await createRuntime({ db });
  await rt.refresh();
  if (sql) await db.batch([{ sql }]);
  return rt.dashboard([], 60);
}
const LOOKS = {
  Atmosphere: (dash: Dashboard) => <LowerDecks dash={dash} monitors={{}} now={new Date(dash.generatedAt)} sync="" rate={null} onConnection={() => {}} />,
  Classic: (dash: Dashboard) => <AgentsPanel dash={dash} expanded onToggle={() => {}} />,
};
function agent(look: keyof typeof LOOKS, dash: Dashboard, name = 'Jesse') {
  cleanup();
  render(LOOKS[look](dash));
  return screen.getByText(name).closest('li')!;
}
const line = (li: HTMLElement) => li.querySelector('.scope .trace')?.getAttribute('d') ?? null;
/** The heights the line passes through, left to right. */
const heights = (li: HTMLElement) => [...line(li)!.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => Number(m[1]));

describe("Jesse's screen shows his retries, like an oscilloscope", () => {
  it('Retries show as a line', async () => {
    const li = agent('Atmosphere', await demo());
    expect(li.textContent).toContain('4 retries since Dec 11');
    const y = heights(li);
    expect(y).toHaveLength(13); // Dec 11 to Dec 23
    expect(y[12]).toBeLessThan(y[9]!); // two on the 23rd, one on the 20th
    expect(y[9]).toBeLessThan(y[0]!); // and none on the 11th
  }, 20_000);

  it('No retries is a flat line', async () => {
    const li = agent('Atmosphere', await demo("UPDATE workflow_runs SET conclusion = 'success'"));
    expect(li.textContent).toContain('0 retries since Dec 11');
    expect(new Set(heights(li)).size).toBe(1);
  }, 20_000);

  it("No data isn't shown as zero", async () => {
    const dash = await demo('DELETE FROM workflow_runs');
    for (const look of ['Atmosphere', 'Classic'] as const) {
      const li = agent(look, dash);
      expect(within(li).getByText('No data yet')).toBeTruthy();
      expect(line(li)).toBeNull();
      expect(li.textContent).not.toMatch(/\d+ retr/);
    }
  }, 20_000);

  it('Classic shows the same numbers', async () => {
    const dash = await demo();
    const atmosphere = agent('Atmosphere', dash);
    const classic = agent('Classic', dash);
    expect(classic.textContent).toContain('4 retries since Dec 11');
    expect(line(classic)).toBe(line(atmosphere));
  }, 20_000);

  it('The other agents stay as they are', async () => {
    const dash = await demo();
    const marie = agent('Atmosphere', dash, 'Marie');
    expect(within(marie).getByText('No signal')).toBeTruthy();
    expect(marie.querySelector('.crt canvas')).toBeTruthy();
    expect(document.querySelectorAll('.scope')).toHaveLength(1);
    expect(agent('Classic', dash, 'Marie').querySelector('.scope')).toBeNull();
    expect(document.querySelectorAll('.scope')).toHaveLength(1);
  }, 20_000);
});
