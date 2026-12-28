import { STATUSES, type Status } from '../../core/lifecycle/types';
import { LAYERS, loadImage, type LayerName } from './art';
import { ball, prefersStill, stroke, type Pt, type Tone } from './canvas';
import { ballSize, berth, drawBolt, drawWires, LAYER, makeBolt, makePainter, TOWER, type Bolt, type Painter, type Sky } from './columnScene';
import type { SkyChange } from './sky';
import { isAway, onBack } from '../viewing';

export interface ColumnBall {
  key: string;
  status: Status;
  tone: Tone;
}

export interface ColumnState {
  storm: number;
  /** Nothing is known yet: keep the fog bank in. */
  fogged: boolean;
  balls: ColumnBall[];
  picked: string | null;
  hovered: string | null;
}

export interface ColumnElements {
  /** The box the column and its labels sit in. Gets the `--k` scale. */
  zone: HTMLElement;
  photos: HTMLCanvasElement;
  wires: HTMLCanvasElement;
  /** Holds one `[data-layer]` per state and one `[data-key]` per story name, which the leader lines point at. */
  labels: HTMLElement;
}

export interface ColumnOptions {
  /** The photo layers cannot run (no WebGL 2, or the context was lost). The caller shows the still picture; the wireframe carries on. */
  onStill?: () => void;
  /** The column's scale, whenever the window changes it. */
  onScale?: (k: number) => void;
}

export interface Column {
  update(state: ColumnState, changes?: SkyChange[]): void;
  /** The story under a point on the page, if any. */
  hit(clientX: number, clientY: number): string | null;
  /** Redraw soon. Only matters under reduced motion, where nothing redraws by itself. */
  nudge(): void;
  stop(): void;
}

const CENTER = TOWER.w / 2;
/** How long a ball takes to reach its new layer. The monitors stay on static for as long. */
export const TRAVEL_MS = 1700;
const FRAME_MS = 32;
const COLORS: Record<Status, string> = { Planning: '#c9bdfb', Backlog: '#a5a6cf', 'Ready to build': '#8fdc6c', 'In progress': '#ff9440', 'Review ready': '#b4dcff', Done: '#6ea6ff' };
const TETHER: Record<Tone, string> = { done: 'rgba(160,225,255,.7)', hot: 'rgba(255,120,60,.85)', norm: 'rgba(255,215,90,.75)' };

interface Shown extends ColumnBall {
  x: number;
  y: number;
  toX: number;
  toY: number;
  r: number;
  /** Set while the ball travels to a new layer. */
  trip?: { x: number; y: number; at: number; change: SkyChange };
}

/**
 * Runs the column: weather that eases, story balls that travel, and one-off effects when a story lands.
 * At most 30 frames a second, paused when hidden or scrolled away, one still frame under reduced motion.
 */
