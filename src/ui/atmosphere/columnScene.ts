import type { Status } from '../../core/lifecycle/types';
import type { LayerName } from './art';
import { hash, noise, stroke, type Pt } from './canvas';
import { COLUMN_FRAGMENT_SHADER, COLUMN_VERTEX_SHADER } from './columnShader';

/** The column in "tower units", y down. The shader uses the same numbers. */
export const TOWER = { w: 440, h: 848 } as const;
const CX = 220;
const TOP = 78;
const DEPTH = 70;
const FLOOR = 770;
const SEA = 602;
const SEA_DEPTH = 60;

/** Everything that can change between two frames. Weather eases, events decay. */
export interface Sky {
  storm: number;
  rain: number;
  fog: number;
  swell: number;
  glow: number;
  flash: number;
  bloom: number;
  heat: number;
  power: number;
  /** Where lightning lights the cloud. */
  fx: number;
  fy: number;
}

const UNIFORMS = ['storm', 'rain', 'fog', 'swell', 'glow', 'flash', 'bloom', 'power'] as const;
const LAYER_ORDER: LayerName[] = ['cloud', 'deck', 'garden', 'sea', 'bed'];

export interface Painter {
  paint(t: number, s: Sky): void;
  dispose(): void;
}

/** The photo layers. Returns null when WebGL 2 is missing or the shader will not compile, so the caller can show the still picture. */
export function makePainter(canvas: HTMLCanvasElement, images: Record<LayerName, HTMLImageElement>): Painter | null {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const ctx = gl;
  const compile = (type: number, source: string): WebGLShader | null => {
    const s = ctx.createShader(type);
    if (!s) return null;
    ctx.shaderSource(s, source);
    ctx.compileShader(s);
    return ctx.getShaderParameter(s, ctx.COMPILE_STATUS) ? s : null;
  };
  const vs = compile(ctx.VERTEX_SHADER, COLUMN_VERTEX_SHADER);
  const fs = compile(ctx.FRAGMENT_SHADER, COLUMN_FRAGMENT_SHADER);
  const program = ctx.createProgram();
  if (!vs || !fs || !program) return null;
  ctx.attachShader(program, vs);
  ctx.attachShader(program, fs);
  ctx.linkProgram(program);
  if (!ctx.getProgramParameter(program, ctx.LINK_STATUS)) return null;
  ctx.useProgram(program);

  const buffer = ctx.createBuffer();
  ctx.bindBuffer(ctx.ARRAY_BUFFER, buffer);
  ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
  const at = ctx.getAttribLocation(program, 'a');
  ctx.enableVertexAttribArray(at);
  ctx.vertexAttribPointer(at, 2, ctx.FLOAT, false, 0, 0);

  const textures = LAYER_ORDER.map((name, i) => {
    const tex = ctx.createTexture();
    ctx.activeTexture(ctx.TEXTURE0 + i);
    ctx.bindTexture(ctx.TEXTURE_2D, tex);
    ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.RGBA, ctx.RGBA, ctx.UNSIGNED_BYTE, images[name]);
    ctx.generateMipmap(ctx.TEXTURE_2D);
    ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR_MIPMAP_LINEAR);
    for (const wrap of [ctx.TEXTURE_WRAP_S, ctx.TEXTURE_WRAP_T]) ctx.texParameteri(ctx.TEXTURE_2D, wrap, ctx.MIRRORED_REPEAT);
    ctx.uniform1i(ctx.getUniformLocation(program, name), i);
    return tex;
  });
  const loc = new Map(['R', 't', 'fp', ...UNIFORMS].map((n) => [n, ctx.getUniformLocation(program, n)] as const));

  return {
    paint(t, s) {
      ctx.viewport(0, 0, canvas.width, canvas.height);
      ctx.uniform2f(loc.get('R')!, canvas.width, canvas.height);
      ctx.uniform1f(loc.get('t')!, t);
      for (const n of UNIFORMS) ctx.uniform1f(loc.get(n)!, s[n]);
      ctx.uniform2f(loc.get('fp')!, s.fx, s.fy);
      ctx.drawArrays(ctx.TRIANGLES, 0, 3);
    },
    dispose() {
      textures.forEach((x) => ctx.deleteTexture(x));
      ctx.deleteBuffer(buffer);
      ctx.deleteProgram(program);
      ctx.deleteShader(vs);
      ctx.deleteShader(fs);
      // Browsers allow only a few WebGL contexts. Give this one back once the canvas is really gone: in development React may hand the same canvas to a new scene.
      setTimeout(() => void (canvas.isConnected || ctx.getExtension('WEBGL_lose_context')?.loseContext()), 0);
    },
  };
}

