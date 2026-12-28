import { useState } from 'react';
import { filterStories, NO_FILTERS, type Dashboard, type StoryFilters } from '../core/dashboard';
import { STATUSES, type Status } from '../core/lifecycle/types';
import type { PullRequest, Story } from '../core/model';
import { agentFirstName, repoName } from './format';
import { ExtLink } from './links';
import { Lamp } from './Lamp';
import { Panel } from './Panel';

const AGENTS = ['Okufre', 'Marie', 'Jesse', 'Hyma', 'Justin'];
const COLUMN_LIMIT = 4;
const key = (s: Story) => `${s.repoId}/${s.id}`;

const CERTAINTY_TEXT = { confirmed: 'Confirmed', ambiguous: 'Evidence conflicts', unknown: 'No evidence' } as const;

export function KanbanPanel({ dash, filters, onFilters, expanded, onToggle }: { dash: Dashboard; filters: StoryFilters; onFilters: (f: StoryFilters) => void; expanded: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState<Set<string>>(new Set());
  const stories = filterStories(dash.stories, filters);
  const pulls = new Map<string, PullRequest>(dash.pulls.map((p) => [`${p.repoId}#${p.number}`, p]));
  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, k: string) => {
    const next = new Set(set);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setter(next);
  };
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  const repoWord = dash.visibleIds.length === 1 ? 'repository' : 'repositories';
  const unclassified = stories.filter((s) => s.status === null);
  const columns = filters.status === 'Unclassified' ? [] : STATUSES.filter((st) => filters.status === 'all' || filters.status === st);

  const cardFor = (s: Story) => {
    const k = key(s);
    const isOpen = open.has(k);
    const pr = s.linkedPr ? pulls.get(`${s.repoId}#${s.linkedPr}`) : undefined;
    const role = agentFirstName(s.roleInCharge);
    return (
      <li key={k} className={`card ${s.blocked || s.needsApproval ? 'flag' : ''} ${s.certainty !== 'confirmed' ? 'unsure' : ''}`} data-story={s.id}>
        <div className="id">
          <span>{s.id}</span>
          {s.priority === 'urgent' && <span className="chip amber">urgent</span>}
        </div>
        <button type="button" className="ct" aria-expanded={isOpen} onClick={() => toggle(open, setOpen, k)}>
          {s.title}
        </button>
        <div className="meta">
          <span className="chip">{repoName(s.repoId)}</span>
          {role && (
            <span className="agent" title={`${s.roleInCharge} is in charge by Agent Hub's process, not from an event log`}>
              <Lamp kind="agent" label="Agent" />
              {role}
            </span>
          )}
          {s.certainty !== 'confirmed' && (
            <span className="cert">
              <Lamp kind="unknown" label={CERTAINTY_TEXT[s.certainty]} />
              {s.certainty === 'ambiguous' ? s.flags.length ? 'Check evidence' : 'Evidence conflicts' : 'No evidence'}
            </span>
          )}
        </div>
        <div className="meta">
          <span className="branch">{s.branch}</span>
          {s.linkedPr && <ExtLink href={pr?.htmlUrl} className="prlink" opens="the pull request">PR #{s.linkedPr}</ExtLink>}
          {s.mergedInto && <span>In {s.mergedInto === 'release' ? 'a release branch' : 'main'}</span>}
        </div>
        {(s.blocked || s.needsApproval) && (
          <div className="meta flagline">
            {s.blocked && <span className="amber-text" title={s.blockedReason ?? undefined}>Blocked</span>}
            {s.needsApproval && <span className="chip amber">needs-approval</span>}
          </div>
        )}
        {isOpen && (
          <div className="detail">
            <p>{s.explanation}</p>
            <p className="detail-h">Evidence</p>
            <ul>{s.evidence.length ? s.evidence.map((e, i) => <li key={i}>{e}</li>) : <li className="muted">None recorded.</li>}</ul>
            {s.missing.length > 0 && (<><p className="detail-h">Missing</p><ul>{s.missing.map((m, i) => <li key={i}>{m}</li>)}</ul></>)}
            {s.flags.length > 0 && <p className="flags">{s.flags.map((f) => <span className="chip amber" key={f}>{f}</span>)}</p>}
            {s.blockedReason && <p className="amber-text">Blocked: {s.blockedReason}</p>}
            {s.candidate && s.status === null && <p>Best guess if the missing evidence arrives: {s.candidate}.</p>}
            <p><ExtLink href={s.htmlUrl}>Story file</ExtLink></p>
          </div>
        )}
      </li>
    );
  };

  return (
    <Panel id="kanban" title="Story lifecycle" className="kanban wide" expanded={expanded} onToggle={onToggle} meta={`${stories.length}${filtered ? ` of ${dash.stories.length}` : ''} ${(filtered ? dash.stories.length : stories.length) === 1 ? 'story' : 'stories'} in ${dash.visibleIds.length} ${repoWord}`}>
      <div className="filters">
        <Select label="Repository" value={filters.repo} options={[['all', 'all'], ...dash.visibleIds.map((id): [string, string] => [id, repoName(id)])]} onChange={(v) => onFilters({ ...filters, repo: v })} />
        <Select label="Agent" value={filters.agent} options={[['all', 'all'], ...AGENTS.map((a): [string, string] => [a, a])]} onChange={(v) => onFilters({ ...filters, agent: v })} />
        <Select label="Priority" value={filters.priority} options={[['all', 'all'], ['urgent', 'urgent'], ['normal', 'normal']]} onChange={(v) => onFilters({ ...filters, priority: v as StoryFilters['priority'] })} />
        <Select label="Status" value={filters.status} options={[['all', 'all'], ...[...STATUSES, 'Unclassified'].map((s): [string, string] => [s, s])]} onChange={(v) => onFilters({ ...filters, status: v as StoryFilters['status'] })} />
        <input className="search" type="search" placeholder="Search stories" aria-label="Search stories" value={filters.search} onChange={(e) => onFilters({ ...filters, search: e.target.value })} />
        {filtered && <button type="button" className="clear" onClick={() => onFilters(NO_FILTERS)}>Clear filters</button>}
      </div>
      <div className="cols scroll" style={{ gridTemplateColumns: `repeat(${Math.max(1, columns.length)}, minmax(0, 1fr))` }}>
        {columns.map((status: Status) => {
          const inCol = stories.filter((s) => s.status === status);
          const all = showAll.has(status);
          const shown = all ? inCol : inCol.slice(0, COLUMN_LIMIT);
          return (
            <section className="col" key={status} aria-label={`${status}, ${inCol.length} stories`}>
              <h3>{status} <b>{inCol.length}</b></h3>
              {inCol.length === 0 && <p className="more">Nothing here.</p>}
              <ul>{shown.map(cardFor)}</ul>
              {inCol.length > COLUMN_LIMIT && (
                <button type="button" className="more" onClick={() => toggle(showAll, setShowAll, status)}>
                  {all ? 'Show fewer' : `${inCol.length - COLUMN_LIMIT} more`}
                </button>
              )}
            </section>
          );
        })}
      </div>
      {unclassified.length > 0 && (
        <section className="tray" aria-label={`Unclassified, ${unclassified.length} stories`}>
          <h3>Unclassified <b>{unclassified.length}</b> <span className="muted">The app could not place these. It says what evidence is missing rather than guessing.</span></h3>
          <ul>{unclassified.map(cardFor)}</ul>
        </section>
      )}
    </Panel>
  );
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <label className="sel">
      <span>{label}:</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}
