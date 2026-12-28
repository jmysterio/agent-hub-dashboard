import { useSyncExternalStore } from 'react';

/**
 * Whether anyone can see the dashboard. The browser calls a page hidden when its window is minimised, on a tab in the back, or fully
 * covered by another window. A window that shows anywhere, on a second screen for example, still counts as seen.
 * Every animation in the app holds while this is true.
 */
export const isAway = (): boolean => document.hidden;

function subscribe(changed: () => void, first = false): () => void {
  document.addEventListener('visibilitychange', changed, first);
  return () => document.removeEventListener('visibilitychange', changed, first);
}

const subscribeLater = (changed: () => void) => subscribe(changed);
export const useAway = (): boolean => useSyncExternalStore(subscribeLater, isAway);

/** Calls back on each return, with how long the page was away, so an animation's clock can skip that time. Returns a function that stops it. */
export function onBack(back: (awayMs: number) => void): () => void {
  let left = isAway() ? performance.now() : null;
  return subscribe(() => {
    if (isAway()) left ??= performance.now();
    else if (left !== null) {
      const ms = performance.now() - left;
      left = null;
      back(ms);
    }
  }, true); // before React hears of it: clocks are put right first, then anything that was held starts on them
}
