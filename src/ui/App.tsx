import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { makeDesktop, openAppDatabase, type Desktop } from '../app/platform';
import { createRuntime, DEFAULT_UI, type Look, type Monitor, type Runtime, type UiState } from '../app/runtime';
import type { Dashboard } from '../core/dashboard';
import type { SqlDb } from '../core/db/sqldb';
import { parseRepoName } from '../core/sync/store';
import { AttentionPanel } from './AttentionPanel';
import { ConnectionPanel } from './ConnectionPanel';
import { FixtureDrawer } from './FixtureDrawer';
import { HorizonPanel } from './Horizon';
import { KanbanPanel } from './KanbanPanel';
import { AgentsPanel, PipelinePanel, ReleasePanel } from './OpsPanels';
import { Panel } from './Panel';
import { PrioritiesPanel } from './PrioritiesPanel';
import { PullsPanel } from './PullsPanel';
import { ReposPanel } from './ReposPanel';
import { SpectrumPanel } from './SpectrumPanel';
import { SyncBar } from './SyncBar';
import type { SyncProgress } from '../core/sync/service';
import { SystemCheck } from './SystemCheck';
import { useAway } from './viewing';

/** Loaded only when it is used, so the classic look does not pay for the other one's art and fonts. */
const Atmosphere = lazy(() => import('./atmosphere/Atmosphere'));

const databases = new WeakMap<() => Promise<SqlDb>, Promise<SqlDb>>();
const booted = new WeakMap<() => Promise<SqlDb>, Promise<Runtime>>();
/**
 * One database and one runtime per opener, so React's double mount in development does not open the database twice.
 * The database stays open across a mode switch (it may hold a write the browser has not flushed yet); only the runtime is rebuilt.
 */
function boot(open: () => Promise<SqlDb>, desktop: Desktop | null): Promise<Runtime> {
  let db = databases.get(open);
  if (!db) {
    db = open();
    databases.set(open, db);
  }
  let p = booted.get(open);
  if (!p) {
    p = db.then((d) => createRuntime({ db: d, liveTransport: desktop?.transport }));
    booted.set(open, p);
  }
  return p;
}

