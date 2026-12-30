import { useCallback, useMemo } from 'react';
import type { Monitor } from '../../app/runtime';
import type { Dashboard } from '../../core/dashboard';
import { STATUSES } from '../../core/lifecycle/types';
import type { PipelineState, ReleaseSummary } from '../../core/ops';
import { PriorityList } from '../PrioritiesPanel';
import { ageLabel, repoName } from '../format';
import { ExtLink } from '../links';
import { Lamp } from '../Lamp';
import { VERSION_LAMP } from '../OpsPanels';
import { signals } from '../PullsPanel';
import { Scope, ScopeWords } from '../Scope';
import { LAYERS, PICTURES } from './art';
import { Chart, useImages, type Draw } from './Chart';
import { byNearest, drawBlocks, drawOrbit, drawPeaks, drawRods, drawTerrain, releaseState, RODS_SHOWN } from './charts';
import { Crt } from './Crt';
import { pullTone } from './wording';

const TERRAIN_ROWS = 6;
const PEAKS_SHOWN = 12;
const TONE_COLOR = { hot: '#ff8a4a', norm: '#ffc61a', done: '#8fe6ff' } as const;
const RUN_WORD: Record<PipelineState, string> = { failing: 'Failed', running: 'Running', passing: '', unknown: 'No result' };

interface Props {
  dash: Dashboard;
  monitors: Record<string, Monitor>;
  now: Date;
  /** Sync state and rate limit, in words. */
  sync: string;
  rate: string | null;
  onConnection: () => void;
}

