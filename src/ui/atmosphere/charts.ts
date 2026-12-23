import type { ReleaseSummary } from '../../core/ops';
import { STATUSES, type Status } from '../../core/lifecycle/types';
import { ball, dot, hash, noise, path, stroke, type Pt, type Tone } from './canvas';

/** The drawings on the lower half of the Atmosphere look. Each takes a ready canvas and plain data. Every fact in them is also in text beside them. */

type G = CanvasRenderingContext2D;

export const STATUS_COLOR: Record<Status | 'Unclassified', string> = {
  Planning: '#c9bdfb', Backlog: '#a5a6cf', 'Ready to build': '#8fdc6c', 'In progress': '#ff9440', 'Review ready': '#b4dcff', Done: '#6ea6ff', Unclassified: '#b0a8a0',
};

const diamond = (g: G, x: number, y: number, a: number, b: number) => {
  path(g, [[x - a, y], [x, y - b], [x + a, y], [x, y + b]]);
  g.fill();
};

// ------------------------------------------------------------------ pull requests: rods on a plate

export interface Rod {
  number: number;
  hours: number;
  tone: Tone;
}

/** Where each rod stands, front to back. More pull requests than this are in the list only. */
const SPOTS: Pt[] = [[-3, 3], [-1, 3], [1, 3], [3.2, 2.4], [1, -2], [4, -3], [-3, 0.4], [2.6, 0], [-0.6, 0.4], [4.6, 0.6], [-1.4, -2.4], [-4, 1.8]];
export const RODS_SHOWN = SPOTS.length;
const STEMS = ['#ff4b3a', '#4a78ff', '#8f7bff', '#3aa0ff', '#d8e05a', '#4a78ff'];

export function drawRods(g: G, w: number, h: number, rods: Rod[]): void {
  const a = Math.min(34, w / 19);
  const b = a * 0.42;
  const at = (u: number, q: number, z = 0): Pt => [w * 0.5 + (u - q) * a, h - 128 + (u + q) * b - z];
  g.fillStyle = '#f2ef8a';
  for (let u = -4; u <= 5; u++) for (let q = -5; q <= 4; q++) diamond(g, ...at(u, q), 4, 2);
  for (const [u, q, c] of [[-4, 0, '#3a62ff'], [-2, -3, '#a13bd0'], [0, -4, '#3aa0ff'], [5, 0, '#3a62ff'], [3, -5, '#7b5bff'], [-4, 4, '#e23b3b']] as [number, number, string][]) stroke(g, [at(u, q), at(u, q, 250)], `${c}77`);
  rods.slice(0, SPOTS.length).forEach((rod, i) => {
    const [u, q] = SPOTS[i]!;
    // Square root of the age, so an hour and a month both fit. A month tops out the chart.
    const z = 34 + Math.min(h - 190, Math.sqrt(Math.max(0, rod.hours)) * 23);
    const [x, y] = at(u, q);
    stroke(g, [[x, y], at(u, q, z)], STEMS[i % STEMS.length]!, 2);
    g.beginPath();
    g.ellipse(x, y, 8, 4.5, 0, 0, Math.PI * 2);
    g.stroke();
    ball(g, x, y - z, 11, rod.tone);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.fillText(`#${rod.number}`, x, y - z - 17);
  });
}

// ------------------------------------------------------------------ lifecycle terrain

export interface TerrainRow {
  name: string;
  counts: number[];
}

