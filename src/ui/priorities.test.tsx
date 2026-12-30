// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { openSqlJs } from '../core/db/sqljs';
import { App } from './App';

// Scenario names match docs/requirements/features/priorities-box-readable.feature.

// The demo hub, with Agent Hub's own priorities.md as it was on 2026-12-28. Everything else is the real app.
vi.mock(import('../fixtures/demo-world'), async (original) => {
  const real = await original();
  return {
    ...real,
    demoWorld: () => {
      const world = real.demoWorld();
      world.repos.find((r) => r.fullName === 'demo/agent-hub')!.files['main']!['priorities.md'] = readFileSync('src/fixtures/priorities-2026-12-28.md', 'utf8');
      return world;
    },
  };
});

const wasm = readFileSync(resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'));
const wasmBinary = wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer;
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  return void openSqlJs({ wasmBinary });
});
afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.look;
});

describe.each(['Classic', 'Atmosphere'])('The priorities box in the %s look', (look) => {
  async function box() {
    const db = await openSqlJs({ wasmBinary });
    render(<App open={() => Promise.resolve(db)} />);
    await userEvent.click(await screen.findByRole('button', { name: look }, { timeout: 15_000 }));
    await screen.findByText(/^Obsidian/, {}, { timeout: 15_000 });
    return screen.getByRole('region', { name: 'Priorities' });
  }

  it('Each priority shows by name', async () => {
    const names = within(await box()).getAllByRole('heading', { level: 3 });
    expect(names.map((h) => h.textContent)).toEqual([
      '1.Agent Hub — Build a dependable development ecosystem', '2.Obsidian — Plan its introduction into my workflow',
      '3.Become a more capable, creative AI developer', '4.Fieldnotes — Plan and create', '5.Create more. Learn more.',
    ]);
    const second = names[1]!.closest('li')!;
    expect(second.textContent).toContain('Start small. Establish value before expanding.');
    expect(second.textContent).not.toContain('Fieldnotes');
    expect(screen.queryByText(/Prioritize impact/)).toBeNull();
  }, 40_000);

  it('The date shows', async () => expect(within(await box()).getByText('Updated 2026-12-19')).toBeTruthy(), 40_000);

  it('One click opens the file to edit', async () => {
    const region = await box();
    const link = within(region).getByRole('link', { name: 'Edit on GitHub' });
    expect(link.getAttribute('href')).toBe('https://github.com/demo/agent-hub/edit/priorities/priorities.md');
    expect(document.getElementById(link.getAttribute('aria-describedby')!)!.textContent).toBe('Opens the edit page on GitHub');
    expect(region.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
  }, 40_000);
});
