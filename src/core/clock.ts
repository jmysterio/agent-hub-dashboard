/** All time comes through a clock, so tests and fixture mode can fix it. */
export interface Clock {
  now(): Date;
}
export const systemClock: Clock = { now: () => new Date() };

export function fixedClock(iso: string): Clock & { advance(ms: number): void; set(iso: string): void } {
  let t = new Date(iso).getTime();
  return {
    now: () => new Date(t),
    advance: (ms) => void (t += ms),
    set: (next) => void (t = new Date(next).getTime()),
  };
}
