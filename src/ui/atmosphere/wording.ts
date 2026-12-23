import type { AttentionKind, AttentionThing } from '../../core/attention';
import type { PullRequest } from '../../core/model';
import type { Tone } from './canvas';

const SHORT: Record<AttentionKind, string> = {
  'release-approval': 'waiting for your merge',
  approval: 'needs your approval',
  decision: 'needs your decision',
  'retry-cap': 'hit its retry cap',
  'qa-failed': 'QA failed',
  'ci-failed': 'checks failing',
  'unclear-story': 'evidence unclear',
};

/** One reason keeps its full sentence. Several become one short line. */
export function reasonLine(t: AttentionThing): string {
  if (t.items.length === 1) return t.items[0]!.reason;
  const text = [...new Set(t.items.map((i) => SHORT[i.kind]))].join(', ');
  return `${text[0]!.toUpperCase()}${text.slice(1)}.`;
}

export type Tint = 'gold' | 'leaf' | 'hot' | 'rose' | 'mist';

/** Text colour by what kind of trouble it is. The words say it too. */
export function tintOf(t: AttentionThing): Tint {
  if (t.kind === 'release-approval') return 'gold';
  if (t.items.some((i) => i.kind === 'retry-cap' || i.kind === 'qa-failed' || i.kind === 'ci-failed')) return 'hot';
  return t.kind === 'decision' ? 'rose' : t.kind === 'approval' ? 'leaf' : 'mist';
}

export function pullTone(p: PullRequest): Tone {
  if (p.ciState === 'failing' || p.qaState === 'fail' || p.retryCap || p.reviewState === 'changes-requested') return 'hot';
  return p.ciState === 'passing' && !p.draft && p.kind !== 'release' && !p.labels.includes('needs-approval') ? 'done' : 'norm';
}
