import type { Dashboard } from '../core/dashboard';
import type { PipelineState } from '../core/ops';
import { ageLabel, repoName } from './format';
import { ExtLink } from './links';
import { Lamp, type LampKind } from './Lamp';
import { Panel } from './Panel';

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

export function ReleasePanel({ dash, expanded, onToggle }: { dash: Dashboard; expanded: boolean; onToggle: () => void }) {
  const waiting = dash.releases.reduce((n, r) => n + r.openReleasePulls.length, 0);
  return (
    <Panel id="releases" title="Release monitor" className="releases" expanded={expanded} onToggle={onToggle} meta={waiting ? <span className="amber-text">{waiting} open</span> : 'none open'}>
      <ul className="plain scroll" aria-label="Releases by repository">
        {dash.releases.map((r) => (
          <li key={r.repoId} className="stack">
            <div className="row"><span className="strong">{repoName(r.repoId)}</span><span className="muted mono">{r.latestTag ? `latest tag ${r.latestTag}` : 'no tags'}</span></div>
            {r.openReleasePulls.map((p) => (
              <div className="sub" key={p.number}>
                <Lamp kind={p.draft ? 'unknown' : 'wait'} label={p.draft ? 'Draft release pull request' : 'Release pull request waiting for you'} />
                <ExtLink href={p.htmlUrl}>#{p.number}</ExtLink>
                <span>{p.headRef} into {p.baseRef}</span>
                <span>{p.draft ? 'draft' : 'ready to merge'}</span>
                {p.ciState === 'failing' && <span className="amber-text">checks failing</span>}
              </div>
            ))}
            <div className="sub muted">{r.releaseBranches.length ? `Release branches: ${r.releaseBranches.join(', ')}` : 'No release branch open'}</div>
          </li>
        ))}
      </ul>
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
