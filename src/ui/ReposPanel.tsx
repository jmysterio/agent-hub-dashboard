import { useEffect, useState } from 'react';
import type { Dashboard, Health, RepoCard } from '../core/dashboard';
import { Lamp, type LampKind } from './Lamp';
import { Panel } from './Panel';
import { ageLabel, repoName } from './format';
import { ExtLink } from './links';
import { inOrder, type RepoOrder } from '../core/order';
import { useReorder } from './useReorder';

const HEALTH: Record<Health, [LampKind, string]> = {
  healthy: ['ok', 'Healthy'],
  'needs-you': ['wait', 'Needs you'],
  stale: ['unknown', 'Stale'],
  'sync-failing': ['fail', 'Sync failing'],
  'never-synced': ['unknown', 'Not synced yet'],
};

const ADOPTION: Record<RepoCard['adoptionState'], string> = {
  current: 'adopted, current',
  behind: 'adopted, update waiting',
  'differs-unconfirmed': 'adopted, differs from latest',
  'not-adopted': 'not adopted',
  unknown: 'unknown',
};

function agentHubLine(r: RepoCard): string {
  if (r.agentHubRole === 'hub') return `Agent Hub itself${r.agentHubVersion ? `, latest ${r.agentHubVersion}` : ''}`;
  if (r.adoptionState === 'not-adopted') return 'Agent Hub: not adopted';
  return `Agent Hub version: ${r.agentHubVersion ?? 'Unknown'}${r.adoptionState === 'unknown' ? '' : `, ${ADOPTION[r.adoptionState]}`}`;
}

interface Props {
  dash: Dashboard;
  selected: string[];
  expanded: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
  onClear: () => void;
  onAdd: (input: string) => Promise<string | null>;
  onRemove: (id: string) => Promise<void>;
  discover: () => Promise<string[]>;
  /** Live data: suggestions come from GitHub, not the fixtures. */
  live: boolean;
  now: Date;
  order: RepoOrder;
  onOrder: (ids: string[]) => void;
}

export function ReposPanel({ dash, selected, expanded, onToggle, onSelect, onClear, onAdd, onRemove, discover, live, now, order, onOrder }: Props) {
  const repos = inOrder(dash.repos, order);
  const reorder = useReorder(repos.map((r) => r.id), onOrder);
  const [input, setInput] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [suggest, setSuggest] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  const registered = dash.repos.map((r) => r.id).join(',');
  useEffect(() => {
    let live = true;
    void discover().then((d) => live && setSuggest(d));
    return () => void (live = false);
  }, [discover, registered]);

  const add = async (text: string) => {
    const error = await onAdd(text);
    setProblem(error);
    if (!error) setInput('');
  };

  return (
    <Panel id="repos" title="Repositories" className="repos" expanded={expanded} onToggle={onToggle} meta={`${dash.mode === 'all' ? 'all' : selected.length} of ${dash.repos.length} ${dash.mode === 'all' ? 'shown' : 'selected'}`}>
      {dash.repos.length === 0 && (
        <p className="empty">{live ? 'No repositories yet. Add one below as owner/name and NEON//OPS starts watching it.' : 'No repositories. Add one below.'}</p>
      )}
      <ul className="repolist scroll" aria-label="Repositories" ref={reorder.list}>
        {repos.map((r) => {
          const on = dash.mode === 'all' || selected.includes(r.id);
          const [lamp, word] = HEALTH[r.health];
          const stale = r.staleness.freshness === 'stale' || r.staleness.freshness === 'failing' || r.staleness.freshness === 'never';
          return (
            <li className={`repo ${on ? 'on' : 'off'} ${reorder.row(r.id)}`} key={r.id}>
              {reorder.grip(r.id)}
              <label className="pick">
                <input type="checkbox" checked={selected.includes(r.id)} onChange={() => onSelect(r.id)} aria-label={`Show ${r.fullName}`} />
                <span className="name">{repoName(r.id)}</span>
              </label>
              <Lamp kind={lamp} label={word} />
              <div className="stats">
                {r.lastSuccessAt || r.openPulls || r.activeStories ? (
                  <>
                    {r.openPulls} PRs open, {r.activeStories} stories active, {r.attentionCount} need you
                  </>
                ) : (
                  'Nothing synced yet'
                )}
                <br />
                {agentHubLine(r)}
                {stale && (
                  <>
                    <br />
                    <span className="amber-text">
                      {r.staleness.freshness === 'never' ? 'Not synced yet' : `Stale: last good sync ${ageLabel(r.lastSuccessAt, now)} ago`}
                      {r.sync?.status === 'failed' ? `, sync failed${r.sync.lastError ? ` (${r.sync.lastError})` : ''}` : ''}
                    </span>
                    {r.lastSuccessAt && <> Showing last good data.</>}
                  </>
                )}
              </div>
              {!!r.sync?.warnings.length && (
                <details className="sync-notes">
                  <summary>{r.sync.warnings.length} {r.sync.warnings.length === 1 ? 'note' : 'notes'} from the last sync</summary>
                  <ul>
                    {r.sync.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="rowtools">
                <ExtLink href={r.htmlUrl}>GitHub</ExtLink>
                {confirm === r.id ? (
                  <button type="button" className="danger" onClick={() => void onRemove(r.id).then(() => setConfirm(null))}>Confirm remove</button>
                ) : (
                  <button type="button" onClick={() => setConfirm(r.id)} aria-label={`Remove ${r.fullName} from this app`}>Remove</button>
                )}
              </div>
              {confirm === r.id && <p className="confirm">Removes {r.fullName} and its cached data from this app only. Nothing changes on GitHub. <button type="button" onClick={() => setConfirm(null)}>Keep it</button></p>}
            </li>
          );
        })}
      </ul>
      <div className="addrepo">
        <button type="button" className="clear" onClick={onClear} disabled={selected.length === 0}>Show all repositories</button>
        <form onSubmit={(e) => { e.preventDefault(); void add(input); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Add a repository: owner/name" aria-label="Add a repository by owner/name or GitHub link" />
          <button type="submit" disabled={!input.trim()}>Add</button>
        </form>
        {suggest.length > 0 && (
          <p className="suggest">{live ? 'Your repositories on GitHub' : 'Available in the fixtures'}: {suggest.map((s) => <button type="button" key={s} onClick={() => void add(s)}>{s}</button>)}</p>
        )}
        {problem && <p className="problem" role="alert">{problem}</p>}
      </div>
    </Panel>
  );
}
