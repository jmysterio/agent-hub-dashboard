import type { Dashboard } from '../core/dashboard';
import type { PullRequest } from '../core/model';
import { ageLabel, repoName } from './format';
import { ExtLink } from './links';
import { Lamp, type LampKind } from './Lamp';
import { Panel } from './Panel';

const CI: Record<PullRequest['ciState'], [LampKind, string]> = {
  passing: ['ok', 'CI passing'],
  failing: ['fail', 'CI failed'],
  pending: ['wait', 'CI running'],
  none: ['unknown', 'No CI result'],
};

export function signals(p: PullRequest): { lamp: LampKind; text: string }[] {
  const out: { lamp: LampKind; text: string }[] = [];
  const [ciLamp, ciText] = CI[p.ciState];
  out.push({ lamp: ciLamp, text: ciText });
  if (p.qaState === 'pass') out.push({ lamp: 'ok', text: 'QA pass' });
  if (p.qaState === 'fail') out.push({ lamp: 'fail', text: 'QA fail' });
  if (p.qaState === 'stale') out.push({ lamp: 'wait', text: 'QA pass is for an older commit' });
  if (p.kind === 'release') out.push({ lamp: 'wait', text: 'Your review' });
  else if (p.labels.includes('needs-approval')) out.push({ lamp: 'wait', text: 'Needs approval' });
  if (p.reviewState === 'changes-requested') out.push({ lamp: 'wait', text: 'Changes requested' });
  if (p.retryCap) out.push({ lamp: 'agent', text: 'Retry cap reached' });
  return out;
}

const KIND: Record<PullRequest['kind'], string> = { build: 'build', story: 'story', release: 'release', 'agent-hub-update': 'Agent Hub update', other: 'other' };

export function PullsPanel({ dash, expanded, onToggle, now }: { dash: Dashboard; expanded: boolean; onToggle: () => void; now: Date }) {
  const open = dash.pulls.filter((p) => p.state === 'open').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <Panel id="prs" title="Pull requests" className="prs" expanded={expanded} onToggle={onToggle} meta={`${open.length} open`}>
      {open.length === 0 ? (
        <p className="empty">No open pull requests in the repositories on screen.</p>
      ) : (
        <ul className="prlist scroll" aria-label="Open pull requests">
          {open.map((p) => (
            <li className="pr" key={`${p.repoId}#${p.number}`}>
              <ExtLink href={p.htmlUrl} className="num">#{p.number}</ExtLink>
              <span className="t" title={p.title}>{p.title}</span>
              <span className="when">{ageLabel(p.updatedAt, now)}</span>
              <div className="b">
                <span className="chip">{repoName(p.repoId)}</span>
                <span>into {p.baseRef}</span>
                {p.draft && <span className="chip">draft</span>}
                <span className="chip">{KIND[p.kind]}</span>
                {signals(p).map((s) => (
                  <span className="sig" key={s.text}>
                    <Lamp kind={s.lamp} label={s.text} />
                    {s.text}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
