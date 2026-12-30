/**
 * The demo world: four made-up repositories under a made-up owner, shaped like real Agent Hub repos.
 * Everything here is invented. No real repository content is copied. The names `agent-hub` is the only
 * real name used (as the hub's well-known repo name); the owner "demo" does not exist.
 *
 * Coverage (spec: fixtures): clean repo, many active stories, a PR awaiting approval, failed CI,
 * a blocked story, a feature PR merged into a release, missing data, conflicting evidence.
 * Stale data and API failure are simulated at run time by the fixture controls (see FixtureTransport).
 */
import { fakeSha, type FixtureRepo, type FixtureWorld } from '../core/github/fixture-transport';

export const DEMO_NOW = '2026-12-23T14:00:00.000Z';

const FEATURES = 'docs/requirements/features';
const STORIES = 'docs/requirements/stories.md';

interface FeatureSpec {
  id: string;
  title: string;
  epic?: string;
  labels?: string[];
  branch?: string;
  mergeAfter?: string;
  fromIssue?: number;
  designFirst?: boolean;
}

function feature(s: FeatureSpec): string {
  return [
    `# Status: Ready to build`,
    `# Epic: ${s.epic ?? 'none'}`,
    `# Labels: ${s.labels?.length ? s.labels.join(', ') : 'none'}`,
    `# Branch: ${s.branch ?? `feature/${s.id}`}`,
    s.mergeAfter ? `# Merge after: ${s.mergeAfter}` : '',
    s.fromIssue ? `# From issue: #${s.fromIssue}` : '',
    s.designFirst ? `# Design first: yes` : '',
    '',
    `Feature: ${s.title}`,
    `  As an operator`,
    `  I want ${s.title.toLowerCase()}`,
    `  So that I can act on it quickly`,
    '',
    `  Scenario: It works`,
    `    Given the console is open`,
    `    When I use it`,
    `    Then I see the result`,
    '',
  ]
    .filter((line, i, all) => line !== '' || all[i - 1] !== '')
    .join('\n');
}

const exampleFeature = `# Status: example (not a real story; files starting with _ are skipped)\n# Epic: <epic name, or none>\n\nFeature: <short name>\n`;

function storiesMd(repo: string, rows: { title: string; epic?: string; id: string; status?: string }[]): string {
  return [
    `# Stories: ${repo}`,
    '',
    '| Story | Epic | File | Status | Updated |',
    '|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.title} | ${r.epic ?? 'none'} | ${FEATURES}/${r.id}.feature | ${r.status ?? ''} | 2026-12-17 |`),
    '',
  ].join('\n');
}

const hyma = (repo: string, head: string, result: 'pass' | 'fail', detail: string) => `**Hyma (QA)**\nQA result: ${result}\n${fakeSha(`${repo}/${head}`)}\n${detail}`;

// ---------------------------------------------------------------- orbit-watch

