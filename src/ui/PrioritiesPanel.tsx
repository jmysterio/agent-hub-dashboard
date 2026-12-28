import type { PrioritiesBox, PriorityItem } from '../core/agenthub/priorities';
import { Panel } from './Panel';

const WHY_NOT: Record<Exclude<PrioritiesBox['state'], 'ok'>, string> = {
  'no-hub': 'The priorities come from your agent-hub repository, and it is not being watched here.',
  'not-read': 'Not read yet. The priorities show after the next good sync of agent-hub.',
  'no-list': 'There is no list in agent-hub’s priorities.md right now.',
};

/** Bold stays bold. Code and links read as plain words: this box is for reading only. */
function Words({ text }: { text: string }) {
  const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/`([^`]+)`/g, '$1');
  return <>{text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <b key={i}>{plain(part)}</b> : plain(part)))}</>;
}

function List({ items }: { items: PriorityItem[] }) {
  return (
    <ol role="list">
      {items.map((item, i) => (
        <li key={i}><span className="n">{item.label}</span><div><Words text={item.text} />{item.items.length > 0 && <List items={item.items} />}</div></li>
      ))}
    </ol>
  );
}

/** The list in Agent Hub's priorities.md, for either look. */
export function PriorityList({ priorities: p, className = '' }: { priorities: PrioritiesBox; className?: string }) {
  if (p.state !== 'ok') return <p className="empty">{WHY_NOT[p.state]}</p>;
  return <div className={`priorities ${className}`} tabIndex={0} role="group" aria-label="Priorities list"><List items={p.items} /></div>;
}

export function PrioritiesPanel({ priorities, expanded, onToggle }: { priorities: PrioritiesBox; expanded: boolean; onToggle: () => void }) {
  return (
    <Panel id="priorities" title="Priorities" className="wide" expanded={expanded} onToggle={onToggle} meta={priorities.updated && `Updated ${priorities.updated}`}>
      <PriorityList priorities={priorities} className="scroll" />
    </Panel>
  );
}
