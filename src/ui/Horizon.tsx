import { useEffect, useRef, useState } from 'react';
import { unsyncedCount, type Dashboard } from '../core/dashboard';
import { horizonCaption, horizonMood } from './horizonMood';
import { Panel } from './Panel';
import { startWaterScene, type WaterScene } from './waterScene';

/**
 * A moonlit sea that is calm when nothing needs you and amber dusk when something does.
 * It is decoration with one job and it never sits behind data. Without WebGL it is a plain dark panel.
 */
export function HorizonPanel({ dash, expanded, onToggle }: { dash: Dashboard; expanded: boolean; onToggle: () => void }) {
  const count = dash.attention.length;
  const mood = horizonMood(count);
  const unsynced = unsyncedCount(dash);
  const moodValue = mood === 'dusk' ? 1 : 0;
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<WaterScene | null>(null);
  const latest = useRef(moodValue);
  latest.current = moodValue;
  const [unavailable, setUnavailable] = useState<string | null>(null);

  // Run only while the panel is open: a collapsed panel does no work at all.
  useEffect(() => {
    if (!expanded || !canvas.current) return;
    const s = startWaterScene(canvas.current, { mood: latest.current, onUnavailable: (reason) => setUnavailable(reason) });
    scene.current = s;
    return () => {
      s.stop();
      scene.current = null;
    };
  }, [expanded]);

  useEffect(() => {
    scene.current?.setMood(moodValue);
  }, [moodValue]);

  return (
    <Panel id="horizon" title="Horizon" className="horizon" expanded={expanded} onToggle={onToggle} meta={<span className={count ? 'amber-text' : 'teal-text'}>{horizonCaption(count, dash.repos.length > 0, unsynced)}</span>}>
      <div className="horizon-stage" data-mood={mood} data-webgl={unavailable ? 'off' : 'on'} role="img" aria-label={mood === 'dusk' ? 'Amber dusk over a dark sea: items need you' : unsynced > 0 ? 'Calm moonlit sea: waiting for the first sync' : 'Calm moonlit sea: all clear'}>
        <div className="horizon-fallback" data-mood={mood} />
        {!unavailable && <canvas ref={canvas} aria-hidden="true" />}
      </div>
    </Panel>
  );
}