export function App({ open = openAppDatabase, desktop: given }: { open?: () => Promise<SqlDb>; /** Tests pass a fake. Left out, the desktop app uses its Rust bridge and a browser gets none. */ desktop?: Desktop | null }) {
  const desktop = useMemo(() => (given !== undefined ? given : makeDesktop()), [given]);
  const [epoch, setEpoch] = useState(0);
  const [rt, setRt] = useState<Runtime | null>(null);
  const [ui, setUi] = useState<UiState>(DEFAULT_UI);
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [fixturesOpen, setFixturesOpen] = useState(false);
  const uiRef = useRef(ui);
  uiRef.current = ui;

  const reload = useCallback(
    async (runtime: Runtime | null = rt, state: UiState = uiRef.current) => {
      if (runtime) setDash(await runtime.dashboard(state.selected, state.pollSeconds));
    },
    [rt],
  );

  const refresh = useCallback(
    async (runtime: Runtime | null = rt) => {
      if (!runtime) return;
      setSyncing(true);
      try {
        await runtime.refresh();
      } finally {
        setSyncing(false);
        await reload(runtime);
      }
    },
    [rt, reload],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const runtime = await boot(open, desktop);
        const state = await runtime.loadUi();
        const d = await runtime.dashboard(state.selected, state.pollSeconds);
        if (cancelled) return;
        setRt(runtime);
        setUi(state);
        uiRef.current = state;
        setDash(d);
        if (d.repos.some((r) => !r.sync || !r.lastSuccessAt)) {
          setSyncing(true);
          await runtime.refresh();
          if (cancelled) return;
          setSyncing(false);
          setDash(await runtime.dashboard(state.selected, state.pollSeconds));
        }
      } catch (e) {
        if (!cancelled) setFatal(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => void (cancelled = true);
  }, [open, desktop, epoch]);

  // Follow a running sync, so a long first sync shows a count instead of a bare "Syncing".
  // A repository starting to sync is also the moment to re-read the local data: a repository just added shows up at once, and
  // each repository's results appear as it finishes instead of after the last one.
  useEffect(
    () =>
      rt?.onProgress((p) => {
        setProgress(p);
        if (p?.requests === 0) void reload(rt);
      }),
    [rt, reload],
  );

  // Poll GitHub on the saved interval, and re-read the local database every 30 s so ages and stale flags keep moving.
  useEffect(() => {
    if (!rt) return;
    const stop = rt.service.start(ui.pollSeconds * 1000, () => void reload(rt));
    const tick = setInterval(() => void reload(rt), 30_000);
    return () => {
      stop();
      clearInterval(tick);
    };
  }, [rt, ui.pollSeconds, reload]);

  // Always start from the ref: two changes in one tick (a selection and a new monitor picture) must not undo each other.
  const change = useCallback(
    (part: Partial<UiState>): UiState => {
      const next = { ...uiRef.current, ...part };
      setUi(next);
      uiRef.current = next;
      void rt?.saveUi(next);
      return next;
    },
    [rt],
  );
  const onMonitors = useCallback((monitors: Record<string, Monitor>) => void change({ monitors }), [change]);
  const discover = useCallback(() => (rt ? rt.discover() : Promise.resolve([])), [rt]);
  useEffect(() => void (document.documentElement.dataset.look = ui.look), [ui.look]);
  const away = useAway();
  useEffect(() => void document.documentElement.toggleAttribute('data-away', away), [away]); // app.css pauses every CSS animation on it

  const onLook = (look: Look) => {
    change({ look });
    document.documentElement.scrollTop = 0;
  };
  const toggle = (id: string) => change({ expanded: { ...uiRef.current.expanded, [id]: !uiRef.current.expanded[id] } });
  const select = (next: string[]) => void reload(rt, change({ selected: next, filters: { ...uiRef.current.filters, repo: 'all' } }));
  const pickRepo = (id: string) => select(ui.selected.includes(id) ? ui.selected.filter((x) => x !== id) : [...ui.selected, id].slice(-2));

  const addRepository = async (input: string): Promise<string | null> => {
    if (!rt) return null;
    if (!parseRepoName(input)) return 'Use owner/name, or paste the repository link from GitHub.';
    setSyncing(true); // adding a repository syncs it, and in live mode that first sync is the long one
    try {
      const { id } = await rt.addRepository(input);
      const order = uiRef.current.repoOrder;
      if (order.length && !order.includes(id)) change({ repoOrder: [...order, id] }); // a new repository goes last
      await reload();
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    } finally {
      setSyncing(false);
    }
  };
  const removeRepository = async (id: string) => {
    await rt?.removeRepository(id);
    change({ repoOrder: uiRef.current.repoOrder.filter((x) => x !== id) });
    select(uiRef.current.selected.filter((x) => x !== id));
  };
  /** Keeps the places of repositories not in this list, such as the live ones while the demo is on. */
  const onOrder = (ids: string[]) => void change({ repoOrder: [...ids, ...uiRef.current.repoOrder.filter((x) => !ids.includes(x))] });

  const now = useMemo(() => (dash ? new Date(dash.generatedAt) : new Date()), [dash]);

  /** Switches the data source, then builds a fresh runtime from the same open database. */
  const switchMode = async (next: 'fixture' | 'live') => {
    if (!rt) return;
    await rt.switchMode(next);
    booted.delete(open);
    setRt(null);
    setDash(null);
    setEpoch((e) => e + 1);
  };
  const openConnection = () => {
    if (!ui.expanded.connection) toggle('connection');
    setTimeout(() => document.querySelector('[data-panel="connection"]')?.scrollIntoView?.({ block: 'center' }), 0);
  };

  if (fatal) {
    return (
      <main className="dashboard">
        <h1 className="wordmark">NEON<b>//</b>OPS</h1>
        <p className="problem" role="alert">The local database could not be opened: {fatal}. Nothing was sent anywhere. Restart the app; if this repeats, the System check panel needs the details.</p>
      </main>
    );
  }
  if (!rt || !dash) {
    return (
      <main className="dashboard">
        <h1 className="wordmark">NEON<b>//</b>OPS</h1>
        <p className="empty" role="status">Opening the local database…</p>
      </main>
    );
  }

  const fixtureMode = rt.mode === 'fixture';
  const drawer = fixtureMode && fixturesOpen && <FixtureDrawer rt={rt} dash={dash} onChanged={() => void reload()} onReset={async () => { await rt.resetData(); window.location.reload(); }} />;
  const repos = (
    <ReposPanel
      dash={dash}
      selected={ui.selected}
      expanded={!!ui.expanded.repos}
      onToggle={() => toggle('repos')}
      onSelect={pickRepo}
      onClear={() => select([])}
      now={now}
      discover={discover}
      live={!fixtureMode}
      onAdd={addRepository}
      onRemove={removeRepository}
      order={ui.repoOrder}
      onOrder={onOrder}
    />
  );
  const connection = <ConnectionPanel desktop={desktop} live={!fixtureMode} expanded={!!ui.expanded.connection} onToggle={() => toggle('connection')} onSwitch={switchMode} />;
  const system = (
    <Panel id="system" title="System check" className="wide" expanded={!!ui.expanded.system} onToggle={() => toggle('system')} meta="SQLite, credential store, fixtures">
      <SystemCheck />
    </Panel>
  );
  const shared = {
    dash, now, syncing, progress, fixtureMode, fixturesOpen, onLook,
    onFixtures: () => setFixturesOpen((o) => !o),
    onRefresh: () => void refresh(),
    onConnection: openConnection,
  };

  if (ui.look === 'atmosphere') {
    return (
      <Suspense fallback={<p className="empty" role="status">Loading the other look…</p>}>
        <Atmosphere {...shared} ui={ui} onSelect={pickRepo} onClear={() => select([])} onAdd={addRepository} discover={discover} onMonitors={onMonitors} onOrder={onOrder} drawer={drawer} settings={<>{repos}{connection}{system}</>} />
      </Suspense>
    );
  }

  return (
    <div className="app">
      <SyncBar {...shared} onAll={() => select([])} />
      {drawer}
      <div className="layout">
        <aside className="rail">
          <HorizonPanel dash={dash} expanded={!!ui.expanded.horizon} onToggle={() => toggle('horizon')} />
          {repos}
        </aside>
        <main className="main">
          <AttentionPanel dash={dash} expanded={!!ui.expanded.attention} onToggle={() => toggle('attention')} now={now} />
          <PullsPanel dash={dash} expanded={!!ui.expanded.prs} onToggle={() => toggle('prs')} now={now} />
          <KanbanPanel dash={dash} filters={ui.filters} onFilters={(filters) => change({ filters })} expanded={!!ui.expanded.kanban} onToggle={() => toggle('kanban')} />
          <SpectrumPanel dash={dash} expanded={!!ui.expanded.spectrum} onToggle={() => toggle('spectrum')} scales={ui.spectrum} onScales={(spectrum) => change({ spectrum })} />
          <PipelinePanel dash={dash} expanded={!!ui.expanded.pipeline} onToggle={() => toggle('pipeline')} now={now} />
          <ReleasePanel dash={dash} expanded={!!ui.expanded.releases} onToggle={() => toggle('releases')} />
          <AgentsPanel dash={dash} expanded={!!ui.expanded.agents} onToggle={() => toggle('agents')} />
          {connection}
          <PrioritiesPanel priorities={dash.priorities} expanded={!!ui.expanded.priorities} onToggle={() => toggle('priorities')} />
          {system}
        </main>
      </div>
    </div>
  );
}
