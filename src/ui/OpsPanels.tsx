import type { HubVersionState } from '../core/agenthub/versions';
import type { Dashboard } from '../core/dashboard';
import type { PipelineState } from '../core/ops';
import { ageLabel, repoName } from './format';
import { ExtLink } from './links';
import { Lamp, type LampKind } from './Lamp';
import { Panel } from './Panel';
import { Scope, ScopeWords } from './Scope';

const STATE_LAMP: Record<PipelineState, [LampKind, string]> = {
  failing: ['fail', 'Failed'],
  running: ['wait', 'Running'],
  passing: ['ok', 'Passing'],
  unknown: ['unknown', 'No result'],
};

export function PipelinePanel({ dash, expanded, onToggle, now }: { dash: Dashboard; expanded: boolean; onToggle: () => void; now: Date }) {
  const failing = dash.pipeline.filter((p) => p.state === 'failing').length;
  return (
    <Panel id="pipeline" title="Pipeline health" className="pipeline" expanded={expanded} onToggle={onToggle} meta={failing ? <span className="amber-text">{failing} failing</span> : `${dash.pipeline.length} workflows, none failing`}>
      {dash.pipeline.length === 0 ? (
        <p className="empty">No workflow runs yet in the repositories on screen.</p>
      ) : (
        <ul className="plain scroll" aria-label="Latest run of each workflow">
          {dash.pipeline.map((p) => {
            const [lamp, word] = STATE_LAMP[p.state];
            return (
              <li key={`${p.repoId}|${p.name}|${p.branch}`}>
                <Lamp kind={lamp} label={word} />
                <div className="grow">
                  <ExtLink href={p.htmlUrl} className="strong">{p.name}</ExtLink>
                  <div className="sub"><span className="chip">{repoName(p.repoId)}</span><span>{p.branch ?? 'no branch'}</span><span>{p.detail}</span>{p.onOpenPull && <span title="Also shown on the pull request">on an open PR</span>}</div>
                </div>
                <span className="when">{ageLabel(p.updatedAt, now)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export const VERSION_LAMP: Record<HubVersionState, [LampKind, string]> = {
  behind: ['wait', 'Behind'],
  newest: ['ok', 'On the newest'],
  hub: ['ok', 'Agent Hub itself'],
  unknown: ['unknown', 'Not known'],
  'not-following': ['unknown', 'Not following Agent Hub'],
};

/** One row per repository: which Agent Hub version it names, and whether a newer one is out. */
export function ReleasePanel({ dash, expanded, onToggle }: { dash: Dashboard; expanded: boolean; onToggle: () => void }) {
  const count = (state: HubVersionState) => dash.versions.filter((v) => v.state === state).length;
  const behind = count('behind');
  return (
    <Panel id="releases" title="Release monitor" className="releases" expanded={expanded} onToggle={onToggle} meta={behind ? <span className="amber-text">{behind} behind</span> : count('unknown') ? `${count('unknown')} not known` : count('newest') ? 'all on the newest' : ''}>
      {dash.versions.length === 0 ? (
        <p className="empty">No repositories are being watched yet.</p>
      ) : (
        <ul className="plain scroll" aria-label="Agent Hub version by repository">
          {dash.versions.map((v) => {
            const [lamp, word] = VERSION_LAMP[v.state];
            return (
              <li key={v.repoId}>
                <Lamp kind={lamp} label={word} />
                <div className="grow"><span className="strong">{repoName(v.repoId)}</span><div className={`sub ${v.state === 'behind' ? 'amber-text' : ''}`}>{v.text}</div></div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function AgentsPanel({ dash, expanded, onToggle }: { dash: Dashboard; expanded: boolean; onToggle: () => void }) {
  return (
    <Panel id="agents" title="Agent status" className="agents" expanded={expanded} onToggle={onToggle} meta={`${dash.agents.length} agents`}>
      {dash.agents.length === 0 ? (
        <p className="empty">No Agent Hub repository is registered, so there are no agents to list.</p>
      ) : (
        <>
          <ul className="plain" aria-label="Agents">
            {dash.agents.map((a) => (
              <li key={a.name}>
                <Lamp kind="unknown" label={`${a.name}: status unknown`} />
                <div className="grow">
                  <span className="strong">{a.name}</span> <span className="muted">{a.role}</span>
                  <div className="sub"><span>Status: {a.status}</span>{a.model && <span>model {a.model}</span>}</div>
                  {a.retries !== undefined && <div className="scope-row"><Scope retries={a.retries} /><ScopeWords retries={a.retries} /></div>}
                </div>
              </li>
            ))}
          </ul>
          <p className="note">{dash.agents[0]!.reason} Agent events would change that; the proposed format is in docs/agent-events.md.</p>
        </>
      )}
    </Panel>
  );
}
