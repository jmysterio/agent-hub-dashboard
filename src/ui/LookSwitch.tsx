import { useLayoutEffect, useRef } from 'react';
import type { Look } from '../app/runtime';

const LOOKS: [Look, string][] = [['classic', 'Classic'], ['atmosphere', 'Atmosphere']];

/** Set by a press, so the same button is focused again once the other look has replaced this one.
 * The focus happens while the new look is put on screen (a layout effect), not a moment later, so
 * focus never sits on the page in between and the check in atmosphere.test.tsx can't race it. */
let pressed = false;

/** Swaps the whole dashboard between its two looks. Both show the same data. */
export function LookSwitch({ look, onLook }: { look: Look; onLook: (look: Look) => void }) {
  const current = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (pressed) current.current?.focus();
    pressed = false;
  }, []);
  return (
    <div className="lookswitch" role="group" aria-label="Look">
      {LOOKS.map(([id, name]) => (
        <button key={id} ref={id === look ? current : undefined} type="button" aria-pressed={id === look} onClick={() => { if (id === look) return; pressed = true; onLook(id); }}>
          {name}
        </button>
      ))}
    </div>
  );
}
