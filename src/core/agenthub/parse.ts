/** Parsers for Agent Hub's markdown conventions. Pure text in, plain objects out. */

export interface StoryRow {
  story: string;
  epic: string | null;
  file: string;
  status: string | null;
  updated: string | null;
}

/** Reads the table in docs/requirements/stories.md (columns: Story, Epic, File, Status, Updated). */
export function parseStoriesTable(markdown: string): StoryRow[] {
  const rows: StoryRow[] = [];
  let header: string[] | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (!header) {
      if (cells.some((c) => c.toLowerCase() === 'story') && cells.some((c) => c.toLowerCase() === 'file')) header = cells.map((c) => c.toLowerCase());
      continue;
    }
    if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
    const at = (name: string) => cells[header!.indexOf(name)]?.trim() || null;
    const file = at('file');
    const story = at('story');
    if (!file || !story) continue;
    const epic = at('epic');
    rows.push({ story, epic: epic && epic.toLowerCase() !== 'none' ? epic : null, file: file.replace(/`/g, ''), status: at('status'), updated: at('updated') });
  }
  return rows;
}

export interface FeatureHeader {
  title: string | null;
  headers: Record<string, string>;
  status: string | null;
  epic: string | null;
  labels: string[];
  branch: string | null;
  /** Story ids named after "# Merge after:". */
  mergeAfterStories: string[];
  /** Pull request numbers named after "# Merge after:". */
  mergeAfterPrs: number[];
  fromIssue: number | null;
  designFirst: boolean;
  hard: boolean;
}

const isPlaceholder = (v: string) => /^<.*>/.test(v.trim());

/** Reads the `# Key: value` header lines and the `Feature:` title of a story file. */
export function parseFeatureFile(text: string): FeatureHeader {
  const headers: Record<string, string> = {};
  let title: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    const h = /^#\s*([^:#]+?)\s*:\s*(.*)$/.exec(line);
    if (h) {
      const key = h[1]!.toLowerCase();
      if (!(key in headers)) headers[key] = h[2]!.trim();
      continue;
    }
    const f = /^\s*Feature:\s*(.+)$/.exec(line);
    if (f) {
      title = f[1]!.trim();
      break;
    }
  }
  const value = (key: string) => {
    const v = headers[key];
    return v && !isPlaceholder(v) ? v : null;
  };
  const labels = (value('labels') ?? '')
    .split(/[,\s]+/)
    .map((l) => l.replace(/`/g, '').trim())
    .filter((l) => l && l.toLowerCase() !== 'none');
  const branchRaw = value('branch');
  const branch = branchRaw ? (/^[\w./-]+/.exec(branchRaw.replace(/`/g, ''))?.[0] ?? null) : null;
  const mergeAfter = value('merge after') ?? '';
  const mergeAfterPrs = [...mergeAfter.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
  const mergeAfterStories = mergeAfter
    .replace(/#\d+/g, '')
    .split(/[,;]+/)
    .map((s) => s.replace(/`/g, '').trim())
    .filter((s) => /^[a-z0-9][a-z0-9-]*$/i.test(s) && s.toLowerCase() !== 'none');
  const fromIssue = /#(\d+)/.exec(value('from issue') ?? '')?.[1];
  const statusLine = headers['status'] ?? null;
  return {
    title,
    headers,
    status: statusLine,
    epic: value('epic') && value('epic')!.toLowerCase() !== 'none' ? value('epic') : null,
    labels,
    branch,
    mergeAfterStories,
    mergeAfterPrs,
    fromIssue: fromIssue ? Number(fromIssue) : null,
    designFirst: /^yes/i.test(headers['design first'] ?? ''),
    hard: /^yes/i.test(headers['hard'] ?? ''),
  };
}

export interface AgentDefinition {
  fileName: string;
  name: string | null;
  role: string | null;
  model: string | null;
  modelNote: string | null;
  sections: string[];
}

/** Reads an agents/*.md file: front matter (model, model_note), the H1 role, the `Name:` line, and H2 section titles. */
export function parseAgentFile(fileName: string, markdown: string): AgentDefinition {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  const front: Record<string, string> = {};
  for (const line of (fm?.[1] ?? '').split(/\r?\n/)) {
    const m = /^([\w-]+):\s*(.*)$/.exec(line);
    if (m) front[m[1]!] = m[2]!.trim().replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1');
  }
  const body = fm ? markdown.slice(fm[0].length) : markdown;
  return {
    fileName,
    name: /^Name:\s*(.+)$/m.exec(body)?.[1]?.trim() ?? null,
    role: /^#\s+(.+)$/m.exec(body)?.[1]?.trim() ?? null,
    model: front['model'] ?? null,
    modelNote: front['model_note'] ?? null,
    sections: [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1]!.trim()),
  };
}

/** The Agent Hub version a repo pins, from the `Agent Hub version:` line of its AGENT-HUB.md. */
export function parseAgentHubPin(markdown: string): string | null {
  return /Agent Hub version:\s*\[?(v[\w.-]+)\]?/i.exec(markdown)?.[1] ?? null;
}

export interface Adopters {
  repos: string[];
  joined: Record<string, { version: string; date: string }>;
}

/** Reads `.github/agent-hub-repos.json` from the hub: the repos it considers adopters. */
export function parseAdopters(json: string): Adopters | null {
  try {
    const v = JSON.parse(json) as { repos?: unknown; joined?: unknown };
    if (!Array.isArray(v.repos)) return null;
    return { repos: v.repos.filter((r): r is string => typeof r === 'string').map((r) => r.toLowerCase()), joined: (v.joined ?? {}) as Adopters['joined'] };
  } catch {
    return null;
  }
}

const VERSION = /^v(\d{4})\.(\d{2})\.(\d{2})([a-z]*)$/;

/** Agent Hub tags look like v2026.12.19 or v2026.12.19b. Returns null for anything else. */
export function versionKey(tag: string): string | null {
  const m = VERSION.exec(tag);
  return m ? `${m[1]}${m[2]}${m[3]}${m[4]!.padEnd(3, ' ')}` : null;
}

export function compareVersions(a: string, b: string): number | null {
  const ka = versionKey(a);
  const kb = versionKey(b);
  if (ka === null || kb === null) return null;
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

export function latestVersion(tags: string[]): string | null {
  const valid = tags.filter((t) => versionKey(t) !== null).sort((a, b) => compareVersions(a, b)!);
  return valid.length ? valid[valid.length - 1]! : null;
}

export type QaState = 'pass' | 'fail' | 'stale' | 'none';

/** Hyma's newest `QA result:` comment wins. A pass that names an older commit than the PR head is stale. */
export function parseQaState(comments: { body: string; created_at: string }[], headSha: string): QaState {
  const qa = comments
    .filter((c) => /^\s*\*\*Hyma \(QA\)\*\*/.test(c.body) && /QA result:\s*(pass|fail)/i.test(c.body))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const last = qa[qa.length - 1];
  if (!last) return 'none';
  const result = /QA result:\s*(pass|fail)/i.exec(last.body)![1]!.toLowerCase();
  if (result === 'fail') return 'fail';
  const sha = /\b([0-9a-f]{40})\b/.exec(last.body)?.[1];
  return sha && sha !== headSha ? 'stale' : 'pass';
}

/** Jesse's `Retry cap reached` comment means the build stopped after repeated failures. */
export function hasRetryCapComment(comments: { body: string }[]): boolean {
  return comments.some((c) => /^\s*\*\*Jesse \(Developer\)\*\*/.test(c.body) && /Retry cap reached/i.test(c.body));
}