export function drawTerrain(g: G, w: number, h: number, rows: TerrainRow[]): void {
  const NX = 40;
  const NY = 26;
  const sx = Math.min((w - 164) / 61, h * 0.0085);
  const sy = sx * 0.61;
  const ox = 72 + 29.8 * sx - w * 0.05 + Math.max(0, w - 162 - 60.5 * sx) / 2;
  const lift = Math.min(250, h * 0.36);
  const oy = h / 2 - 50 - 13 * sy + lift / 2; // plate to labels, centred
  const gap = 20 / Math.max(1, rows.length - 1);
  // One story is a small hill. The tallest hill always fits under the plate.
  const most = Math.max(1, ...rows.flatMap((r) => r.counts));
  const unit = Math.min(27, 135 / most);
  const height = (i: number, j: number) => {
    let z = 0;
    rows.forEach((r, n) => r.counts.forEach((c, m) => {
      if (!c) return;
      const dx = i - (4 + m * 6.4);
      const dy = j - (3 + n * gap);
      z += c * unit * Math.exp(-(dx * dx) / 3.4 - (dy * dy) / 3);
    }));
    return z + noise(i * 0.5 + j * 9.1) * 3;
  };
  const Z = Array.from({ length: NX + 1 }, (_, i) => Array.from({ length: NY + 1 }, (_, j) => height(i, j)));
  const at = (i: number, j: number, z = 0): Pt => [ox + (i - NX / 2) * sx - (j - NY / 2) * sx * 0.95 + w * 0.05, oy + (i + j - 20) * sy + 50 - z];
  for (let j = 0; j <= NY; j++) stroke(g, Z.map((col, i) => at(i, j, col[j])), '#e8ecef99');
  for (let i = 0; i <= NX; i++) stroke(g, Z[i]!.map((z, j) => at(i, j, z)), '#e8ecef66');
  g.fillStyle = '#f7f7f2';
  for (let i = 0; i <= NX; i++) for (let j = 0; j <= NY; j++) if (Z[i]![j]! < 9) diamond(g, ...at(i, j, lift), 4.4, 1.9);
  g.textAlign = 'right';
  STATUSES.forEach((st, m) => {
    const [x, y] = at(4 + m * 6.4, NY + 1.5);
    g.fillStyle = STATUS_COLOR[st];
    g.fillText(st, x - 4, y + 9);
  });
  g.textAlign = 'left';
  g.fillStyle = '#ff9d5c';
  rows.forEach((r, n) => {
    const [x, y] = at(NX + 1.2, 3 + n * gap);
    const name = r.name.length > 14 ? `${r.name.slice(0, 13)}…` : r.name;
    g.fillText(name, Math.min(x - 2, w - g.measureText(name).width), y + 5);
  });
}

// ------------------------------------------------------------------ releases: blocks at sea

/** held: a release pull request that is a draft or failing. waiting: one ready for the owner. open: a release branch without a pull request. */
export type ReleaseState = 'held' | 'waiting' | 'open' | 'tagged' | 'none';

export function releaseState(r: ReleaseSummary): ReleaseState {
  if (r.openReleasePulls.some((p) => p.draft || p.ciState === 'failing')) return 'held';
  if (r.openReleasePulls.length) return 'waiting';
  if (r.releaseBranches.length) return 'open';
  return r.latestTag ? 'tagged' : 'none';
}
const RELEASE_ORDER: ReleaseState[] = ['held', 'waiting', 'open', 'tagged', 'none'];
/** What needs attention stands nearest. */
export const byNearest = (a: ReleaseSummary, b: ReleaseSummary): number => RELEASE_ORDER.indexOf(releaseState(a)) - RELEASE_ORDER.indexOf(releaseState(b)) || a.repoId.localeCompare(b.repoId);

export interface Block {
  name: string;
  state: ReleaseState;
  /** The repository's monitor picture, shown on top of its block. */
  picture: HTMLImageElement | null;
}

const BLOCK_X = [0.655, 0.37, 0.205, 0.1, 0.04];
const BLOCK_SIZE = [1, 0.58, 0.37, 0.24, 0.16];
const SUN: Record<Exclude<ReleaseState, 'none'>, Tone> = { held: 'hot', waiting: 'norm', open: 'norm', tagged: 'done' };
const HALO: Record<ReleaseState, string> = { held: '#ff7a3caa', waiting: '#ffd040aa', open: '#ffd04066', tagged: '#7fe4ffaa', none: '#8a86b855' };

