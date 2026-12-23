import { useState } from 'react';
import type { Dashboard } from '../core/dashboard';
import type { Runtime } from '../app/runtime';
import { repoName } from './format';

const STEPS: [string, number][] = [['+30 min', 30 * 60_000], ['+1 hour', 3_600_000], ['+1 day', 86_400_000]];

/** Fixture mode only. These controls change the made-up GitHub, never a real one. */
export function FixtureDrawer({ rt, dash, onChanged, onReset }: { rt: Runtime; dash: Dashboard; onChanged: () => void; onReset: () => Promise<void> }) {
  const fx = rt.fixture!;
  const [note, setNote] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const say = (text: string) => {
    setNote(text);
    onChanged();
  };
  return (
    <section className="panel fixtures" aria-label="Fixture controls">
      <header className="plate"><h2>Fixture controls</h2><span className="meta">Pretend GitHub. Nothing here touches a real repository.</span></header>
      <div className="panel-body fx">
        <div>
          <p className="fx-h">Simulate GitHub API failure</p>
          <div className="toggles">
            {dash.repos.map((r) => (
              <button key={r.id} type="button" className="toggle" aria-pressed={fx.isFailing(r.fullName)} onClick={() => { fx.failRepo(r.fullName, !fx.isFailing(r.fullName)); say(`Press Refresh to see ${repoName(r.id)} ${fx.isFailing(r.fullName) ? 'fail' : 'recover'}.`); }}>
                {repoName(r.id)}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="fx-h">Network</p>
          <button type="button" className="toggle" aria-pressed={fx.isOffline()} onClick={() => { fx.setOffline(!fx.isOffline()); say(fx.isOffline() ? 'Offline. Press Refresh to see cached data labelled stale.' : 'Back online.'); }}>Go offline</button>
        </div>
        <div>
          <p className="fx-h">Advance the clock</p>
          <div className="toggles">
            {STEPS.map(([label, ms]) => (
              <button key={label} type="button" onClick={() => void fx.advanceClock(ms).then(() => say(`Clock moved ${label}. Data older than three poll intervals now reads stale.`))}>{label}</button>
            ))}
          </div>
        </div>
        <div>
          <p className="fx-h">Change something upstream</p>
          <div className="toggles">
            <button type="button" onClick={() => say(fx.startDemoBuild() ? 'A build branch appeared upstream. Press Refresh and Telemetry export moves to In progress.' : 'That build has already started.')}>Start building Telemetry export</button>
            <button type="button" onClick={() => say(fx.readyDemoPullRequest() ? 'orbit-watch PR #22 is no longer a draft. Press Refresh and its story moves to Review ready.' : 'That pull request is already marked ready.')}>Mark orbit-watch PR #22 ready</button>
            <button type="button" onClick={() => say(fx.mergeDemoPullRequest() ? 'Merged orbit-watch PR #21 upstream. Press Refresh and watch its story move.' : 'That pull request is already merged.')}>Merge orbit-watch PR #21</button>
          </div>
        </div>
        <div>
          <p className="fx-h">Start over</p>
          {confirmReset ? (
            <button type="button" className="danger" onClick={() => void onReset()}>Confirm: delete local data</button>
          ) : (
            <button type="button" onClick={() => setConfirmReset(true)}>Reset fixtures</button>
          )}
        </div>
        {note && <p className="fx-note" role="status">{note}</p>}
      </div>
    </section>
  );
}
