export type HorizonMood = 'calm' | 'dusk';

/**
 * The Horizon is decoration with one job: say at a glance whether anything needs you.
 * Calm moonlit night when nothing does, amber dusk when something does. Nothing else drives it.
 */
export function horizonMood(attentionCount: number): HorizonMood {
  return attentionCount > 0 ? 'dusk' : 'calm';
}

export function horizonCaption(attentionCount: number, watching = true, unsynced = 0): string {
  if (!watching) return 'Nothing watched yet';
  if (attentionCount <= 0 && unsynced > 0) return 'Waiting for the first sync';
  if (attentionCount <= 0) return 'All clear';
  return attentionCount === 1 ? '1 item needs you' : `${attentionCount} items need you`;
}
