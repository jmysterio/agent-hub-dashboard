import type { Dashboard } from '../core/dashboard';
import { ageLabel, repoName } from './format';
import { Panel } from './Panel';

export function EventsPanel({ dash, expanded, onToggle, now }: { dash: Dashboard; expanded: boolean; onToggle: () => void; now: Date }) {
  return (
    <Panel id="events" title="Activity" className="events wide" expanded={expanded} onToggle={onToggle} meta={`${dash.events.length} recent changes the app noticed`}>
      {dash.events.length === 0 ? (
        <p className="empty">No changes noticed yet. After the next sync, moved stories, merged pull requests and failed runs show here.</p>
      ) : (
        <ul className="feed scroll">
          {dash.events.map((e, i) => (
            <li key={`${e.occurredAt}-${i}`}>
              <span className="when">{ageLabel(e.occurredAt, now)}</span>
              {e.repoId && <span className="chip">{repoName(e.repoId)}</span>}
              <span>{e.summary}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