const ORBIT = 'demo/orbit-watch';
const orbitWatch: FixtureRepo = {
  fullName: ORBIT,
  defaultBranch: 'main',
  files: {
    main: {
      [STORIES]: storiesMd('orbit-watch', [
        { title: 'Track the debris field', epic: 'Tracking', id: 'track-debris-field' },
        { title: 'Ground station uplink status', epic: 'Tracking', id: 'ground-station-uplink' },
        { title: 'Orbit decay alerts', epic: 'Alerts', id: 'orbit-decay-alerts' },
        { title: 'Solar storm banner', epic: 'Alerts', id: 'solar-storm-banner' },
        { title: 'Import two-line element sets', id: 'tle-import' },
        { title: 'Satellite pass calendar', id: 'satellite-pass-calendar', status: 'Backlog' },
        { title: 'Telemetry export', epic: 'Alerts', id: 'telemetry-export' },
      ]),
      [`${FEATURES}/_example.feature`]: exampleFeature,
      [`${FEATURES}/track-debris-field.feature`]: feature({ id: 'track-debris-field', title: 'Track the debris field', epic: 'Tracking' }),
      [`${FEATURES}/ground-station-uplink.feature`]: feature({ id: 'ground-station-uplink', title: 'Ground station uplink status', epic: 'Tracking' }),
      [`${FEATURES}/orbit-decay-alerts.feature`]: feature({ id: 'orbit-decay-alerts', title: 'Orbit decay alerts', epic: 'Alerts', labels: ['visual-change', 'needs-approval'] }),
      [`${FEATURES}/solar-storm-banner.feature`]: feature({ id: 'solar-storm-banner', title: 'Solar storm banner', epic: 'Alerts', labels: ['urgent'] }),
      [`${FEATURES}/tle-import.feature`]: feature({ id: 'tle-import', title: 'Import two-line element sets' }),
      [`${FEATURES}/satellite-pass-calendar.feature`]: feature({ id: 'satellite-pass-calendar', title: 'Satellite pass calendar' }),
      [`${FEATURES}/telemetry-export.feature`]: feature({ id: 'telemetry-export', title: 'Telemetry export', epic: 'Alerts', mergeAfter: 'orbit-decay-alerts' }),
      'AGENT-HUB.md': '# Agent Hub\n\nAgent Hub version: [v2026.12.19](https://github.com/demo/agent-hub/releases/tag/v2026.12.19)\n',
    },
    'release/2026-12-23': {
      // A story merged into the release branch, waiting for the owner's release review.
      [`${FEATURES}/lunar-phase-overlay.feature`]: feature({ id: 'lunar-phase-overlay', title: 'Lunar phase overlay' }),
    },
    'feature/issue-31-eclipse-times': {
      [`${FEATURES}/eclipse-times.feature`]: feature({ id: 'eclipse-times', title: 'Show eclipse times', fromIssue: 31, labels: ['user story'] }),
    },
    'feature/meteor-shower-feed': {
      [`${FEATURES}/meteor-shower-feed.feature`]: feature({ id: 'meteor-shower-feed', title: 'Meteor shower feed' }),
    },
  },
  branches: [
    { name: 'release/2026-12-23', changed: ['src/debris/track.ts', `${FEATURES}/lunar-phase-overlay.feature`] },
    { name: 'feature/ground-station-uplink', changed: ['src/uplink/dish.ts', `${FEATURES}/ground-station-uplink.feature`] },
    { name: 'feature/orbit-decay-alerts', changed: ['src/alerts/decay.ts', 'src/ui/alerts.css'] },
    { name: 'feature/solar-storm-banner', changed: ['src/banner/storm.ts'] },
    { name: 'feature/issue-31-eclipse-times', changed: [STORIES, `${FEATURES}/eclipse-times.feature`] },
    { name: 'feature/meteor-shower-feed', changed: [`${FEATURES}/meteor-shower-feed.feature`] },
  ],
  pulls: [
    {
      number: 14, title: 'Track the debris field', state: 'closed', merged: true, author: 'demo-owner',
      head: 'feature/track-debris-field', base: 'release/2026-12-23', labels: ['user story'],
      created: '2026-12-20T09:00:00Z', updated: '2026-12-22T16:45:00Z', closed: '2026-12-22T16:45:00Z',
      files: ['src/debris/track.ts', `${FEATURES}/track-debris-field.feature`],
    },
    {
      number: 21, title: 'Orbit decay alerts', state: 'open', author: 'demo-owner',
      head: 'feature/orbit-decay-alerts', base: 'release/2026-12-23', labels: ['needs-approval', 'visual-change', 'user story'],
      created: '2026-12-22T11:20:00Z', updated: '2026-12-23T07:10:00Z',
      files: ['src/alerts/decay.ts', 'src/ui/alerts.css'],
      comments: [{ body: hyma(ORBIT, 'feature/orbit-decay-alerts', 'fail', 'Scenario "Alert fires at 100 km" did not pass: the banner never appeared.'), created: '2026-12-23T06:30:00Z' }],
      checks: [{ name: 'Scripts, hooks and JSON' , conclusion: 'success' }, { name: 'Rulebook check', conclusion: 'failure' }],
    },
    {
      number: 22, title: 'Solar storm banner', state: 'open', draft: true, author: 'demo-owner',
      head: 'feature/solar-storm-banner', base: 'release/2026-12-23', labels: ['urgent'],
      created: '2026-12-23T05:00:00Z', updated: '2026-12-23T12:40:00Z',
      files: ['src/banner/storm.ts'],
      comments: [{ body: '**Jesse (Developer)**\nRetry cap reached\n1. Rulebook check failed. 2. Fixed the link. 3. Still failing.', created: '2026-12-23T12:40:00Z' }],
      checks: [{ name: 'Rulebook check', conclusion: 'failure' }],
    },
    {
      number: 25, title: 'Story for #31: Show eclipse times', state: 'open', author: 'demo-owner',
      head: 'feature/issue-31-eclipse-times', base: 'release/2026-12-23', labels: ['needs-approval', 'user story'],
      created: '2026-12-23T06:00:00Z', updated: '2026-12-23T06:00:00Z',
      files: [STORIES, `${FEATURES}/eclipse-times.feature`],
      checks: [{ name: 'Rulebook check', conclusion: 'success' }],
    },
    {
      number: 26, title: 'Release 2026-12-23', state: 'open', draft: true, author: 'demo-owner',
      head: 'release/2026-12-23', base: 'main', labels: ['needs-approval'],
      created: '2026-12-22T17:00:00Z', updated: '2026-12-23T09:00:00Z',
      files: ['src/debris/track.ts', `${FEATURES}/track-debris-field.feature`, `${FEATURES}/lunar-phase-overlay.feature`],
      checks: [{ name: 'Rulebook check', conclusion: 'failure' }],
    },
  ],
  issues: [
    { number: 30, title: 'Which element-set source do we trust?', author: 'demo-owner', labels: ['needs-decision'], created: '2026-12-21T10:00:00Z', updated: '2026-12-21T10:30:00Z' },
    { number: 33, title: 'Pass times are off by a minute', author: 'demo-owner', labels: ['bug'], created: '2026-12-22T08:00:00Z', updated: '2026-12-23T08:00:00Z' },
    { number: 34, title: 'Tidy the story template', author: 'demo-owner', labels: ['process'], created: '2026-12-19T08:00:00Z', updated: '2026-12-19T08:00:00Z' },
  ],
  runs: [
    { id: 9090, name: 'Rulebook check', branch: 'feature/track-debris-field', push: 'first', conclusion: 'failure', created: '2026-12-20T09:10:00Z', updated: '2026-12-20T09:14:00Z' },
    { id: 9091, name: 'Rulebook check', branch: 'feature/track-debris-field', push: 'second', conclusion: 'failure', created: '2026-12-20T13:20:00Z', updated: '2026-12-20T13:25:00Z' },
    { id: 9092, name: 'Rulebook check', branch: 'feature/track-debris-field', conclusion: 'success', created: '2026-12-21T09:30:00Z', updated: '2026-12-21T09:34:00Z' },
    { id: 9093, name: 'Rulebook check', branch: 'feature/solar-storm-banner', push: 'first', conclusion: 'failure', created: '2026-12-23T06:00:00Z', updated: '2026-12-23T06:05:00Z' },
    { id: 9094, name: 'Rulebook check', branch: 'feature/solar-storm-banner', push: 'second', conclusion: 'failure', created: '2026-12-23T09:15:00Z', updated: '2026-12-23T09:20:00Z' },
    { id: 9101, name: 'Rulebook check', branch: 'release/2026-12-23', conclusion: 'failure', created: '2026-12-23T08:55:00Z', updated: '2026-12-23T09:01:00Z' },
    { id: 9102, name: 'Scripts, hooks and JSON', branch: 'release/2026-12-23', conclusion: 'success', created: '2026-12-23T08:55:00Z', updated: '2026-12-23T08:58:00Z' },
    { id: 9103, name: 'Rulebook check', branch: 'main', conclusion: 'success', created: '2026-12-22T17:00:00Z', updated: '2026-12-22T17:04:00Z' },
    { id: 9104, name: 'Rulebook check', branch: 'feature/solar-storm-banner', conclusion: 'failure', created: '2026-12-23T12:30:00Z', updated: '2026-12-23T12:36:00Z' },
  ],
  tags: [],
};

