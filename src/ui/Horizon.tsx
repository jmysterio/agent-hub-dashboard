import type { Dashboard } from '../core/dashboard';
import { horizonCaption, horizonMood } from './horizonMood';
import { Panel } from './Panel';

/** Placeholder until the water scene is ported: a plain dark panel that already follows the mood. */
export function HorizonPanel({ dash, expanded, onToggle }: { dash: Dashboard; expanded: boolean; onToggle: () => void }) {
  const count = dash.attention.length;
  const mood = horizonMood(count);
  return (
    <Panel id="horizon" title="Horizon" className="horizon" expanded={expanded} onToggle={onToggle} meta={<span className={count ? 'amber-text' : 'teal-text'}>{horizonCaption(count)}</span>}>
      <div className="horizon-fallback" data-mood={mood} role="img" aria-label={mood === 'dusk' ? 'Amber dusk over a dark sea: items need you' : 'Calm moonlit sea: all clear'} />
    </Panel>
  );
}
