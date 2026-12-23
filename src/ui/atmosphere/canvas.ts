/** Small drawing helpers shared by the column and the charts. */

export type Pt = readonly [number, number];
export type Tone = 'hot' | 'norm' | 'done';

/** A steady 0 to 1 number for a piece of text. */
export const hash = (s: string): number => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
};

const spin = (n: number): number => {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
};
/** Smooth 0 to 1 noise along a line. */
export const noise = (x: number): number => {
  const i = Math.floor(x);
  const f = x - i;
  const s = f * f * (3 - 2 * f);
  return spin(i) * (1 - s) + spin(i + 1) * s;
};

const BALL: Record<Tone, [string, string, string]> = {
  hot: ['#fff0c8', '#ff7a1c', '#8c1c04'],
  norm: ['#fffbd6', '#ffc61a', '#8a5200'],
  done: ['#ffffff', '#8fe6ff', '#1c4fa0'],
};

/** A lit ball with a dark rim, so it reads against any photograph. */
export function ball(g: CanvasRenderingContext2D, x: number, y: number, r: number, tone: Tone, alpha = 1): void {
  if (r <= 0) return;
  const c = BALL[tone];
  const f = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  f.addColorStop(0, c[0]);
  f.addColorStop(0.5, c[1]);
  f.addColorStop(1, c[2]);
  const before = g.globalAlpha;
  g.globalAlpha = before * alpha * 0.6;
  g.fillStyle = '#000';
  dot(g, x, y, r + 1.6);
  g.globalAlpha = before * alpha;
  g.fillStyle = f;
  dot(g, x, y, r);
  g.globalAlpha = before;
}

export function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

export function path(g: CanvasRenderingContext2D, pts: readonly Pt[], close = false): void {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (close) g.closePath();
}

export function stroke(g: CanvasRenderingContext2D, pts: readonly Pt[], color: string, width = 1, close = false): void {
  path(g, pts, close);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

export const CANVAS_FONT = '13px "Departure Mono", ui-monospace, monospace';

export const prefersStill = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
