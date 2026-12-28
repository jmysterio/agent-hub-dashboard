import type { AttentionItem, AttentionKind } from '../core/attention';
import { unsyncedCount, type Dashboard } from '../core/dashboard';
import { ageFraction, ageLabel, pad2, repoName } from './format';
import { ExtLink } from './links';
import { Lamp, type LampKind } from './Lamp';
import { Panel } from './Panel';

const LAMP: Record<AttentionKind, LampKind> = {
  'release-approval': 'wait',
  approval: 'wait',
  decision: 'wait',
  'retry-cap': 'agent',
  'qa-failed': 'fail',
  'ci-failed': 'fail',
  'unclear-story': 'unknown',
};

const LABEL_CHIP: Partial<Record<AttentionKind, string>> = { approval: 'needs-approval', decision: 'needs-decision' };

const LAMP_WORD: Record<LampKind, string> = { ok: 'Passing', wait: 'Waiting on you', fail: 'Failed', agent: 'Agent stopped', unknown: 'No evidence' };

export function AttentionPanel({ dash, expanded, onToggle, now }: { dash: Dashboard; expanded: boolean; onToggle: () => void; now: Date }) {
  const items = dash.attention;
  const unsynced = unsyncedCount(dash);
  const oldest = items.map((i) => i.lastActivity).filter((x): x is string => !!x).sort()[0];
  return (
    <Panel
      id="attention"
      title="Attention required"
      className="attn"
      expanded={expanded}
      onToggle={onToggle}
      count={<span className={`count ${items.length ? 'amber' : ''}`} aria-label={`${items.length} items need you`}>{pad2(items.length)}</span>}
      meta={oldest ? `Oldest ${ageLabel(oldest, now)}` : undefined}
    >
      {items.length === 0 ? (
        <p className="empty">
          {dash.repos.length === 0 ? 'No repositories are being watched yet. Add one under Repositories, and anything that needs you will land here.' : unsynced > 0 ? `Nothing is known yet: ${unsynced} ${unsynced === 1 ? 'repository has' : 'repositories have'} not finished a first sync. What needs you will land here once it has.` : 'Nothing needs you right now. When a pull request, issue or run needs a human, it lands here.'}
        </p>
      ) : (
        <ol className="items scroll" aria-label="Items that need you">
          {items.map((item) => (
            <AttentionRow key={item.id} item={item} now={now} />
          ))}
        </ol>
      )}
    </Panel>
  );
}

/** Names the page the link opens. An unclear story links to its file even when it has a pull request. */
function linkName(item: AttentionItem): string {
  if (item.kind === 'unclear-story') return 'Story file';
  return item.prNumber ? `PR #${item.prNumber}` : item.issueNumber ? `Issue #${item.issueNumber}` : 'Workflow run';
}

function AttentionRow({ item, now }: { item: AttentionItem; now: Date }) {
  const lamp = LAMP[item.kind];
  const chip = LABEL_CHIP[item.kind];
  const related = item.prNumber ? `PR #${item.prNumber}` : item.issueNumber ? `Issue #${item.issueNumber}` : null;
  return (
    <li className={`item kind-${item.kind}`}>
      <Lamp kind={lamp} label={LAMP_WORD[lamp]} />
      <div className="what">
        <span className="t">{item.title}</span>
        {item.urgent && <span className="chip amber">urgent</span>}
      </div>
      <div className="age" title="Time since the last activity on GitHub">
        <div className="bar" role="img" aria-label={`Last activity ${ageLabel(item.lastActivity, now)} ago, on a seven day ruler`}>
          <i style={{ width: `${Math.max(2, ageFraction(item.lastActivity, now) * 100)}%` }} />
        </div>
        <span>{ageLabel(item.lastActivity, now)}</span>
        {item.htmlUrl ? <ExtLink href={item.htmlUrl}>{linkName(item)}</ExtLink> : <span className="muted">Not on GitHub</span>}
      </div>
      <div className="why">
        <span className="chip">{repoName(item.repoId)}</span>
        {chip && <span className="chip amber">{chip}</span>}
        <span>{item.reason}</span>
        <span className="muted state">{[related, item.storyId ? `story ${item.storyId}` : null, item.state].filter(Boolean).join(' · ')}</span>
      </div>
    </li>
  );
}
