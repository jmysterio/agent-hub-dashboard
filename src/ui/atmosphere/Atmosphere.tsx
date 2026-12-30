import '@fontsource/departure-mono/400.css';
import earth from './art/earth.svg';
import '@fontsource/zen-dots/400.css';
import './atmosphere.css';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Look, Monitor, UiState } from '../../app/runtime';
import { groupAttention, type AttentionThing } from '../../core/attention';
import { unsyncedCount, type Dashboard } from '../../core/dashboard';
import type { SyncProgress } from '../../core/sync/service';
import { ageLabel, clockTime, repoName } from '../format';
import { ExtLink } from '../links';
import { LookSwitch } from '../LookSwitch';
import { rateLimitText, syncSummary } from '../SyncBar';
import { useAway } from '../viewing';
import { PICTURES } from './art';
import { ColumnView } from './ColumnView';
import { LowerDecks } from './LowerDecks';
import { describeChanges, monitorInputs, storyKey, tuneMonitors, weatherFor, type SkyChange } from './sky';
import { Stations } from './Stations';
import { reasonLine, tintOf } from './wording';

export interface AtmosphereProps {
  dash: Dashboard;
  ui: UiState;
  now: Date;
  syncing: boolean;
  progress: SyncProgress | null;
  fixtureMode: boolean;
  fixturesOpen: boolean;
  onFixtures: () => void;
  onLook: (look: Look) => void;
  onRefresh: () => void;
  onConnection: () => void;
  onSelect: (id: string) => void;
  onClear: () => void;
  onAdd: (input: string) => Promise<string | null>;
  discover: () => Promise<string[]>;
  onMonitors: (monitors: Record<string, Monitor>) => void;
  onOrder: (ids: string[]) => void;
  /** The fixture controls, while they are open. */
  drawer: ReactNode;
  /** The classic Repositories, Connection and System check panels. Settings are plain forms, so both looks use the same ones. */
  settings: ReactNode;
}

const NEWS_MS = 20_000;