/** Everything under the column: pull requests, terrain, releases, then the night sea with the pipeline, connection and priorities, then the agents. */
export function LowerDecks({ dash, monitors, now, sync, rate, onConnection }: Props) {
  const images = useImages([LAYERS.sea, ...PICTURES]);
  const picture = useCallback((repoId: string) => { const m = monitors[repoId]; return (m && images.get(PICTURES[m.picture % PICTURES.length]!)) ?? null; }, [monitors, images]);
  const visible = useMemo(() => dash.repos.filter((r) => dash.visibleIds.includes(r.id)), [dash.repos, dash.visibleIds]);

  // ---- pull requests
  const pulls = useMemo(() => dash.pulls.filter((p) => p.state === 'open').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [dash.pulls]);
  const rods = useCallback<Draw>((g, w, h) => drawRods(g, w, h, pulls.map((p) => ({ number: p.number, hours: (now.getTime() - new Date(p.updatedAt).getTime()) / 3_600_000, tone: pullTone(p) }))), [pulls, now]);

  // ---- terrain: the repositories with the most stories
  const terrain = useMemo(() => {
    const all = visible.map((r) => ({ name: repoName(r.id), counts: STATUSES.map((st) => dash.stories.filter((s) => s.repoId === r.id && s.status === st).length) }));
    const total = (r: { counts: number[] }) => r.counts.reduce((a, b) => a + b, 0);
    return [...all].sort((a, b) => total(b) - total(a)).slice(0, TERRAIN_ROWS);
  }, [visible, dash.stories]);
  const land = useCallback<Draw>((g, w, h) => drawTerrain(g, w, h, terrain), [terrain]);

  // ---- releases
  const releases = useMemo(() => [...dash.releases].sort(byNearest), [dash.releases]);
  const blocks = useCallback<Draw>((g, w, h) => drawBlocks(g, w, h, releases.map((r) => ({ name: repoName(r.repoId), state: releaseState(r), picture: picture(r.repoId) })), images.get(LAYERS.sea) ?? null), [releases, picture, images]);

  // ---- pipeline: the core lists failures first, the range reads left to right in time
  const runs = useMemo(() => [...dash.pipeline].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [dash.pipeline]);
  const range = useCallback<Draw>((g, w, h) => drawPeaks(g, w, h, runs.slice(0, PEAKS_SHOWN).reverse()), [runs]);

  const orbit = useCallback<Draw>((g, w, h) => drawOrbit(g, w, h, visible.map((r) => ({ name: r.id, ok: r.staleness.freshness !== 'failing' })), images.get(PICTURES[1]) ?? null), [visible, images]);

  return (
    <>
      <div className="lattice">
        <section aria-labelledby="a-prs">
          <h2 id="a-prs">Pull requests</h2>
          <p className="sub">{pulls.length ? `${pulls.length} open. Taller means longer since anyone touched it.${pulls.length > RODS_SHOWN ? ` The ${RODS_SHOWN} latest are drawn.` : ''}` : 'None open in the repositories on screen.'}</p>
          <Chart draw={rods} />
          <ul className="rods scroller" aria-label="Open pull requests">
            {pulls.map((p) => (
              <li key={`${p.repoId}#${p.number}`} style={{ '--c': TONE_COLOR[pullTone(p)] }}>
                <ExtLink href={p.htmlUrl}>#{p.number}</ExtLink>
                <span><b>{p.title}</b><br />{[p.draft ? 'Draft' : null, ...signals(p).map((s) => s.text), repoName(p.repoId), ageLabel(p.updatedAt, now)].filter(Boolean).join(', ')}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mid" aria-labelledby="a-terrain">
          <h2 id="a-terrain">Lifecycle terrain</h2>
          <p className="sub">Peaks are stories. The plate opens where they pile up.{visible.length > TERRAIN_ROWS ? ` The ${TERRAIN_ROWS} busiest repositories.` : ''}</p>
          <Chart draw={land} />
          <div className="sr"><table>
            <caption>Stories by repository and state</caption>
            <thead><tr><th>Repository</th>{STATUSES.map((s) => <th key={s}>{s}</th>)}</tr></thead>
            <tbody>{terrain.map((r) => <tr key={r.name}><th>{r.name}</th>{r.counts.map((c, i) => <td key={STATUSES[i]}>{c}</td>)}</tr>)}</tbody>
          </table></div>
        </section>

        <section aria-labelledby="a-releases">
          <h2 id="a-releases">Releases</h2>
          <p className="sub">A block per repository.{releases[0] && releaseState(releases[0]) === 'held' ? ' A black sun means the nearest one is held.' : ''}</p>
          <Chart draw={blocks} />
          <div className="sr"><table>
            <caption>Releases by repository</caption>
            <tbody>{releases.map((r) => <tr key={r.repoId}><th>{repoName(r.repoId)}</th><td>{releaseWords(r)}</td></tr>)}</tbody>
          </table></div>
          <ul className="rels scroller" tabIndex={0} aria-label="Agent Hub version by repository">
            {dash.versions.map((v) => {
              const [lamp, word] = VERSION_LAMP[v.state];
              return <li key={v.repoId}><Lamp kind={lamp} label={word} /><b>{repoName(v.repoId)}</b><span className={v.state === 'behind' ? 'bad' : undefined}>{v.text}</span></li>;
            })}
          </ul>
        </section>
      </div>

      <div className="night">
        <section className="wave" aria-labelledby="a-pipeline">
          <h2 id="a-pipeline">Pipeline</h2>
          <p className="sub">{runs.length ? 'Each peak is the latest run of a workflow. Height is minutes.' : 'No workflow runs yet in the repositories on screen.'}</p>
          <Chart draw={range} />
          <ul className="scroller" aria-label="Latest run of each workflow">
            {runs.map((r) => (
              <li key={`${r.repoId}|${r.name}|${r.branch}`} className={r.state === 'failing' ? 'bad' : ''} title={`${r.branch ?? 'no branch'}, ${r.detail}, ${ageLabel(r.updatedAt, now)} ago`}>
                <ExtLink href={r.htmlUrl} before={RUN_WORD[r.state] && `${RUN_WORD[r.state]} `} after={`, ${repoName(r.repoId)}`}>{r.name}</ExtLink>
              </li>
            ))}
          </ul>
        </section>

        <section className="orbit" aria-labelledby="a-link">
          <h2 id="a-link">Link to GitHub</h2>
          <p className="sub">Read-only. It can look, never touch.</p>
          <Chart draw={orbit} />
          <p>{sync}{rate ? `. ${rate}` : ''}.</p>
          <button type="button" className="key" onClick={onConnection}>Connection settings</button>
        </section>

        <section className="act" aria-labelledby="a-priorities">
          <h2 id="a-priorities">Priorities</h2>
          {dash.priorities.updated && <p className="sub">Updated {dash.priorities.updated}</p>}
          <PriorityList priorities={dash.priorities} edit={dash.prioritiesEdit} className="scroller" />
        </section>
      </div>

      <section className="crew" aria-labelledby="a-agents">
        <h2 id="a-agents">Agents</h2>
        <p className="sub">{dash.agents.length ? `No agent writes events yet, so there is nothing to tune in to. The screens stay on static until that changes.${dash.agents.some((a) => a.retries !== undefined) ? ' Jesse’s is the exception: it shows his retries, read from GitHub’s checks.' : ''}` : 'No Agent Hub repository is registered, so there are no agents to list.'}</p>
        <ul>
          {dash.agents.map((a) => (
            <li key={a.name}>
              {a.retries === undefined ? <Crt picture={null}><b>No signal</b></Crt> : <span className="crt tuned"><Scope retries={a.retries} /></span>}
              <h3>{a.name}</h3>
              <p>{a.role ?? 'No role given'}. Status: {a.status}.</p>
              {a.retries && <p><ScopeWords retries={a.retries} /></p>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** What the drawing says about a repository's release, in words. */
function releaseWords(r: ReleaseSummary): string {
  switch (releaseState(r)) {
    case 'held': return 'Release held';
    case 'waiting': return 'Release ready for you to merge';
    case 'open': return 'Release branch open, no pull request yet';
    case 'tagged': return `Latest tag ${r.latestTag}, no release open`;
    case 'none': return 'No release branch, no tags';
  }
}