export function drawBlocks(g: G, w: number, h: number, blocks: Block[], sea: HTMLImageElement | null): void {
  const R = (i: number) => noise(i * 7.13 + 0.5);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(255,255,255,${0.15 + 0.7 * R(i)})`;
    g.fillRect((R(i + 400) * 1.1 - 0.05) * w, R(i + 900) * h * 0.74, 1, 1);
  }
  const face = (img: HTMLImageElement | null, a: Pt, b: Pt, d: Pt, shade: string | null) => {
    g.save();
    g.transform((b[0] - a[0]) / 420, (b[1] - a[1]) / 420, (d[0] - a[0]) / 270, (d[1] - a[1]) / 270, a[0], a[1]);
    if (img) g.drawImage(img, 0, 0, 420, 270);
    else {
      g.fillStyle = '#0a1c4a';
      g.fillRect(0, 0, 420, 270);
    }
    if (shade) {
      g.fillStyle = shade;
      g.fillRect(0, 0, 420, 270);
    }
    g.restore();
  };
  const row = blocks.slice(0, BLOCK_X.length);
  const tags: [string, number, number, number][] = [];
  // Far to near, so near blocks cover far ones.
  for (let i = row.length - 1; i >= 0; i--) {
    const { name, state, picture } = row[i]!;
    const K = BLOCK_SIZE[i]!;
    const k = K * Math.min(1, w / 440);
    const x = w * BLOCK_X[i]!;
    const yc = h * (0.345 - 0.012 * i);
    const yt = h * 0.635 - (1 - K) * 74;
    const [a, b, H] = [88 * k, 27 * k, 78 * k];
    const drop = (1 - k) * 78;
    stroke(g, [[x - a * 0.95, 20 * k + drop], [x - a * 0.3, drop + 2], [x + a * 1.05, 10 * k + drop], [x + a * 0.5, 36 * k + drop]], 'rgba(235,240,255,.75)', 1, true);
    const star: Pt = [x + a * 0.08, 18 * k + drop];
    if (state === 'held' && i === 0) drawEclipse(g, w, h, x, yc, yt, k, star, R);
    else {
      const rad = 36 * k;
      const halo = g.createRadialGradient(x, yc, 2, x, yc, rad * 1.7);
      halo.addColorStop(0, HALO[state]);
      halo.addColorStop(1, '#0000');
      g.fillStyle = halo;
      g.fillRect(x - rad * 2, yc - rad * 2, rad * 4, rad * 4);
      if (state === 'none') {
        g.strokeStyle = '#b9b2e6';
        g.setLineDash([2, 3]);
        g.beginPath();
        g.arc(x, yc, rad * 0.8, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
      } else ball(g, x, yc, rad * 0.86, SUN[state]);
      g.strokeStyle = '#ffffff55';
      g.beginPath();
      g.arc(x, yc, rad, 0, Math.PI * 2);
      g.stroke();
    }
    const glow = g.createRadialGradient(star[0], star[1], 0.5, star[0], star[1], 24 * k);
    glow.addColorStop(0, '#fff');
    glow.addColorStop(0.25, '#bff4ffcc');
    glow.addColorStop(1, '#0000');
    g.fillStyle = glow;
    g.save();
    g.translate(star[0], star[1]);
    g.scale(1, 0.55);
    g.translate(-star[0], -star[1]);
    dot(g, star[0], star[1], 24 * k);
    g.restore();
    const L: Pt = [x - a, yt];
    const T: Pt = [x + a * 0.16, yt - b];
    const E: Pt = [x + a, yt + b * 0.1];
    const F: Pt = [x - a * 0.16, yt + b * 1.1];
    const down = (p: Pt): Pt => [p[0], p[1] + H];
    face(sea, L, F, down(L), 'rgba(0,10,60,.45)');
    face(sea, F, E, down(F), 'rgba(0,40,140,.12)');
    face(picture, L, F, T, null);
    stroke(g, [L, F, E, T], '#d9f3ff', 1, true);
    stroke(g, [L, F, down(F), down(L)], '#9fd8ff88', 1, true);
    stroke(g, [F, E, down(E), down(F)], '#9fd8ff88', 1, true);
    if (i < 3) tags.push([name, i ? x + 12 : x + 44, yt + H + b * 1.1 + (i ? 10 : 16), i]);
  }
  g.textAlign = 'right';
  for (const [name, x, y, i] of tags) {
    g.fillStyle = i ? '#c9bdfb' : '#fff';
    g.fillText(name, Math.max(x, g.measureText(name).width + 2), y);
  }
}

/** The nearest release cannot ship: a black sun, and its light split across the sky. */
function drawEclipse(g: G, w: number, h: number, x: number, yc: number, yt: number, k: number, star: Pt, R: (i: number) => number): void {
  g.globalCompositeOperation = 'lighter';
  for (let n = 0; n < 60; n++) {
    const f = n / 59 - 0.5;
    const q = R(n + 50);
    stroke(g, [star, [x + f * 92, yc], [x + f * 120, yt + (R(n) - 0.5) * 30]], `rgba(${q > 0.75 ? '120,150,255' : '255,70,40'},${0.16 + q * 0.3})`, 0.8);
  }
  const BANDS: [number, string][] = [[0.22, '255,52,28'], [0.3, '255,170,50'], [0.44, '60,220,90'], [0.5, '240,245,255'], [0.7, '60,140,255'], [0.78, '190,90,255'], [1.01, '255,52,28']];
  for (let n = 0; n < 230; n++) {
    const f = n / 229;
    const q = R(n + 220);
    const color = BANDS.find(([to]) => f < to)![1];
    const an = (f - 0.5) * 2.5;
    stroke(g, [[x + Math.cos(an) * 46 * k * (0.86 + R(n + 31) * 0.16), yc + Math.sin(an) * 46 * k], [w, yc + (f - 0.5) * h * 0.72 + (q - 0.5) * 7]], `rgba(${color},${0.2 + q * 0.55})`, 0.7 + q * 0.7);
  }
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#000';
  dot(g, x, yc, 42 * k);
  for (let n = 0; n < 22; n++) {
    g.strokeStyle = `hsla(${[12, 28, 140, 205][n % 4]},95%,68%,.6)`;
    g.lineWidth = 0.8;
    g.beginPath();
    g.arc(x + (R(n) - 0.5) * 5, yc + (R(n + 9) - 0.5) * 5, (43 + R(n + 3) * 7) * k, 0, Math.PI * 2);
    g.stroke();
  }
  stroke(g, [[x - 60 * k, yc], [w, yc]], '#ddffff');
  ball(g, x + 24 * k, yc, 3.4, 'done');
}

// ------------------------------------------------------------------ pipeline: a mountain range of runs

export interface Peak {
  minutes: number | null;
  state: 'failing' | 'running' | 'passing' | 'unknown';
}

/** A round number of minutes at or above the longest run, that splits into three lines. */
export const axisTop = (minutes: number): number => [3, 6, 9, 15, 30, 60, 90, 180, 360].find((n) => n >= minutes) ?? Math.ceil(minutes / 360) * 360;

/** Oldest on the left, newest on the right. */
export function drawPeaks(g: G, w: number, h: number, peaks: Peak[]): void {
  const base = h - 24;
  const left = 34;
  const top = axisTop(Math.max(0, ...peaks.map((p) => p.minutes ?? 0)));
  const scale = Math.min(168, base - 24) / top;
  for (let i = 0; i <= 3; i++) {
    const m = (top / 3) * i;
    const y = base - m * scale;
    stroke(g, [[left, y], [w, y]], '#2b50b8');
    g.fillStyle = '#7fa0ff';
    g.fillText(String(m), 4, y + 4);
  }
  if (!peaks.length) return;
  const step = (w - left) / peaks.length;
  const center = (i: number) => left + (i + 0.55) * step;
  const slim = Math.min(13, step / 3.4);
  const f = (x: number) => peaks.reduce((m, p, i) => Math.max(m, ((p.minutes ?? 0) * scale) / (1 + ((x - center(i)) / slim) ** 2)), 0) + 4;
  const ridge: Pt[] = [];
  for (let x = left; x <= w; x += 2) ridge.push([x, base - f(x)]);
  const fill = g.createLinearGradient(0, 40, 0, base);
  fill.addColorStop(0, '#f08a2acc');
  fill.addColorStop(1, '#5a1c06');
  path(g, [[left, base], ...ridge, [w, base]]);
  g.fillStyle = fill;
  g.fill();
  for (let x = left; x < w; x += 7) stroke(g, [[x, base], [x, base - f(x)]], '#ffb04055');
  stroke(g, ridge, '#ffd75a', 2);
  peaks.forEach((p, i) => {
    if (p.state === 'failing') ball(g, center(i), base - (p.minutes ?? 0) * scale - 4, 7, 'hot');
    if (p.state === 'running') ball(g, center(i), base - 8, 6, 'done');
  });
  g.fillStyle = '#ff8a4a';
  g.fillText('oldest', left, h - 5);
  g.textAlign = 'right';
  g.fillText('newest', w, h - 5);
  g.textAlign = 'left';
}

// ------------------------------------------------------------------ connection

export function drawOrbit(g: G, w: number, h: number, repos: { name: string; ok: boolean }[], planet: HTMLImageElement | null): void {
  const x = w * 0.5;
  const y = h * 0.5;
  const r = Math.min(92, h * 0.44);
  const blue = '#5f86ff';
  g.strokeStyle = blue;
  g.beginPath();
  g.moveTo(x - r, y - r);
  g.lineTo(x + r, y - r);
  g.bezierCurveTo(x + r * 1.75, y - r * 0.5, x + r * 1.75, y + r * 0.5, x + r, y + r);
  g.lineTo(x - r, y + r);
  g.bezierCurveTo(x - r * 1.75, y + r * 0.5, x - r * 1.75, y - r * 0.5, x - r, y - r);
  g.stroke();
  for (const d of [-0.62, 0.62]) stroke(g, [[x + d * r, y - r], [x + d * r, y + r]], '#a03b62');
  g.save();
  g.beginPath();
  g.arc(x, y, r * 0.8, 0, Math.PI * 2);
  g.clip();
  g.globalAlpha = 0.75;
  if (planet) g.drawImage(planet, x - r * 1.2, y - r * 0.8, r * 2.4, r * 1.6);
  g.fillStyle = '#00103a66';
  g.fillRect(0, 0, w, h);
  g.restore();
  g.strokeStyle = '#8fb4ff';
  g.beginPath();
  g.arc(x, y, r * 0.8, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = blue;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as Pt[]) g.fillRect(x + a * r - 4, y + b * r - 3, 8, 6);
  stroke(g, [[10, y], [w - 10, y]], '#ff8a4a', 1.5);
  ball(g, 14, y, 6, 'done');
  // One moon per repository. A red one did not answer.
  repos.slice(0, 24).forEach((repo, i) => {
    const an = hash(repo.name) * 0.9 + (i / Math.min(24, repos.length)) * Math.PI * 2;
    const d = r * (i % 2 ? 0.45 : 0.98);
    ball(g, x + Math.cos(an) * d, y + Math.sin(an) * d * 0.86, 4.5, repo.ok ? 'done' : 'hot');
  });
  g.fillStyle = '#dfe8ff';
  g.fillText('GitHub', 6, y - 14);
  g.textAlign = 'right';
  g.fillText('You', w - 10, y - 14);
  g.textAlign = 'left';
}