// ------------------------------------------------------------------ where a story floats

/** One band of the column per lifecycle state: top and bottom of the band, where its tether ends, and where the label line points. */
export const LAYER: Record<Status, { top: number; bottom: number; tether: number; label: number }> = {
  Planning: { top: 132, bottom: 226, tether: 300, label: 190 },
  Backlog: { top: 296, bottom: 304, tether: 372, label: 330 },
  'Ready to build': { top: 340, bottom: 398, tether: 470, label: 430 },
  'In progress': { top: 512, bottom: 540, tether: 566, label: 528 },
  'Review ready': { top: 590, bottom: 614, tether: 628, label: 602 },
  Done: { top: 726, bottom: 786, tether: 0, label: 758 }, // Done stories rest on the sea floor: the tether is measured from the ball
};

/** A steady spot for story `i` of `n` in its layer. */
export function berth(status: Status, i: number, n: number, key: string): { x: number; y: number } {
  const { top, bottom } = LAYER[status];
  const x = TOWER.w * (0.17 + 0.66 * ((i + 0.5) / n)) + (hash(key) - 0.5) * 26;
  const edge = 1 - Math.abs(x - CX) / CX;
  return { x, y: top + (bottom - top) * (0.25 + 0.5 * hash(`${key}y`)) + (status === 'Done' ? edge * 14 : 0) };
}

/** Balls shrink as a layer fills up, so two hundred finished stories still fit on the sea floor. */
export const ballSize = (n: number): number => Math.max(3, Math.min(8, 8 * Math.sqrt(14 / Math.max(1, n))));

// ------------------------------------------------------------------ the wireframe

const HEAT = [[186, 232, 176], [96, 186, 92], [150, 190, 60], [240, 196, 52], [244, 132, 34], [232, 84, 26], [196, 46, 28], [190, 150, 170], [200, 230, 236]] as const;
function heat(f: number): number[] {
  const x = Math.min(0.999, Math.max(0, f)) * (HEAT.length - 1);
  const i = Math.floor(x);
  return HEAT[i]!.map((v, j) => Math.round(v + (HEAT[i + 1]![j]! - v) * (x - i)));
}

