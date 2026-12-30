import type { PrioritiesBox, PriorityItem } from '../core/agenthub/priorities';
import { ExtLink } from './links';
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

/** A paragraph has no marker, so it takes the full width. A priority named by a heading stands above what's under it. */
function List({ items }: { items: PriorityItem[] }) {
  return (
    <ol role="list">
      {items.map((item, i) => (item.heading ? (
        <li key={i} className="named"><h3><span className="n">{item.label}</span><span><Words text={item.text} /></span></h3>{item.items.length > 0 && <List items={item.items} />}</li>
      ) : item.label ? (
        <li key={i}><span className="n">{item.label}</span><div><Words text={item.text} />{item.items.length > 0 && <List items={item.items} />}</div></li>
      ) : (
        <li key={i} className="para"><Words text={item.text} /></li>
      )))}
    </ol>
  );
}

/** The list in Agent Hub's priorities.md, for either look, with the way to edit it on GitHub. */
export function PriorityList({ priorities: p, edit, className = '' }: { priorities: PrioritiesBox; edit: string | null; className?: string }) {
  return (
    <>
      {edit && <p className="edit"><ExtLink href={edit} opens="the edit page">Edit on GitHub</ExtLink></p>}
      {p.state === 'ok'
        ? <div className={`priorities ${className}`} tabIndex={0} role="group" aria-label="Priorities list"><List items={p.items} /></div>
        : <p className="empty">{WHY_NOT[p.state]}</p>}
    </>
  );
}

export function PrioritiesPanel({ priorities, edit, expanded, onToggle }: { priorities: PrioritiesBox; edit: string | null; expanded: boolean; onToggle: () => void }) {
  return (
    <Panel id="priorities" title="Priorities" className="wide" expanded={expanded} onToggle={onToggle} meta={priorities.updated && `Updated ${priorities.updated}`}>
      <PriorityList priorities={priorities} edit={edit} className="scroll" />
    </Panel>
  );
}