export function startColumn(els: ColumnElements, options: ColumnOptions = {}): Column {
  const g = els.wires.getContext('2d');
  const motion = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let still = prefersStill();
  let state: ColumnState = { storm: 0, fogged: false, balls: [], picked: null, hovered: null };
  let painter: Painter | null = null;
  let stopped = false;
  let onScreen = true;
  let raf = 0;
  let last = 0;
  let k = 1;
  let dpr = 1;
  /** Photo resolution. Steps down if the computer cannot keep up. */
  let quality = 1.5;
  let slow = 0;
  let started = performance.now();
  let nextLightning = started + 5200;
  const sky: Sky = { storm: 0, rain: 0, fog: 0, swell: 0, glow: 0, flash: 0, bloom: 0, heat: 0, power: still ? 1.2 : 0, fx: 250, fy: 210 };
  const push = { rain: 0, fog: 0, swell: 0, glow: 0, bloom: 0, heat: 0 };
  const shown = new Map<string, Shown>();
  let bolts: { bolt: Bolt; at: number }[] = [];

  // ---------------------------------------------------------------- effects

  function strike(to?: { x: number; y: number }): void {
    const x = to?.x ?? 90 + Math.random() * 260;
    sky.fx = x + (Math.random() - 0.5) * 50;
    sky.fy = 200;
    sky.flash = 1;
    bolts.push({ bolt: makeBolt(sky.fx, 215, x, to?.y ?? 440), at: performance.now() });
  }

  function land(change: SkyChange, at?: { x: number; y: number }): void {
    if (change.kind === 'repo') sky.flash = 0.3;
    else if (change.to === 'Planning') sky.flash = 0.25;
    else if (change.to === 'Backlog') push.fog = 1;
    else if (change.to === 'Ready to build') Object.assign(push, { rain: 1, bloom: 0.9 });
    else if (change.to === 'In progress') {
      strike(at);
      push.heat = 1;
    } else if (change.to === 'Review ready') push.swell = 1;
    else if (change.to === 'Done') push.glow = 1;
    else push.fog = 0.6; // the app lost sight of it
  }

  // ---------------------------------------------------------------- state in

  function update(next: ColumnState, changes: SkyChange[] = []): void {
    if (state.storm > 0 && next.storm === 0 && !next.fogged) Object.assign(push, { glow: 0.7, bloom: 0.5 }); // the list cleared
    state = next;
    const now = performance.now();
    const moved = new Map(changes.flatMap((c) => (c.kind === 'story' ? [[c.key, c] as const] : [])));
    const keep = new Set<string>();
    let trips = 0;
    for (const status of STATUSES) {
      // Ordered by key, so a new update never shuffles the balls that did not move.
      const layer = next.balls.filter((b) => b.status === status).sort((a, b) => a.key.localeCompare(b.key));
      layer.forEach((b, i) => {
        keep.add(b.key);
        const { x, y } = berth(status, i, layer.length, b.key);
        const was = shown.get(b.key);
        const s: Shown = was ? Object.assign(was, b) : { ...b, x, y, toX: x, toY: y, r: 8 };
        s.toX = x;
        s.toY = y;
        s.r = ballSize(layer.length);
        const change = moved.get(b.key);
        if (change) {
          if (still) Object.assign(s, { x, y });
          else s.trip = { x: was?.x ?? CENTER, y: was?.y ?? -10, at: now + Math.min(3000, 220 * trips++), change };
          if (still) land(change);
        } else if (still && !s.trip) Object.assign(s, { x, y });
        shown.set(b.key, s);
      });
    }
    for (const key of [...shown.keys()]) if (!keep.has(key)) shown.delete(key);
    for (const c of changes) if (c.kind === 'repo' || c.to === null) land(c);
    if (still) nudge();
  }

  // ---------------------------------------------------------------- drawing

  function size(): void {
    const width = window.innerWidth;
    const room = width > 1330 ? els.zone.clientWidth - 44 - (width >= 1700 ? 200 : 170) - 232 : width > 700 ? els.zone.clientWidth - 240 : els.zone.clientWidth;
    const tall = width > 1130 ? Math.max(1, (window.innerHeight - 50) / TOWER.h) : 1.1;
    const next = Math.min(1.4, Math.max(0.62, Math.min(tall, room / TOWER.w)));
    if (next !== k) {
      k = next;
      els.zone.style.setProperty('--k', String(k));
      options.onScale?.(k);
    }
    dpr = Math.min(2, window.devicePixelRatio || 1);
    fit(els.photos, TOWER.w * k * Math.min(quality, dpr), TOWER.h * k * Math.min(quality, dpr));
    fit(els.wires, els.zone.clientWidth * dpr, els.zone.clientHeight * dpr);
    nudge();
  }
  const fit = (c: HTMLCanvasElement, w: number, h: number) => {
    const [cw, ch] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
    if (c.width !== cw) c.width = cw;
    if (c.height !== ch) c.height = ch;
  };

  function ease(dt: number): void {
    const to = (a: number, b: number, rate: number) => a + (b - a) * (1 - Math.exp(-dt * rate));
    if (still) {
      Object.assign(sky, { storm: state.storm, rain: downpour(), fog: state.fogged ? 0.75 : 0, swell: 0, glow: 0, bloom: 0, heat: 0, flash: 0, power: 1.2 });
      return;
    }
    for (const n of Object.keys(push) as (keyof typeof push)[]) {
      push[n] *= Math.exp(-dt * 0.34);
      if (push[n] < 0.01) push[n] = 0;
    }
    sky.storm = to(sky.storm, state.storm, 0.9);
    sky.power = to(sky.power, 1.2, 1.4);
    sky.rain = to(sky.rain, Math.max(push.rain, downpour()), 2);
    sky.fog = to(sky.fog, Math.max(push.fog, state.fogged ? 0.75 : 0), 2);
    sky.swell = to(sky.swell, push.swell, 1.6);
    sky.glow = to(sky.glow, push.glow, 2);
    sky.bloom = to(sky.bloom, push.bloom, 1.4);
    sky.heat = to(sky.heat, push.heat, 3);
    sky.flash *= Math.exp(-dt * 5);
  }
  const downpour = () => (state.storm > 0.6 ? 0.5 : state.storm > 0.45 ? 0.32 : 0);

  function frame(now: number): void {
    raf = 0;
    if (stopped) return;
    if (!still) schedule();
    if (!still && (isAway() || !onScreen || now - last < FRAME_MS)) return;
    const gap = now - last;
    last = now;
    keepUp(gap);
    const dt = Math.min(0.1, gap / 1000);
    ease(dt);
    if (!still && state.storm > 0.6 && now > nextLightning) {
      sky.fx = 90 + Math.random() * 260;
      sky.fy = 170 + Math.random() * 60;
      sky.flash = 0.75;
      if (Math.random() < 0.4) strike();
      nextLightning = now + 4500 + Math.random() * 6000;
    }
    const t = still ? 12 : (now - started) / 1000 + 9;
    painter?.paint(t, sky);
    drawOverlay(now, t, dt);
  }

  /** Thirty slow frames in a row (under about 18 a second) halve the photo's pixels, a few times at most. */
  function keepUp(gap: number): void {
    slow = gap > 55 && gap < 500 ? slow + 1 : 0;
    if (slow < 30 || quality < 0.6) return;
    slow = 0;
    quality = Math.min(quality, dpr) * 0.7;
    size();
  }

  function drawOverlay(now: number, t: number, dt: number): void {
    if (!g) return;
    const zone = els.zone.getBoundingClientRect();
    const box = els.photos.getBoundingClientRect();
    const ox = box.left - zone.left;
    const oy = box.top - zone.top;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, els.wires.width, els.wires.height);
    g.save();
    g.translate(ox, oy);
    g.scale(k, k);
    g.globalAlpha = Math.min(1, sky.power);
    drawWires(g, t, sky);
    g.globalAlpha = 1;
    for (const s of shown.values()) {
      travel(s, now, dt);
      drawStory(g, s, t);
    }
    bolts = bolts.filter((b) => now - b.at < 420);
    if (!still) for (const b of bolts) drawBolt(g, b.bolt, (1 - (now - b.at) / 420) * (Math.floor(now / 60) % 2 ? 1 : 0.75));
    g.restore();
    if (window.innerWidth > 700) drawLabels(g, zone, ox, oy);
  }

  function travel(s: Shown, now: number, dt: number): void {
    if (!s.trip) {
      const f = still ? 1 : 1 - Math.exp(-dt * 4);
      s.x += (s.toX - s.x) * f;
      s.y += (s.toY - s.y) * f;
      return;
    }
    const f = Math.min(1, Math.max(0, (now - s.trip.at) / TRAVEL_MS));
    const q = f < 0.5 ? 2 * f * f : 1 - (2 - 2 * f) ** 2 / 2;
    s.x = s.trip.x + (s.toX - s.trip.x) * q + Math.sin(q * 9) * 8 * (1 - q);
    s.y = s.trip.y + (s.toY - s.trip.y) * q;
    if (f < 1) return;
    const { change } = s.trip;
    delete s.trip;
    land(change, { x: s.toX, y: s.toY });
  }

  function drawStory(c: CanvasRenderingContext2D, s: Shown, t: number): void {
    const lit = s.key === state.picked || s.key === state.hovered;
    const y = s.y + (still || s.trip ? 0 : Math.sin(t * 1.1 + s.toX) * 1.8);
    if (s.trip) {
      for (let i = 1; i < 14; i++) {
        const f = i / 14;
        ball(c, s.x + (s.trip.x - s.x) * f * 0.35, y + (s.trip.y - y) * f * 0.35, 5 * (1 - f), s.tone, 0.4 * (1 - f));
      }
    } else {
      const base = s.status === 'Done' ? y + 22 : LAYER[s.status].tether;
      stroke(c, [[s.x, y], [s.x, base]], TETHER[s.tone]);
      c.beginPath();
      c.ellipse(s.x, base, 5, 2.2, 0, 0, Math.PI * 2);
      c.stroke();
    }
    ball(c, s.x, y, lit ? s.r + 2.5 : s.r, s.tone);
    if (!lit) return;
    c.strokeStyle = '#fff';
    c.beginPath();
    c.arc(s.x, y, s.r + 6, 0, Math.PI * 2);
    c.stroke();
  }

  /** Brackets from each list to its layer, and a leader from a lit name to its ball. */
  function drawLabels(c: CanvasRenderingContext2D, zone: DOMRect, ox: number, oy: number): void {
    const frameBox = els.labels.getBoundingClientRect();
    const [top, bottom] = [frameBox.top - zone.top, frameBox.bottom - zone.top];
    els.labels.querySelectorAll<HTMLElement>('[data-layer]').forEach((el) => {
      const r = el.getBoundingClientRect();
      const x = r.right - zone.left + 8;
      const y1 = Math.max(top, r.top - zone.top + 4);
      const y2 = Math.min(bottom, r.bottom - zone.top - 2);
      if (y2 <= y1) return; // scrolled out of the list
      const status = el.dataset.layer as Status | 'Unclassified';
      const color = status === 'Unclassified' ? '#b0a8a0' : COLORS[status];
      c.globalAlpha = 0.85;
      if (status === 'Unclassified') c.setLineDash([3, 3]);
      stroke(c, [[x - 4, y1], [x, y1], [x, y2], [x - 4, y2]], color);
      c.setLineDash([]);
      if (status !== 'Unclassified') {
        const m = (y1 + y2) / 2;
        stroke(c, [[x, m], [x + 6, m], [ox - 1, oy + LAYER[status].label * k]], color);
      }
      c.globalAlpha = 1;
    });
    for (const key of new Set([state.hovered, state.picked])) {
      const s = key ? shown.get(key) : undefined;
      const el = key ? els.labels.querySelector(`[data-key="${CSS.escape(key)}"]`) : null;
      if (!s || !el) continue;
      const r = el.getBoundingClientRect();
      const y = r.top - zone.top + r.height / 2;
      if (y < top || y > bottom) continue;
      const line: Pt[] = [[r.right - zone.left + 1, y], [ox + 4, y + (oy + s.y * k - y) * 0.4], [ox + s.x * k - 14 * k, oy + s.y * k]];
      stroke(c, line, '#fff');
    }
  }

  // ---------------------------------------------------------------- life cycle

  function schedule(): void {
    if (!raf && !stopped) raf = requestAnimationFrame(frame);
  }
  const nudge = schedule;

  const onMotion = () => {
    still = prefersStill();
    schedule();
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    painter = null;
    options.onStill?.();
  };
  // Time away doesn't count: a ball halfway to its layer, a bolt and the clouds all carry on from where they were.
  const stopWaiting = onBack((ms) => {
    started += ms;
    nextLightning += ms;
    last += ms;
    for (const s of shown.values()) if (s.trip) s.trip.at += ms;
    for (const b of bolts) b.at += ms;
    schedule();
  });
  const onScroll = () => {
    if (still) nudge();
  };
  const seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => void (onScreen = entries[entries.length - 1]!.isIntersecting)) : null;
  const resized = typeof ResizeObserver === 'function' ? new ResizeObserver(size) : null;
  seen?.observe(els.photos);
  resized?.observe(els.zone);
  window.addEventListener('resize', size);
  motion?.addEventListener?.('change', onMotion);
  els.photos.addEventListener('webglcontextlost', onLost);
  els.labels.addEventListener('scroll', onScroll);

  const names = Object.keys(LAYERS) as LayerName[];
  void Promise.all(names.map((n) => loadImage(LAYERS[n]))).then((found) => {
    if (stopped) return;
    const images = Object.fromEntries(names.map((n, i) => [n, found[i]]));
    painter = found.every(Boolean) ? makePainter(els.photos, images as Record<LayerName, HTMLImageElement>) : null;
    if (!painter) options.onStill?.();
    nudge();
  });
  size();
  schedule();

  return {
    update,
    nudge,
    hit(clientX, clientY) {
      const r = els.photos.getBoundingClientRect();
      const x = ((clientX - r.left) / r.width) * TOWER.w;
      const y = ((clientY - r.top) / r.height) * TOWER.h;
      let best: string | null = null;
      let near = 20;
      for (const s of shown.values()) {
        const d = Math.hypot(s.x - x, s.y - y);
        if (d < near) {
          near = d;
          best = s.key;
        }
      }
      return best;
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      stopWaiting();
      seen?.disconnect();
      resized?.disconnect();
      window.removeEventListener('resize', size);
      motion?.removeEventListener?.('change', onMotion);
      els.photos.removeEventListener('webglcontextlost', onLost);
      els.labels.removeEventListener('scroll', onScroll);
      painter?.dispose();
    },
  };
}
