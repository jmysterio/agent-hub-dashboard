export type LampKind = 'ok' | 'wait' | 'fail' | 'agent' | 'unknown';

/** Shape and fill carry the meaning, so it still reads without colour. The label is for screen readers. */
export function Lamp({ kind, label }: { kind: LampKind; label: string }) {
  return <span className={`lamp ${kind}`} role="img" aria-label={label} title={label} />;
}
