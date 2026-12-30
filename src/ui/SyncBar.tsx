import type { Dashboard } from '../core/dashboard';
import type { SyncProgress } from '../core/sync/service';
import { ageLabel, clockTime } from './format';
import { Lamp, type LampKind } from './Lamp';
import { LookSwitch } from './LookSwitch';
import type { Look } from '../app/runtime';
import { Wordmark } from './Wordmark';

/** `detail` is the changing part (a request count). It is shown but kept out of the announced text, so a long sync does not read out every request. */
export function syncSummary(dash: Dashboard, syncing: boolean, now: Date, progress: SyncProgress | null = null): { lamp: LampKind; text: string; detail?: string } {
  if (syncing && progress) return { lamp: 'wait', text: `Syncing ${progress.repo}…`, detail: `${progress.requests.toLocaleString('en-US')} ${progress.requests === 1 ? 'request' : 'requests'}` };
  if (syncing) return { lamp: 'wait', text: 'Syncing…' };
  const failing = dash.repos.filter((r) => dash.visibleIds.includes(r.id) && r.staleness.freshness === 'failing').length;
  const since = dash.oldestSuccessAt ? ageLabel(dash.oldestSuccessAt, now) : null;
  if (failing) return { lamp: 'fail', text: `Sync failed for ${failing} ${failing === 1 ? 'repository' : 'repositories'}. Showing last good data${since ? `, ${since} old` : ''}` };
  if (!dash.oldestSuccessAt) return { lamp: 'unknown', text: 'Not synced yet' };
  if (dash.anyStale) return { lamp: 'unknown', text: `Stale: last sync ${since} ago` };
  return { lamp: 'ok', text: since === 'now' ? 'Synced just now' : `Synced ${since} ago` };
}

export function rateLimitText(rate: Dashboard['rateLimit']): string | null {
  if (!rate || rate.remaining === null) return null;
  if (rate.remaining < 5) return `API limit reached, syncing resumes ${clockTime(rate.resetAt)}`;
  return `API ${rate.remaining.toLocaleString('en-US')} left`;
}

interface Props {
  dash: Dashboard;
  syncing: boolean;
  now: Date;
  fixtureMode: boolean;
  /** Live syncs only: how far the running sync has got. */
  progress: SyncProgress | null;
  onConnection: () => void;
  fixturesOpen: boolean;
  onFixtures: () => void;
  onRefresh: () => void;
  onAll: () => void;
  onLook: (look: Look) => void;
}

export function SyncBar({ dash, syncing, now, fixtureMode, progress, onConnection, fixturesOpen, onFixtures, onRefresh, onAll, onLook }: Props) {
  const sum = syncSummary(dash, syncing, now, fixtureMode ? null : progress);
  const rate = rateLimitText(dash.rateLimit);
  return (
    <header className="top">
      <Wordmark />
      <nav className="mode" aria-label="Dashboard mode">
        <button type="button" className={dash.mode === 'all' ? 'on' : ''} aria-pressed={dash.mode === 'all'} onClick={onAll}>All repositories</button>
        <span className={dash.mode === 'two' ? 'on' : ''} aria-current={dash.mode === 'two' ? 'true' : undefined}>2 selected</span>
        <span className={dash.mode === 'one' ? 'on' : ''} aria-current={dash.mode === 'one' ? 'true' : undefined}>1 repository</span>
      </nav>
      <LookSwitch look="classic" onLook={onLook} />
      <div className="sync" role="status" aria-live="polite">
        <button type="button" className={`chip ${fixtureMode ? 'violet' : 'teal'}`} onClick={onConnection} aria-label={fixtureMode ? 'Fixture mode. Open connection settings' : 'Live data. Open connection settings'}>
          {fixtureMode ? 'Fixture mode' : 'Live'}
        </button>
        <time className="clock" dateTime={dash.generatedAt} title={fixtureMode ? 'Fixture clock. It starts on the demo date and runs in real time.' : 'Time now'}>{clockTime(dash.generatedAt)}</time>
        <Lamp kind={sum.lamp} label={sum.text} />
        <span className="sync-text">{sum.text}</span>
        {sum.detail && <span className="sync-detail" aria-hidden="true">{sum.detail}</span>}
        {rate && <span className="rate">{rate}</span>}
        {fixtureMode && (
          <button type="button" className="ghost" aria-expanded={fixturesOpen} onClick={onFixtures}>Fixtures</button>
        )}
        <button type="button" className="primary" onClick={onRefresh} disabled={syncing}>{syncing ? 'Syncing' : 'Refresh'}</button>
      </div>
    </header>
  );
}