// ---------------------------------------------------------------- weather-loom

const LOOM = 'demo/weather-loom';
const weatherLoom: FixtureRepo = {
  fullName: LOOM,
  defaultBranch: 'main',
  files: {
    main: {
      [STORIES]: storiesMd('weather-loom', [
        { title: 'Storm front map', epic: 'Mapping', id: 'storm-front-map', status: 'Backlog' },
        { title: 'Cloud seeding simulator', id: 'cloud-seeding-sim' },
        { title: 'Rain radar overlay', epic: 'Mapping', id: 'rain-radar' },
        { title: 'Wind shear model', id: 'wind-shear-model' },
        { title: 'Pressure map', epic: 'Mapping', id: 'legacy-pressure-map', status: 'In progress' },
        { title: 'Hurricane hall of fame', id: 'ghost-story' },
      ]),
      [`${FEATURES}/storm-front-map.feature`]: feature({ id: 'storm-front-map', title: 'Storm front map', epic: 'Mapping' }),
      [`${FEATURES}/cloud-seeding-sim.feature`]: feature({ id: 'cloud-seeding-sim', title: 'Cloud seeding simulator', labels: ['sensitive-change'] }),
      [`${FEATURES}/rain-radar.feature`]: feature({ id: 'rain-radar', title: 'Rain radar overlay', epic: 'Mapping' }),
      [`${FEATURES}/wind-shear-model.feature`]: feature({ id: 'wind-shear-model', title: 'Wind shear model' }),
      [`${FEATURES}/legacy-pressure-map.feature`]: feature({ id: 'legacy-pressure-map', title: 'Pressure map', epic: 'Mapping' }),
      // ghost-story.feature is listed in stories.md but exists nowhere: the app must say so, not guess.
      'AGENT-HUB.md': '# Agent Hub\n\nAgent Hub version: [v2026.12.17d](https://github.com/demo/agent-hub/releases/tag/v2026.12.17d)\n',
    },
  },
  branches: [
    { name: 'release/2026-12-22', changed: [] },
    { name: 'feature/storm-front-map', changed: ['src/map/storm.ts'] },
    { name: 'feature/rain-radar', changed: ['src/radar/overlay.ts'] },
    { name: 'feature/wind-shear-model', changed: ['src/wind/shear.ts'] },
    { name: 'agent-hub/update-v2026.12.19', changed: ['AGENT-HUB.md'] },
  ],
  pulls: [
    {
      number: 8, title: 'Storm front map', state: 'open', author: 'demo-owner',
      head: 'feature/storm-front-map', base: 'release/2026-12-22', labels: ['user story'],
      created: '2026-12-22T13:00:00Z', updated: '2026-12-22T15:00:00Z',
      files: ['src/map/storm.ts'],
      comments: [{ body: hyma(LOOM, 'feature/storm-front-map', 'pass', 'All scenarios passed.'), created: '2026-12-22T14:30:00Z' }],
      checks: [{ name: 'CI', conclusion: 'success' }],
    },
    {
      number: 4, title: 'Rain radar overlay', state: 'closed', author: 'demo-owner',
      head: 'feature/rain-radar', base: 'release/2026-12-22', labels: ['user story'],
      created: '2026-12-18T09:00:00Z', updated: '2026-12-19T10:00:00Z', closed: '2026-12-19T10:00:00Z',
      files: ['src/radar/overlay.ts'],
    },
    {
      number: 6, title: 'Wind shear model', state: 'closed', merged: true, author: 'demo-owner',
      head: 'feature/wind-shear-model', base: 'experiment/sandbox', labels: [],
      created: '2026-12-19T09:00:00Z', updated: '2026-12-20T10:00:00Z', closed: '2026-12-20T10:00:00Z',
      files: ['src/wind/shear.ts'],
    },
    {
      number: 9, title: 'Update Agent Hub to v2026.12.19', state: 'open', author: 'demo-owner',
      head: 'agent-hub/update-v2026.12.19', base: 'main', labels: [],
      created: '2026-12-20T06:00:00Z', updated: '2026-12-20T06:00:00Z',
      files: ['AGENT-HUB.md'],
      checks: [{ name: 'CI', conclusion: 'success' }],
    },
  ],
  issues: [],
  runs: [{ id: 7001, name: 'CI', branch: 'main', conclusion: 'success', created: '2026-12-22T15:00:00Z', updated: '2026-12-22T15:05:00Z' }],
  tags: [],
};

