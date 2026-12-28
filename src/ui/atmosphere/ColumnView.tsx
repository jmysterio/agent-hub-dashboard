import { useEffect, useMemo, useRef, useState } from 'react';
import type { AttentionThing } from '../../core/attention';
import type { Dashboard } from '../../core/dashboard';
import { STATUSES, type Status } from '../../core/lifecycle/types';
import type { Story } from '../../core/model';
import { agentFirstName, repoName } from '../format';
import { ExtLink } from '../links';
import { useAway } from '../viewing';
import { STATUS_COLOR } from './charts';
import { startColumn, type Column, type ColumnBall } from './column';
import { fitRows, skyChanges, storyKey, type SkyChange, type Weather } from './sky';

const LISTS = [...STATUSES, 'Unclassified'] as const;
type ListName = (typeof LISTS)[number];

interface Props {
  dash: Dashboard;
  things: AttentionThing[];
  weather: Weather;
  /** What just happened, in words. */
  news: string | null;
  /** Stories that just moved, so their names can flash. */
  fresh: ReadonlySet<string>;
  onNews: (changes: SkyChange[]) => void;
  picked: string | null;
  onPick: (key: string | null) => void;
}

/** The first `cap` stories, but one that just moved is never the one left out. */
function trim(stories: Story[], cap: number, fresh: ReadonlySet<string>): Story[] {
  const missed = stories.slice(cap).filter((s) => fresh.has(storyKey(s))).slice(0, cap);
  return [...stories.slice(0, cap - missed.length), ...missed];
}

