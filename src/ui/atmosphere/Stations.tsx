import { useEffect, useState } from 'react';
import type { Monitor } from '../../app/runtime';
import type { AttentionThing } from '../../core/attention';
import type { Dashboard, RepoCard } from '../../core/dashboard';
import { inOrder, type RepoOrder } from '../../core/order';
import { ageLabel, repoName } from '../format';
import { useReorder } from '../useReorder';
import { Crt } from './Crt';

interface Props {
  dash: Dashboard;
  things: AttentionThing[];
  monitors: Record<string, Monitor>;
  now: Date;
  /** Rises when the owner presses Refresh: every monitor flickers. */
  bump: number;
  selected: string[];
  onSelect: (id: string) => void;
  onClear: () => void;
  onAdd: (input: string) => Promise<string | null>;
  discover: () => Promise<string[]>;
  order: RepoOrder;
  onOrder: (ids: string[]) => void;
}

/** The word under a monitor. Trouble with the data comes before what the data says. */
function condition(r: RepoCard, visible: boolean, things: number, now: Date): { text: string; bad: boolean } {
  const age = ageLabel(r.lastSuccessAt, now);
  if (r.staleness.freshness === 'failing') return { text: r.lastSuccessAt && age !== 'now' ? `sync failed, ${age} old` : 'sync failed', bad: true };
  if (r.staleness.freshness === 'never') return { text: 'tuning in', bad: false };
  if (r.staleness.freshness === 'stale') return { text: `stale, ${age} old`, bad: true };
  if (!visible) return { text: 'hidden', bad: false };
  return things ? { text: things === 1 ? '1 needs you' : `${things} need you`, bad: true } : { text: 'clear', bad: false };
}

/** One monitor per repository. Pressing one shows only that repository; a second adds to it, as in the classic look. */
export function Stations({ dash, things, monitors, now, bump, selected, onSelect, onClear, onAdd, discover, order, onOrder }: Props) {
  const repos = inOrder(dash.repos, order);
  const reorder = useReorder(repos.map((r) => r.id), onOrder);
  return (
    <section className="stations" aria-label="Repository monitors">
      <ul ref={reorder.list}>
        {repos.map((r) => {
          const visible = dash.visibleIds.includes(r.id);
          const state = condition(r, visible, things.filter((t) => t.repoId === r.id).length, now);
          return (
            <li key={r.id} data-repo={r.id} className={`${visible ? '' : 'off'} ${reorder.row(r.id)}`}>
              {reorder.grip(r.id)}
              <button type="button" aria-pressed={selected.includes(r.id)} onClick={() => onSelect(r.id)} title={selected.includes(r.id) ? `Stop showing only ${repoName(r.id)}` : `Show only ${repoName(r.id)}`}>
                <span className="name zen">{repoName(r.id)}</span>
                <Crt picture={monitors[r.id]?.picture ?? null} bump={bump} />
                <span className="stats">
                  <span>{r.lastSuccessAt ? `${r.openPulls} PRs, ${r.activeStories} active` : 'no data yet'}</span>
                  <b className={state.bad ? 'bad' : ''}>{state.text}</b>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="tuner">
        {dash.mode !== 'all' && <button type="button" className="key" onClick={onClear}>Show all repositories</button>}
        <AddRepository onAdd={onAdd} discover={discover} known={dash.repos.map((r) => r.id).join()} />
      </div>
    </section>
  );
}

function AddRepository({ onAdd, discover, known }: { onAdd: Props['onAdd']; discover: Props['discover']; known: string }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [found, setFound] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void discover().then((d) => live && setFound(d));
    return () => void (live = false);
  }, [open, discover, known]);

  const add = async (name: string) => {
    setBusy(true);
    const error = await onAdd(name);
    setBusy(false);
    setProblem(error);
    if (!error) {
      setInput('');
      setOpen(false);
    }
  };

  if (!open) return <button type="button" className="key" onClick={() => setOpen(true)}>Add a repository</button>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); void add(input); }}>
      <label htmlFor="tune-in">Add a repository</label>
      <div className="row">
        <input id="tune-in" autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder="owner/name" />
        <button type="submit" className="key" disabled={busy || !input.trim()}>{busy ? 'Adding' : 'Add'}</button>
      </div>
      {found.length > 0 && <p className="found">{found.map((f) => <button type="button" key={f} disabled={busy} onClick={() => void add(f)}>{f}</button>)}</p>}
      {problem && <p className="bad" role="alert">{problem}</p>}
      <button type="button" className="quiet" onClick={() => { setOpen(false); setProblem(null); }}>Cancel</button>
    </form>
  );
}
