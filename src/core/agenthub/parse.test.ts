import { describe, expect, it } from 'vitest';
import { compareVersions, hasRetryCapComment, latestVersion, parseAdopters, parseAgentFile, parseAgentHubPin, parseFeatureFile, parseQaState, parseStoriesTable } from './parse';

const sha = 'a'.repeat(40);
const other = 'b'.repeat(40);

describe('parseStoriesTable', () => {
  const md = `# Stories: demo

Intro text.

| Story | Epic | File | Status | Updated |
|---|---|---|---|---|
| Track debris | Orbit | docs/requirements/features/track-debris.feature | Done | 2026-12-16 |
| Pass calendar | none | docs/requirements/features/pass-calendar.feature | Backlog | 2026-12-17 |
| No status | none | docs/requirements/features/no-status.feature |  |  |
`;
  it('reads rows, treats epic "none" as no epic and keeps empty status as null', () => {
    const rows = parseStoriesTable(md);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({ story: 'Track debris', epic: 'Orbit', file: 'docs/requirements/features/track-debris.feature', status: 'Done', updated: '2026-12-16' });
    expect(rows[1]!.epic).toBeNull();
    expect(rows[2]!.status).toBeNull();
  });
  it('returns nothing for a file with no table', () => expect(parseStoriesTable('# nothing here')).toEqual([]));
  it('skips rows that name no file', () => expect(parseStoriesTable('| Story | Epic | File | Status | Updated |\n|---|---|---|---|---|\n| x | none |  | Done | |')).toEqual([]));
});

describe('parseFeatureFile', () => {
  it('reads headers and title', () => {
    const f = parseFeatureFile(`# Status: Ready to build
# Epic: Orbit
# Labels: visual-change, needs-approval
# Branch: feature/decay-alerts off the open release branch
# Merge after: #12, orbit-decay-alerts
# From issue: #31
# Design first: yes

Feature: Orbit decay alerts
  Scenario: x
`);
    expect(f.title).toBe('Orbit decay alerts');
    expect(f.epic).toBe('Orbit');
    expect(f.labels).toEqual(['visual-change', 'needs-approval']);
    expect(f.branch).toBe('feature/decay-alerts');
    expect(f.mergeAfterPrs).toEqual([12]);
    expect(f.mergeAfterStories).toEqual(['orbit-decay-alerts']);
    expect(f.fromIssue).toBe(31);
    expect(f.designFirst).toBe(true);
  });
  it('treats placeholders and "none" as empty', () => {
    const f = parseFeatureFile('# Branch: <feature/short-name>\n# Epic: none\n# Labels: none\n# Merge after: none\nFeature: X');
    expect(f.branch).toBeNull();
    expect(f.epic).toBeNull();
    expect(f.labels).toEqual([]);
    expect(f.mergeAfterStories).toEqual([]);
  });
  it('does not mistake scenario comments for headers', () => {
    const f = parseFeatureFile('Feature: X\n  # Status: not a header\n');
    expect(f.status).toBeNull();
  });
});

describe('parseAgentFile', () => {
  it('reads front matter, role, name and sections', () => {
    const a = parseAgentFile('developer.md', `---\nmodel: sonnet\nmodel_note: 'Opus only on hard stories'\n---\n# Developer\nName: Jesse\n\n## Purpose\n\n## Rules\n`);
    expect(a).toEqual({ fileName: 'developer.md', name: 'Jesse', role: 'Developer', model: 'sonnet', modelNote: 'Opus only on hard stories', sections: ['Purpose', 'Rules'] });
  });
  it('tolerates a file with no front matter', () => expect(parseAgentFile('x.md', '# Role\n').model).toBeNull());
});

describe('Agent Hub versions', () => {
  it('reads the pinned version from a linked or plain line', () => {
    expect(parseAgentHubPin('Agent Hub version: [v2026.12.19](https://example.test/x)')).toBe('v2026.12.19');
    expect(parseAgentHubPin('Agent Hub version: v2026.12.17d')).toBe('v2026.12.17d');
    expect(parseAgentHubPin('nothing')).toBeNull();
  });
  it('orders dated tags with letter suffixes', () => {
    expect(compareVersions('v2026.12.17d', 'v2026.12.19')).toBe(-1);
    expect(compareVersions('v2026.12.19', 'v2026.12.19b')).toBe(-1);
    expect(compareVersions('v2026.12.19b', 'v2026.12.19')).toBe(1);
    expect(compareVersions('v2026.12.19', 'v2026.12.19')).toBe(0);
    expect(compareVersions('latest', 'v2026.12.19')).toBeNull();
    expect(latestVersion(['v2026.12.17d', 'v2026.12.19', 'v2026.12.19b', 'nightly'])).toBe('v2026.12.19b');
    expect(latestVersion(['nightly'])).toBeNull();
  });
  it('reads the adopter manifest and rejects garbage', () => {
    expect(parseAdopters('{"repos":["Demo/Orbit-Watch"],"joined":{}}')!.repos).toEqual(['demo/orbit-watch']);
    expect(parseAdopters('not json')).toBeNull();
    expect(parseAdopters('{"repos":"nope"}')).toBeNull();
  });
});

describe('QA and retry cap comments', () => {
  const c = (body: string, created_at = '2026-12-22T10:00:00Z') => ({ body, created_at });
  it('uses the newest QA result', () => {
    expect(parseQaState([c(`**Hyma (QA)**\nQA result: fail\n${sha}`, '2026-12-22T09:00:00Z'), c(`**Hyma (QA)**\nQA result: pass\n${sha}`)], sha)).toBe('pass');
    expect(parseQaState([c(`**Hyma (QA)**\nQA result: pass\n${sha}`, '2026-12-22T09:00:00Z'), c(`**Hyma (QA)**\nQA result: fail\n${sha}`)], sha)).toBe('fail');
  });
  it('calls a pass on an older commit stale', () => expect(parseQaState([c(`**Hyma (QA)**\nQA result: pass\n${other}`)], sha)).toBe('stale'));
  it('ignores comments not signed as Hyma', () => expect(parseQaState([c(`QA result: pass\n${sha}`)], sha)).toBe('none'));
  it('finds the retry cap comment only from Jesse', () => {
    expect(hasRetryCapComment([{ body: '**Jesse (Developer)**\nRetry cap reached' }])).toBe(true);
    expect(hasRetryCapComment([{ body: 'Retry cap reached' }])).toBe(false);
  });
});