/** The second look: the console as a cutaway column of sky, garden, rock and sea. Same data and same rules as the classic look. */
export default function Atmosphere(p: AtmosphereProps) {
  const { dash, ui, now, onMonitors } = p;
  const things = useMemo(() => groupAttention(dash.attention, dash.stories), [dash.attention, dash.stories]);
  const weather = weatherFor({ things: things.length, watching: dash.repos.length > 0, unsynced: unsyncedCount(dash) });
  const [picked, setPicked] = useState<string | null>(null);
  const away = useAway();
  const [bump, setBump] = useState(0);
  const [news, setNews] = useState<{ text: string; keys: ReadonlySet<string> } | null>(null);

  const onNews = useCallback((changes: SkyChange[]) => {
    const text = describeChanges(changes);
    if (text) setNews({ text, keys: new Set(changes.flatMap((c) => (c.kind === 'story' ? [c.key] : []))) });
  }, []);
  useEffect(() => {
    if (!news || away) return; // its time on screen only counts while someone can see it
    const t = setTimeout(() => setNews(null), NEWS_MS);
    return () => clearTimeout(t);
  }, [news, away]);

  // Pictures are worked out from what was saved and what is true now, so a story finished while the app was closed still counts.
  const monitors = useMemo(() => tuneMonitors(ui.monitors, monitorInputs(dash), PICTURES.length), [ui.monitors, dash]);
  useEffect(() => {
    if (monitors !== ui.monitors) onMonitors(monitors);
  }, [monitors, ui.monitors, onMonitors]);

  const sum = syncSummary(dash, p.syncing, now, p.fixtureMode ? null : p.progress);
  const rate = rateLimitText(dash.rateLimit);
  const oldest = things.map((t) => t.lastActivity).filter((x): x is string => !!x).sort()[0];
  const reasons = dash.attention.length;

  return (
    <div className="atmo">
      <header className="a-top">
        <h1><img className="logo" src={earth} alt="" />Atmosphere</h1>
        <p className={`now zen ${news ? 'has-news' : ''}`}>
          <span>{weather.name}</span>
          <small className="fact">{weather.line}</small>
          {news && <small className="news" aria-hidden="true">{news.text}</small>}
        </p>
        <div className="controls">
          <span className={`signal is-${sum.lamp}`} role="status" aria-live="polite">{sum.text}{sum.detail && <span aria-hidden="true"> {sum.detail}</span>}</span>
          <time dateTime={dash.generatedAt} title={p.fixtureMode ? 'Fixture clock. It starts on the demo date and runs in real time.' : 'Time now'}>{clockTime(dash.generatedAt)}</time>
          <button type="button" className="quiet" onClick={p.onConnection} aria-label={p.fixtureMode ? 'Fixture mode. Open connection settings' : 'Live data. Open connection settings'}>{p.fixtureMode ? 'Fixture mode' : 'Live'}</button>
          {p.fixtureMode && <button type="button" className="key" aria-expanded={p.fixturesOpen} onClick={p.onFixtures}>Fixtures</button>}
          <button type="button" className="key" disabled={p.syncing} onClick={() => { setBump((n) => n + 1); p.onRefresh(); }}>{p.syncing ? 'Syncing' : 'Refresh'}</button>
          <LookSwitch look="atmosphere" onLook={p.onLook} />
        </div>
      </header>
      <p className="sr" role="status">{news?.text}</p>
      {p.drawer && <div className="service">{p.drawer}</div>}

      <main>
        <div className="deck">
          <section className="need" aria-labelledby="a-need">
            <header>
              <h2 id="a-need">Needs you</h2>
              <span className="n zen">{things.length}</span>
              <span className="sub">
                {reasons > things.length && <span>{reasons} reasons, </span>}
                {oldest && <span>oldest {ageLabel(oldest, now).split(' ').slice(0, 2).join(' ')}</span>}
              </span>
            </header>
            {things.length ? (
              <ol aria-label="Things that need you">{things.map((t) => <Need key={t.id} thing={t} dash={dash} now={now} onPick={setPicked} />)}</ol>
            ) : (
              <p className="clear">{weather.name === 'Fog' ? (dash.repos.length ? 'Too foggy to say. What needs you shows here after the first sync.' : 'Add a repository under the monitors, and what needs you shows here.') : 'Clear skies. Nothing needs you.'}</p>
            )}
          </section>
          <ColumnView dash={dash} things={things} weather={weather} news={news?.text ?? null} fresh={news?.keys ?? NONE} onNews={onNews} picked={picked} onPick={setPicked} />
          <Stations dash={dash} things={things} monitors={monitors} now={now} bump={bump} selected={ui.selected} onSelect={p.onSelect} onClear={p.onClear} onAdd={p.onAdd} discover={p.discover} order={ui.repoOrder} onOrder={p.onOrder} />
        </div>
        <LowerDecks dash={dash} monitors={monitors} now={now} sync={sum.text} rate={rate} onConnection={p.onConnection} />
        <section className="service" aria-labelledby="a-settings">
          <h2 id="a-settings">Settings</h2>
          {p.settings}
        </section>
      </main>
    </div>
  );
}

const NONE: ReadonlySet<string> = new Set();

/** A thing about a story picks that story in the column. Anything else opens on GitHub. */
function Need({ thing: t, dash, now, onPick }: { thing: AttentionThing; dash: Dashboard; now: Date; onPick: (key: string) => void }) {
  const story = t.storyId ? dash.stories.find((s) => s.repoId === t.repoId && s.id === t.storyId) : undefined;
  const body = (
    <>
      <b>{t.title}</b>
      <span>{reasonLine(t)}</span>
      <i>{[repoName(t.repoId), t.lastActivity ? ageLabel(t.lastActivity, now) : null, t.urgent ? 'urgent' : null].filter(Boolean).join(', ')}</i>
    </>
  );
  return (
    <li className={`tint-${tintOf(t)}`}>
      {story ? <button type="button" onClick={() => onPick(storyKey(story))}>{body}</button> : <ExtLink href={t.htmlUrl} className="row">{body}</ExtLink>}
    </li>
  );
}