// ---------------------------------------------------------------- clean-slate

const cleanSlate: FixtureRepo = {
  fullName: 'demo/clean-slate',
  defaultBranch: 'main',
  files: {
    main: {
      [STORIES]: storiesMd('clean-slate', [{ title: 'First light', id: 'first-light' }]),
      [`${FEATURES}/first-light.feature`]: feature({ id: 'first-light', title: 'First light' }),
    },
  },
  branches: [],
  pulls: [
    {
      number: 1, title: 'First light', state: 'closed', merged: true, author: 'demo-owner',
      head: 'feature/first-light', base: 'main', labels: ['user story'],
      created: '2026-12-10T09:00:00Z', updated: '2026-12-11T10:00:00Z', closed: '2026-12-11T10:00:00Z',
      files: ['src/index.ts'],
    },
  ],
  issues: [],
  runs: [{ id: 5001, name: 'CI', branch: 'main', conclusion: 'success', created: '2026-12-11T10:00:00Z', updated: '2026-12-11T10:03:00Z' }],
  tags: [],
};

// ---------------------------------------------------------------- agent-hub (the hub)

const agent = (name: string, role: string, model: string, note?: string) =>
  `---\nmodel: ${model}\n${note ? `model_note: '${note}'\n` : ''}---\n# ${role}\nName: ${name}\n\n## Purpose\n\n## Rules\n\n## Lessons\n\n## Changelog\n`;

