import { STATUSES } from '../core/lifecycle/types';
import type { Dashboard } from '../core/dashboard';
import { Panel } from './Panel';

const W = 560;
const H = 170;
const PAD = { l: 30, r: 24, t: 26, b: 34 };

/** How many stories sit in each lifecycle state, drawn as a line. The numbers are the same ones the Kanban columns show. */
export function SpectrumPanel({ dash, expanded, onToggle }: { dash: Dashboard; expanded: boolean; onToggle: () => void }) {
  const counts = STATUSES.map((s) => dash.statusCounts[s]);
  const max = Math.max(1, ...counts, dash.statusCounts.Unclassified);
  const x = (i: number) => PAD.l + (i * (W - PAD.l - PAD.r - 96)) / (STATUSES.length - 1);
  const y = (n: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - n / max);
  const line = counts.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join(' ');
  const area = `${line} L${x(counts.length - 1).toFixed(1)} ${y(0)} L${x(0).toFixed(1)} ${y(0)} Z`;
  const ux = W - PAD.r - 26;
  const summary = [...STATUSES.map((s, i) => `${s} ${counts[i]}`), `Unclassified ${dash.statusCounts.Unclassified}`].join(', ');
  return (
    <Panel id="spectrum" title="Lifecycle spectrum" className="spectrum" expanded={expanded} onToggle={onToggle} meta="stories per state">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Stories per lifecycle state: ${summary}`} className="spectrum-svg">
        <title>{`Stories per lifecycle state: ${summary}`}</title>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={PAD.l} x2={W - PAD.r} y1={y(max * f)} y2={y(max * f)} className="grid-line" />
        ))}
        <path d={area} className="area" />
        <path d={line} className="halo" />
        <path d={line} className="trace" />
        {counts.map((n, i) => (
          <g key={STATUSES[i]}>
            <circle cx={x(i)} cy={y(n)} r="4.5" className="dot" />
            <text x={x(i)} y={y(n) - 10} className="val" textAnchor="middle">{n}</text>
            <text x={x(i)} y={H - 10} className="lab" textAnchor="middle">{STATUSES[i]}</text>
          </g>
        ))}
        <g>
          <rect x={ux - 4.5} y={y(dash.statusCounts.Unclassified) - 4.5} width="9" height="9" className="sq" />
          <text x={ux} y={y(dash.statusCounts.Unclassified) - 10} className="val amber" textAnchor="middle">{dash.statusCounts.Unclassified}</text>
          <text x={ux} y={H - 10} className="lab" textAnchor="middle">Unclassified</text>
        </g>
      </svg>
    </Panel>
  );
}
