import { useLayoutEffect, useRef } from 'react';
import { FIT, SCALE_RANGE, type Scales } from '../core/scales';
import { STATUSES } from '../core/lifecycle/types';
import type { Dashboard } from '../core/dashboard';
import { repoName } from './format';
import { Panel } from './Panel';

const W = 960;
const H = 250;
const PAD = { l: 168, r: 24, t: 20, b: 44 };
const ROW_GAP = 30;
const MAX_ROWS = 4;
/** The tallest one story is drawn at Fit. */
const MAX_UNIT = 28;

type Pt = [number, number];

/** Shortens a repository name to fit the gutter beside a ridge (mono text, about 6.9 units a character). */
export function fitName(name: string, room: number): string {
  const chars = Math.max(6, Math.floor(room / 6.9));
  return name.length <= chars ? name : `${name.slice(0, chars - 1)}…`;
}

/** Catmull-Rom through the points, as cubic Beziers: a smooth ridge, not a zigzag. The curve never leaves `top` to `bottom`. */
export function smoothPath(pts: Pt[], top = -Infinity, bottom = Infinity): string {
  const inside = (y: number) => Math.min(bottom, Math.max(top, y));
  if (pts.length < 2) return '';
  let d = `M${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, inside(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, inside(p2[1] - (p3[1] - p1[1]) / 6)];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/**
 * Wireframe terrain made of real counts. One ridge per repository, back to front; height is the number of stories in that
 * lifecycle state. Closer ridges hide the ones behind them. The numbers under the axis are the totals the Kanban columns show.
 */
export function SpectrumPanel({ dash, expanded, onToggle, scales, onScales }: { dash: Dashboard; expanded: boolean; onToggle: () => void; scales: Scales; onScales: (scales: Scales) => void }) {
  const repos = dash.visibleIds.slice(0, MAX_ROWS);
  const rows = repos.map((id) => {
    const mine = dash.stories.filter((s) => s.repoId === id);
    return { id, counts: STATUSES.map((st) => mine.filter((s) => s.status === st).length) };
  });
  const totals = STATUSES.map((s) => dash.statusCounts[s]);
  // Everything drawn at a height: each ridge's tallest point over its own base line, and the Unclassified square over the front one.
  const peaks = [...rows.map((r, i) => ({ n: Math.max(...r.counts), lift: (rows.length - 1 - i) * ROW_GAP })), { n: dash.statusCounts.Unclassified, lift: 0 }];
  // Fit: the tallest of them just reaches the top. Few stories keep a gentle height instead of filling the graph.
  const fit = Math.min(MAX_UNIT, ...peaks.map((p) => (H - PAD.b - PAD.t - p.lift) / Math.max(1, p.n)));
  const unit = (fit * scales.y) / 100;
  // A bigger scale makes a bigger drawing, which scrolls in its box. Nothing is ever cut off.
  const height = Math.ceil(Math.max(H, ...peaks.map((p) => PAD.t + p.n * unit + p.lift + PAD.b)));
  const width = (W * scales.x) / 100;
  const bottom = height - PAD.b;
  const plotW = width - PAD.l - PAD.r - 130;
  const x = (i: number, depth: number) => PAD.l + depth * 7 + (i * plotW) / (STATUSES.length - 1);
  const ux = width - PAD.r - 44;
  const summary = [...STATUSES.map((s, i) => `${s} ${totals[i]}`), `Unclassified ${dash.statusCounts.Unclassified}`].join(', ');
  const perRepo = rows.map((r) => `${repoName(r.id)}: ${r.counts.join(', ')}`).join('; ');

  // The states and their totals sit at the bottom, so that is the part to show when the drawing is taller than its box.
  const view = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (view.current) view.current.scrollTop = view.current.scrollHeight;
  }, [height, expanded]);

  return (
    <Panel id="spectrum" title="Lifecycle spectrum" className="spectrum wide" expanded={expanded} onToggle={onToggle} meta="one ridge per repository">
      <div className="scales">
        {(['x', 'y'] as const).map((axis) => (
          <label key={axis}>
            <span>{axis.toUpperCase()} scale</span>
            <input type="range" aria-label={`${axis.toUpperCase()} scale`} min={SCALE_RANGE[axis].min} max={SCALE_RANGE[axis].max} step={25} value={scales[axis]} aria-valuetext={`${scales[axis]}%`} onChange={(e) => onScales({ ...scales, [axis]: Number(e.target.value) })} />
            <output>{scales[axis]}%</output>
          </label>
        ))}
        <button type="button" onClick={() => onScales(FIT)}>Fit</button>
      </div>
      <div className="spectrum-view" ref={view} tabIndex={0} role="group" aria-label="Lifecycle spectrum graph">
        <svg style={{ width: `${scales.x}%` }} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Stories per lifecycle state: ${summary}. By repository, in column order: ${perRepo}`} className="spectrum-svg">
          <title>{`Stories per lifecycle state: ${summary}`}</title>
          {STATUSES.map((s, i) => (
            <line key={s} x1={x(i, 0)} x2={x(i, rows.length ? rows.length - 1 : 0)} y1={bottom} y2={PAD.t + 4} className="grid-line" />
          ))}
          {rows.map((r, i) => {
            const depth = rows.length - 1 - i; // first repo is furthest back
            const base = bottom - depth * ROW_GAP;
            const pts: Pt[] = r.counts.map((n, k) => [x(k, depth), base - n * unit]);
            const ridge = smoothPath(pts, PAD.t, base);
            const closed = `${ridge} L${x(STATUSES.length - 1, depth).toFixed(1)} ${base} L${x(0, depth).toFixed(1)} ${base} Z`;
            const front = depth === 0;
            return (
              <g key={r.id} className={`ridge ${front ? 'front' : ''}`}>
                <path d={closed} className="fill" />
                <path d={ridge} className="halo" />
                <path d={ridge} className="trace" />
                {pts.map(([px, py], k) => (r.counts[k]! > 0 ? <circle key={k} cx={px} cy={py} r={front ? 3.2 : 2.2} className="dot" /> : null))}
              </g>
            );
          })}
          {rows.map((r, i) => {
            const depth = rows.length - 1 - i;
            const gutter = x(0, depth) - 12;
            return (
              <text key={r.id} x={gutter} y={bottom - depth * ROW_GAP + 3} className="rowname" textAnchor="end">
                <title>{r.id}</title>
                {fitName(repoName(r.id), gutter - 6)}
              </text>
            );
          })}
          {/* Unclassified is not a lifecycle state, so it sits apart as a hollow square at the front. */}
          <rect x={ux - 4.5} y={bottom - dash.statusCounts.Unclassified * unit - 4.5} width="9" height="9" className="sq" />
          {STATUSES.map((s, i) => (
            <g key={s}>
              <text x={x(i, 0)} y={height - 22} className="lab" textAnchor="middle">{s}</text>
              <text x={x(i, 0)} y={height - 6} className="val" textAnchor="middle">{totals[i]}</text>
            </g>
          ))}
          <text x={ux} y={height - 22} className="lab" textAnchor="middle">Unclassified</text>
          <text x={ux} y={height - 6} className="val amber" textAnchor="middle">{dash.statusCounts.Unclassified}</text>
        </svg>
      </div>
    </Panel>
  );
}