export function drawWires(g: CanvasRenderingContext2D, t: number, s: Sky): void {
  const wire = (pts: Pt[], a: number, w = 1) => stroke(g, pts, `rgba(172,232,238,${a})`, w);
  const ring = (y: number, a: number, d = DEPTH) => wire([[0, y], [CX, y - d], [TOWER.w, y], [CX, y + d], [0, y]], a);

  // Rock strata: contour lines that carry the "In progress" heat.
  for (let k = 0; k < 27; k++) {
    const f = k / 26;
    const pts: Pt[] = [];
    for (let x = 0; x <= TOWER.w; x += 11) {
      const e = 1 - Math.abs(x - CX) / CX;
      const ridge = (noise(x * 0.019 + k * 0.05) * 20 + noise(x * 0.06 + 40 + k * 0.1) * 6) * (1 - f * 0.75);
      const shake = s.heat * Math.sin(x * 0.07 - t * 6 + k * 0.55) * 4.5 + Math.sin(x * 0.03 + t * 0.8 + k * 0.3) * 0.8;
      pts.push([x, 474 + k * 4.5 - 26 * e * (1 - f * 0.3) - ridge + shake]);
    }
    const hot = s.heat * (0.5 + 0.5 * Math.sin(t * 9 - k * 0.7));
    const lift = [90, 60, 20];
    stroke(g, pts, `rgba(${heat(f).map((v, j) => Math.min(255, v + hot * lift[j]!)).join()},${0.86 + 0.14 * hot})`, 1.5 + hot * 0.7);
  }

  // The cage: a scaffold with overshooting beams and a roof truss.
  for (const [x, y] of [[0.5, TOP], [CX, TOP + DEPTH], [TOWER.w - 0.5, TOP], [CX, TOP - DEPTH]] as Pt[]) {
    wire([[x, y - 5], [x, x === CX && y < TOP ? 500 : FLOOR + (x === CX ? DEPTH : 0)]], x === CX && y > TOP ? 0.9 : 0.72, 1.5);
  }
  for (const f of [0.33, 0.66]) {
    for (const x of [CX * f, TOWER.w - CX * f]) {
      wire([[x, TOP + DEPTH * f], [x, 452 + DEPTH * f * 0.6]], 0.55, 1.2);
      wire([[x, TOP - DEPTH * f], [x, 300]], 0.26);
    }
  }
  const o = 13;
  const m = (DEPTH / CX) * o;
  wire([[-o, TOP + m], [CX + o, TOP - DEPTH - m]], 0.95, 1.6);
  wire([[CX - o, TOP - DEPTH - m], [TOWER.w + o, TOP + m]], 0.95, 1.6);
  wire([[-o, TOP - m], [CX + o, TOP + DEPTH + m]], 0.95, 1.6);
  wire([[CX - o, TOP + DEPTH + m], [TOWER.w + o, TOP - m]], 0.95, 1.6);
  ring(TOP + 22, 0.55);
  ring(262, 0.5);
  ring(452, 0.9, DEPTH * 0.62);
  ring(318, 0.24);
  for (let i = 1; i < 12; i++) {
    const f = i / 12;
    wire([[CX * f, TOP + 22 - DEPTH * f], [CX + CX * f, TOP + 22 + DEPTH - DEPTH * f]], 0.5, 1.1);
    if (i % 2) wire([[CX * f, TOP + 22 - DEPTH * f], [CX * f, TOP - DEPTH * f]], 0.5);
  }
  for (let i = 1; i < 6; i++) {
    const f = i / 6;
    wire([[CX * f, TOP + 22 + DEPTH * f], [CX + CX * f, TOP + 22 - DEPTH + DEPTH * f]], 0.32);
  }

  // The sea grid rides the swell. Same wave as the shader's.
  const wave = (u: number, v: number) => (Math.sin(u * 9 + t * 1.5) + 0.6 * Math.sin(v * 13 - t * 1.9) + 0.4 * Math.sin((u + v) * 21 + t * 2.7)) * (1.4 + s.swell * 9 + s.storm * 2.6) * 0.5;
  const sea = (u: number, v: number): Pt => [CX + (u - v) * 214, SEA + (u + v - 1) * SEA_DEPTH - wave(u, v)];
  for (let i = 0; i <= 9; i++) {
    const a: Pt[] = [];
    const b: Pt[] = [];
    for (let j = 0; j <= 14; j++) {
      a.push(sea(i / 9, j / 14));
      b.push(sea(j / 14, i / 9));
    }
    stroke(g, a, 'rgba(240,248,255,.62)', 1.1);
    stroke(g, b, 'rgba(240,248,255,.36)');
  }
  stroke(g, [[0.5, FLOOR], [CX, FLOOR + DEPTH], [TOWER.w - 0.5, FLOOR]], 'rgba(255,190,190,.5)');
}

// ------------------------------------------------------------------ lightning

export interface Bolt {
  lines: Pt[][];
}

export function makeBolt(x0: number, y0: number, x1: number, y1: number): Bolt {
  const n = 15;
  const main: Pt[] = [[x0, y0]];
  for (let i = 1; i < n; i++) {
    const f = i / n;
    main.push([x0 + (x1 - x0) * f + (Math.random() - 0.5) * 34 * (1 - f * 0.4), y0 + (y1 - y0) * f + (Math.random() - 0.5) * 8]);
  }
  main.push([x1, y1]);
  const forks = [4, 7, 10].map((k) => {
    const [a, b] = main[k]!;
    const d = Math.random() < 0.5 ? -1 : 1;
    const out: Pt[] = [[a, b]];
    for (let i = 1; i < 6; i++) out.push([a + d * i * (7 + Math.random() * 9), b + i * (6 + Math.random() * 9)]);
    return out;
  });
  return { lines: [main, ...forks] };
}

export function drawBolt(g: CanvasRenderingContext2D, b: Bolt, a: number): void {
  g.save();
  g.lineJoin = 'round';
  g.globalCompositeOperation = 'lighter';
  for (const [w, c] of [[9, `rgba(110,120,255,${0.16 * a})`], [4, `rgba(180,190,255,${0.35 * a})`], [1.5, `rgba(255,255,255,${a})`]] as [number, string][]) {
    b.lines.forEach((p, i) => stroke(g, p, c, i ? w * 0.45 : w));
  }
  g.restore();
}
