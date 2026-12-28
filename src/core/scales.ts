/** The lifecycle spectrum's axis scales, in percent. 100 fits the graph. */
export interface Scales {
  x: number;
  y: number;
}

export const FIT: Scales = { x: 100, y: 100 };
export const SCALE_RANGE = { x: { min: 100, max: 300 }, y: { min: 50, max: 300 } } as const;

/** Saved scales, made safe: anything unreadable is Fit, anything out of range is the nearest end. */
export function cleanScales(saved: unknown): Scales {
  const from = (saved ?? {}) as Partial<Record<keyof Scales, unknown>>;
  const one = (axis: keyof Scales) => {
    const v = from[axis];
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(SCALE_RANGE[axis].max, Math.max(SCALE_RANGE[axis].min, v)) : FIT[axis];
  };
  return { x: one('x'), y: one('y') };
}