const hub: FixtureRepo = {
  fullName: 'demo/agent-hub',
  defaultBranch: 'main',
  files: {
    main: {
      [STORIES]: storiesMd('agent-hub', [
        { title: 'Adopt Agent Hub in one run', id: 'adopt-in-one-run' },
        { title: 'Dashboard feed', id: 'dashboard-feed' },
      ]),
      [`${FEATURES}/adopt-in-one-run.feature`]: feature({ id: 'adopt-in-one-run', title: 'Adopt Agent Hub in one run' }),
      [`${FEATURES}/dashboard-feed.feature`]: feature({ id: 'dashboard-feed', title: 'Dashboard feed' }),
      'agents/solution-architect.md': agent('Okufre', 'Solution Architect', 'opus'),
      'agents/project-manager.md': agent('Dan', 'Project Manager', 'sonnet'),
      'agents/developer.md': agent('Jesse', 'Developer', 'sonnet', 'Opus only on a story marked "# Hard: yes"'),
      'agents/design.md': agent('Marie', 'Design', 'sonnet'),
      'agents/qa.md': agent('Hyma', 'QA', 'sonnet'),
      'agents/release-manager.md': agent('Justin', 'Release Manager', 'haiku', 'Sonnet only to write a rollback summary'),
      'priorities.md': [
        '# Priorities', '', 'Updated: 2026-12-19. If this date is more than a month old, ask me whether it is still current.', '', 'Other repos: ready', '',
        '1. **Orbit Watch** (`orbit-watch`): ship the decay alerts. In this order:',
        '   1. Fix the failing Rulebook check.',
        '   2. Merge the alerts.',
        '2. **Weather Loom**: move it to the newest [Agent Hub](https://github.com/demo/agent-hub).',
        '3. **Everything else** fits around those.', '',
      ].join('\n'),
      '.github/agent-hub-repos.json': JSON.stringify({ repos: ['demo/orbit-watch', 'demo/weather-loom'], joined: { 'demo/orbit-watch': { version: 'v2026.12.17d', date: '2026-12-17' } } }),
    },
  },
  branches: [],
  pulls: [
    {
      number: 3, title: 'Adopt Agent Hub in one run', state: 'closed', merged: true, author: 'demo-owner',
      head: 'feature/adopt-in-one-run', base: 'main', labels: ['user story'],
      created: '2026-12-17T09:00:00Z', updated: '2026-12-17T12:00:00Z', closed: '2026-12-17T12:00:00Z',
      files: ['scripts/adopt.sh', `${FEATURES}/adopt-in-one-run.feature`],
    },
  ],
  issues: [],
  runs: [{ id: 3001, name: 'Rulebook check', branch: 'main', conclusion: 'success', created: '2026-12-19T10:00:00Z', updated: '2026-12-19T10:04:00Z' }],
  tags: ['v2026.12.17d', 'v2026.12.19'],
};

export function demoWorld(): FixtureWorld {
  return { repos: structuredClone([hub, orbitWatch, weatherLoom, cleanSlate]) };
}
