// @vitest-environment jsdom
import { inBrowser } from '../testing/browser';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dashboard } from '../core/dashboard';
import type { Status } from '../core/lifecycle/types';
import { ColumnView } from './atmosphere/ColumnView';
import { Crt } from './atmosphere/Crt';
import type { SkyChange } from './atmosphere/sky';
import { startWaterScene } from './waterScene';

// Scenario names match docs/requirements/features/animations-wait-for-me.feature.
// jsdom draws nothing, so the canvas is a stand-in that writes down what the real scenes ask it to draw.

let hidden = false;
const setHidden = (on: boolean) => act(() => {
  hidden = on;
  document.dispatchEvent(new Event('visibilitychange'));
});
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

/** Circles drawn since the picture was last cleared. */
let circles: { y: number; r: number }[] = [];
/** The time the water was last drawn at, in seconds. */
let waterTime = 0;

const paper = new Proxy({} as Record<string, unknown>, {
  get: (own, name: string) => own[name] ?? (() => {}),
});
Object.assign(paper, {
  clearRect: () => void (circles = []),
  arc: (_x: number, y: number, r: number) => void circles.push({ y, r }),
  createRadialGradient: () => ({ addColorStop() {} }),
  createLinearGradient: () => ({ addColorStop() {} }),
  createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
});
const gl = new Proxy({} as Record<string, unknown>, {
  get: (_own, name: string) => {
    if (name === 'getUniformLocation') return (_p: unknown, uniform: string) => uniform;
    if (name === 'uniform1f') return (uniform: string, v: number) => void (uniform === 'uTime' && (waterTime = v));
    return () => ({}); // truthy, so every "did it compile" check passes
  },
});

beforeEach(() => {
  hidden = false;
  circles = [];
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  HTMLCanvasElement.prototype.getContext = ((kind: string) => (kind === '2d' ? paper : kind === 'webgl' ? gl : null)) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (document as { hidden?: boolean }).hidden;
});

const dashAt = (status: Status) => ({
  repos: [{ id: 'demo/one', lastSuccessAt: '2026-12-23T14:00:00Z' }], visibleIds: ['demo/one'], pulls: [],
  stories: [{ repoId: 'demo/one', id: 'story', title: 'A story', status, updatedAt: null }],
}) as unknown as Dashboard;

function column() {
  const news: SkyChange[][] = [];
  const onNews = (c: SkyChange[]) => void news.push(c);
  const view = (status: Status) => <ColumnView dash={dashes[status] ??= dashAt(status)} things={NONE} weather={CLEAR} news={null} fresh={EMPTY} onNews={onNews} picked={null} onPick={() => {}} />;
  const dashes: Partial<Record<Status, Dashboard>> = {};
  const { rerender } = render(view('Backlog'));
  return { news, sync: (status: Status) => rerender(view(status)) };
}
const NONE: never[] = [];
const EMPTY: ReadonlySet<string> = new Set();
const CLEAR = { name: 'Clear', storm: 0, line: '' } as const;
/** How far down the column the story's ball is. It is the biggest circle: its trail is smaller. */
const ball = () => circles.reduce((a, b) => (b.r > a.r ? b : a)).y;

describe('Animations wait until I\'m looking', () => {
  it('Hidden, they hold', () => {
    const { news, sync } = column();
    pass(500);
    const at = ball();
    setHidden(true);
    sync('Done');
    pass(60_000);
    expect(news).toEqual([]);
    expect(ball()).toBe(at);
  });

  it('Back, they play', () => {
    const { news, sync } = column();
    pass(500);
    const start = ball();
    setHidden(true);
    for (const s of ['Ready to build', 'In progress', 'Done'] as const) {
      sync(s);
      pass(20_000);
    }
    setHidden(false);
    pass(100);
    expect(Math.abs(ball() - start)).toBeLessThan(20); // it sets off from where it was, it does not jump to the end
    pass(800);
    const half = ball();
    pass(5000);
    expect(half).toBeGreaterThan(start + 50);
    expect(ball()).toBeGreaterThan(half + 50);
    expect(news.map((c) => c.map((x) => x.kind === 'story' && [x.from, x.to]))).toEqual([[['Backlog', 'Done']]]); // three moves, one trip
    setHidden(true);
    setHidden(false);
    pass(1000);
    expect(news).toHaveLength(1);
  });

  it('a story that moved and came back while away makes no trip', () => {
    const { news, sync } = column();
    pass(500);
    setHidden(true);
    sync('In progress');
    sync('Backlog');
    setHidden(false);
    pass(3000);
    expect(news).toEqual([]);
  });

  it('a trip cut short by leaving carries on from the same place', () => {
    const { sync } = column();
    pass(500);
    sync('Done');
    pass(800);
    const mid = ball();
    setHidden(true);
    pass(60_000);
    setHidden(false);
    pass(34);
    expect(Math.abs(ball() - mid)).toBeLessThan(45);
    pass(3000);
    expect(ball()).toBeGreaterThan(mid + 50);
  });

  it('Every animation on the page', () => {
    // The Classic look's sea.
    const canvas = document.createElement('canvas');
    const scene = startWaterScene(canvas);
    expect(scene.ok).toBe(true);
    pass(1000);
    const sea = waterTime;
    expect(sea).toBeGreaterThan(40);
    setHidden(true);
    pass(60_000);
    expect(waterTime).toBe(sea);
    setHidden(false);
    pass(200);
    expect(waterTime - sea).toBeLessThan(0.4); // no jump in the waves
    scene.stop();

    // A monitor in the Atmosphere look, on static while it changes its picture.
    const { container, rerender } = render(<Crt picture={1} />);
    const snowing = () => container.querySelector('canvas')!.className === 'on';
    pass(1000);
    expect(snowing()).toBe(false);
    setHidden(true);
    rerender(<Crt picture={2} />);
    pass(60_000);
    expect(snowing()).toBe(true);
    setHidden(false);
    pass(1000);
    expect(snowing()).toBe(true);
    pass(1500);
    expect(snowing()).toBe(false);

  });

  it('Every animation on the page: the CSS ones hold too, in a real browser', () => {
    // Both looks' styles, one real animation from each kind of place, and the attribute App sets (see atmosphere.test.tsx).
    const css = ['src/ui/app.css', 'src/ui/atmosphere/atmosphere.css'].map((f) => readFileSync(resolve(process.cwd(), f), 'utf8')).join('\n');
    const seen = inBrowser<Record<'before' | 'away' | 'back', string[]>>({
      css: `${css}\n.probe, .probe::before { content: ''; animation: arrive 9s; }`,
      body: '<div class="atmo"><div class="strata"><ul><li class="fresh"><button>New story</button></li></ul></div></div><p class="probe">Any other animation</p>',
      script: `
        const states = () => document.getAnimations().map((a) => a.playState);
        const before = states();
        document.documentElement.dataset.away = '';
        const away = states();
        delete document.documentElement.dataset.away;
        return { before, away, back: states() };`,
    });
    expect(seen.before.length).toBeGreaterThanOrEqual(3);
    expect(new Set(seen.before)).toEqual(new Set(['running']));
    expect(seen.away).toEqual(seen.before.map(() => 'paused'));
    expect(seen.back).toEqual(seen.before);
  }, 60_000);
});
