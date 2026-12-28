// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openSqlJs } from '../core/db/sqljs';
import { App } from './App';
import { ExtLink } from './links';

// Scenario names match docs/requirements/features/clear-link-labels.feature.

const wasm = readFileSync(resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'));
const wasmBinary = wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer;
const LONG = { timeout: 15_000 };

beforeAll(() => void openSqlJs({ wasmBinary }));
beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  vi.stubGlobal('Image', class { onload?: () => void; set src(_: string) { queueMicrotask(() => this.onload?.()); } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.look;
});

/** The line that belongs to a link, as a screen reader finds it too. */
const lineOf = (a: Element) => document.getElementById(a.getAttribute('aria-describedby') ?? '')?.textContent ?? null;

async function boot() {
  const db = await openSqlJs({ wasmBinary });
  const user = userEvent.setup();
  render(<App open={() => Promise.resolve(db)} />);
  await screen.findByRole('region', { name: 'Attention required' }, LONG);
  await waitFor(() => expect(screen.getByText(/Synced (just now|\d+ min ago)/)).toBeTruthy(), LONG);
  return user;
}

function expectEveryLinkLabelled() {
  const links = [...document.querySelectorAll('a[href]')];
  expect(links.length).toBeGreaterThan(10);
  for (const a of links) expect(lineOf(a), a.outerHTML).toMatch(/^Opens .+ on GitHub$/);
}

describe('Every GitHub link says where it goes', () => {
  it('A link says where it goes', async () => {
    await boot();
    const row = within(screen.getByRole('region', { name: 'Pull requests' })).getByRole('link', { name: '#21' });
    expect(lineOf(row)).toBe('Opens pull request on GitHub');
  }, 40_000);

  it('Issues say so too', async () => {
    await boot();
    const issue = within(screen.getByRole('region', { name: 'Attention required' })).getByRole('link', { name: 'Issue #30' });
    expect(lineOf(issue)).toBe('Opens issue on GitHub');
  }, 40_000);

  it('Story cards say where their links go', async () => {
    const user = await boot();
    const card = document.querySelector<HTMLElement>('.card[data-story="orbit-decay-alerts"]')!;
    expect(lineOf(within(card).getByRole('link', { name: 'PR #21' }))).toBe('Opens the pull request on GitHub');
    await user.click(within(card).getByRole('button', { name: 'Orbit decay alerts' }));
    expect(lineOf(within(card).getByRole('link', { name: 'Story file' }))).toBe("Opens this story's file on GitHub");
  }, 40_000);

  it('Both looks', async () => {
    const user = await boot();
    await user.click(within(document.querySelector<HTMLElement>('.card[data-story="orbit-decay-alerts"]')!).getByRole('button', { name: 'Orbit decay alerts' }));
    expectEveryLinkLabelled();
    await user.click(screen.getByRole('button', { name: 'Atmosphere' }));
    await user.click(within(await screen.findByRole('region', { name: 'Needs you' }, LONG)).getByRole('button', { name: /^Orbit decay alerts/ }));
    expect(within(screen.getByRole('region', { name: 'Story: Orbit decay alerts' })).getAllByRole('link')).toHaveLength(2);
    expectEveryLinkLabelled();
  }, 40_000);

  it('names each kind of page, and says nothing when there is no link', () => {
    const at = (path: string) => {
      const { container, unmount } = render(<ExtLink href={`https://github.com/${path}`}>x</ExtLink>);
      const line = lineOf(container.querySelector('a')!);
      unmount();
      return line;
    };
    expect(at('a/b/actions/runs/9')).toBe('Opens workflow run on GitHub');
    expect(at('a/b/blob/main/docs/x.feature')).toBe("Opens this story's file on GitHub");
    expect(at('a/b')).toBe('Opens repository on GitHub');
    expect(at('settings/personal-access-tokens/new?name=x')).toBe('Opens the token form on GitHub');
    expect(at('a/b/wiki')).toBe('Opens a page on GitHub');
    const { container } = render(<ExtLink href={null} after=", later">x</ExtLink>);
    expect(container.textContent).toBe('x, later');
  });
});
