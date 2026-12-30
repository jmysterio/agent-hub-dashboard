import type { RetryTrace } from '../core/ops';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const [LEFT, RIGHT, TOP, ZERO] = [6, 194, 16, 88];
/** The scale never zooms in past this many a day, so a single retry stays a small bump. */
const QUIET = 4;

const RULE = 'A retry is a new push to a feature branch after a red check on the push before it. This counts the runs the app has loaded: the newest 50 of each repository.';

/** What the scope says in words: "4 retries since Dec 11". */
export function retryWords({ total, since }: RetryTrace): string {
  const [, month, day] = since.split('-').map(Number);
  return `${total} ${total === 1 ? 'retry' : 'retries'} since ${MONTHS[month! - 1]} ${day}`;
}

function trace(days: number[]): { d: string; end: string } {
  const top = Math.max(QUIET, ...days);
  const at = (n: number, i: number) => `${(LEFT + ((RIGHT - LEFT) * i) / Math.max(1, days.length - 1)).toFixed(1)} ${(ZERO - ((ZERO - TOP) * n) / top).toFixed(1)}`;
  const points = days.length === 1 ? [days[0]!, days[0]!] : days; // one day is still a line
  return { d: `M${points.map(at).join('L')}`, end: at(points.at(-1)!, points.length - 1) };
}

/** An oscilloscope's screen: a black tube, a faint green grid, and the retries per day as one glowing line. Null is no data, so no line. */
export function Scope({ retries }: { retries: RetryTrace | null }) {
  const line = retries && trace(retries.days);
  return (
    <span className="scope">
      <svg viewBox="0 0 200 100" preserveAspectRatio="none" role="img" aria-label={retries ? `Retries per day, up to ${Math.max(...retries.days)} in one day` : 'Retries per day, no data yet'}>
        <path className="grid" d="M25 0V100M50 0V100M75 0V100M100 0V100M125 0V100M150 0V100M175 0V100M0 16H200M0 34H200M0 52H200M0 70H200M0 88H200" />
        {line && <path className="trace" d={line.d} />}
        {line && <path className="dot" d={`M${line.end}h.01`} />}
      </svg>
      {!retries && <b>No data yet</b>}
    </span>
  );
}

/** The total and the first day, beside the scope. Nothing when there's no data: the screen says so. */
export function ScopeWords({ retries }: { retries: RetryTrace | null }) {
  return retries && <span className="scope-words" title={RULE}>{retryWords(retries)}</span>;
}