/** The glass column, the story names beside it, and the card for the picked story. The names are the real controls; the balls are a shortcut to them. */
export function ColumnView({ dash, things, weather, news, fresh, onNews, picked, onPick }: Props) {
  const zone = useRef<HTMLElement>(null);
  const photos = useRef<HTMLCanvasElement>(null);
  const wires = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const column = useRef<Column | null>(null);
  const away = useAway();
  const before = useRef(dash);
  const [still, setStill] = useState(false);
  const [rows, setRows] = useState(29);
  const [open, setOpen] = useState<ReadonlySet<ListName>>(new Set());
  const [hovered, setHovered] = useState<string | null>(null);

  const waiting = useMemo(() => new Map<string, AttentionThing>(things.flatMap((t) => (t.storyId ? [[`${t.repoId}/${t.storyId}`, t] as const] : []))), [things]);
  const balls = useMemo(
    () => dash.stories.flatMap((s): ColumnBall[] => (s.status ? [{ key: storyKey(s), status: s.status, tone: s.status === 'Done' ? 'done' : waiting.has(storyKey(s)) ? 'hot' : 'norm' }] : [])),
    [dash.stories, waiting],
  );
  const lists = useMemo(() => {
    // Whatever needs you comes first, then the latest activity.
    const order = (a: Story, b: Story) => Number(waiting.has(storyKey(b))) - Number(waiting.has(storyKey(a))) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '') || a.title.localeCompare(b.title);
    return LISTS.map((name) => ({ name, stories: dash.stories.filter((s) => (s.status ?? 'Unclassified') === name).sort(order) }));
  }, [dash.stories, waiting]);
  const caps = fitRows(lists.map((l) => l.stories.length), rows);

  useEffect(() => {
    const c = startColumn(
      { zone: zone.current!, photos: photos.current!, wires: wires.current!, labels: labels.current! },
      { onStill: () => setStill(true), onScale: (k) => setRows(Math.max(7, Math.floor((848 * k - 228) / (window.innerWidth >= 1700 ? 24 : 21)))) },
    );
    column.current = c;
    return () => {
      c.stop();
      column.current = null;
    };
  }, []);

  // While nobody can see it, the column keeps the last data it showed. Coming back compares that with now, so everything missed is one change.
  useEffect(() => {
    if (away && before.current !== dash) return;
    const changes = before.current === dash ? [] : skyChanges(before.current, dash);
    before.current = dash;
    column.current?.update({ storm: weather.storm, fogged: weather.name === 'Fog', balls, picked, hovered }, changes);
    if (changes.length) onNews(changes);
  }, [dash, balls, picked, hovered, weather.storm, weather.name, onNews, away]);

  // A list that grew or shrank moves the names, so the leader lines need one more frame.
  useEffect(() => column.current?.nudge(), [open, rows]);

  const story = picked ? dash.stories.find((s) => storyKey(s) === picked) : undefined;
  return (
    <section className="zone" aria-label="Story column" ref={zone}>
      <canvas
        ref={photos}
        className={`photos ${still ? 'is-off' : ''}`}
        role="img"
        aria-label={`A glass column: cloud at the top, then garden, rock, sea and sea floor. Weather: ${weather.name}. Every story in it is also in the lists beside it.`}
        onPointerMove={(e) => setHovered(column.current?.hit(e.clientX, e.clientY) ?? null)}
        onPointerLeave={() => setHovered(null)}
        onClick={(e) => { const key = column.current?.hit(e.clientX, e.clientY); if (key) onPick(key); }}
      />
      {still && <div className="photos-still" data-weather={weather.name} aria-hidden="true"><i /><i /><i /><i /></div>}
      <canvas ref={wires} className="wires" aria-hidden="true" />

      <div className="strata" ref={labels} onPointerLeave={() => setHovered(null)}>
        {lists.map(({ name, stories }, i) => {
          if (name === 'Unclassified' && !stories.length) return null;
          const all = open.has(name);
          const shown = all ? stories : trim(stories, caps[i] ?? 0, fresh);
          return (
            <section key={name} data-layer={name} style={{ '--c': STATUS_COLOR[name] }} aria-label={`${name}, ${stories.length} ${stories.length === 1 ? 'story' : 'stories'}`}>
              <h3 title={name === 'Unclassified' ? 'The app could not place these. Pick one to see what is missing.' : undefined}>{name}<b>{stories.length}</b></h3>
              <ul>
                {shown.map((s) => {
                  const key = storyKey(s);
                  return (
                    <li key={key} className={fresh.has(key) ? 'fresh' : ''}>
                      <button type="button" data-key={key} aria-pressed={picked === key} title={`${s.title}, ${repoName(s.repoId)}`} onClick={() => onPick(picked === key ? null : key)} onPointerEnter={() => setHovered(key)}>
                        {waiting.has(key) && <span className="flag" role="img" aria-label="Needs you">■ </span>}
                        {s.title}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {stories.length > (caps[i] ?? 0) && (
                <button type="button" className="rest" onClick={() => setOpen((o) => { const n = new Set(o); if (!n.delete(name)) n.add(name); return n; })}>
                  {all ? 'Show fewer' : `${stories.length - shown.length} more`}
                </button>
              )}
            </section>
          );
        })}
      </div>

      <div className="side">
        <div className="report">
          <h2>Weather now</h2>
          <strong>{weather.name}</strong>
          <p>{news ?? (weather.name === 'Clear' ? 'Nothing is waiting on you. Go outside.' : weather.name === 'Fog' ? `${weather.line}. Fog means the app does not know yet.` : 'The sky follows your list. It clears when the list does.')}</p>
        </div>
        {story ? <StoryCard story={story} dash={dash} thing={waiting.get(picked!)} onClose={() => onPick(null)} /> : <SkyKey />}
      </div>
    </section>
  );
}

function SkyKey() {
  return (
    <div className="slip sky">
      <h2>How the sky works</h2>
      <p>Each ball is a story. Orange ones need you.</p>
      <dl>
        <div><dt>Ready</dt><dd>rain on the garden</dd></div>
        <div><dt>Build</dt><dd>lightning</dd></div>
        <div><dt>Review</dt><dd>the sea swells</dd></div>
        <div><dt>Done</dt><dd>the sea floor glows, and a monitor changes</dd></div>
      </dl>
    </div>
  );
}

const CERTAINTY = { confirmed: null, ambiguous: 'evidence conflicts', unknown: 'no evidence' } as const;

function StoryCard({ story: s, dash, thing, onClose }: { story: Story; dash: Dashboard; thing: AttentionThing | undefined; onClose: () => void }) {
  const status: Status | 'Unclassified' = s.status ?? 'Unclassified';
  const pull = s.linkedPr ? dash.pulls.find((p) => p.repoId === s.repoId && p.number === s.linkedPr) : undefined;
  const role = agentFirstName(s.roleInCharge);
  return (
    <section className="slip story" style={{ '--c': STATUS_COLOR[status] }} aria-label={`Story: ${s.title}`}>
      <button type="button" className="close" onClick={onClose}>Close</button>
      <h2>{s.title}</h2>
      {thing && <ul className="why">{thing.items.map((i) => <li key={i.id}>{i.reason}</li>)}</ul>}
      {!thing?.items.some((i) => i.reason.includes(s.explanation)) && <p>{s.explanation}</p>}
      <dl>
        <div><dt>State</dt><dd>{status}{CERTAINTY[s.certainty] ? `, ${CERTAINTY[s.certainty]}` : ''}</dd></div>
        <div><dt>Repo</dt><dd>{repoName(s.repoId)}</dd></div>
        {role && <div title="In charge by Agent Hub's process, not from an event log"><dt>Agent</dt><dd>{role}</dd></div>}
        {s.linkedPr && <div><dt>PR</dt><dd><ExtLink href={pull?.htmlUrl} opens="the pull request">#{s.linkedPr}</ExtLink></dd></div>}
        <div><dt>Branch</dt><dd>{s.branch}</dd></div>
        {s.mergedInto && <div><dt>Merged</dt><dd>into {s.mergedInto === 'release' ? 'a release branch' : 'main'}</dd></div>}
        {s.blockedReason && <div><dt>Blocked</dt><dd>{s.blockedReason}</dd></div>}
        {s.missing.length > 0 && <div><dt>Missing</dt><dd>{s.missing.join(' ')}</dd></div>}
      </dl>
      {s.evidence.length > 0 && <details><summary>Evidence</summary><ul>{s.evidence.map((e) => <li key={e}>{e}</li>)}</ul></details>}
      {s.htmlUrl && <p><ExtLink href={s.htmlUrl}>Story file</ExtLink></p>}
    </section>
  );
}
