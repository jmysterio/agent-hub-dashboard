import { useId, type ReactNode } from 'react';

interface PanelProps {
  /** Stable key for tests and for the saved expanded state. */
  id: string;
  title: string;
  /** Large number beside the title, like the attention count. */
  count?: ReactNode;
  meta?: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
  className?: string;
}

/** A bento panel: a header plate with a toggle, and a body that is hidden when collapsed. Several can stay open at once. */
export function Panel({ id, title, count, meta, expanded, onToggle, children, className = '' }: PanelProps) {
  const bodyId = useId();
  return (
    <section className={`panel ${expanded ? 'is-expanded' : 'is-collapsed'} ${className}`} aria-label={title} data-panel={id}>
      <header className="plate">
        <h2>{title}</h2>
        {count}
        <span className="meta">{meta}</span>
        <button type="button" aria-expanded={expanded} aria-controls={bodyId} onClick={onToggle}>
          {expanded ? 'Collapse' : 'Expand'}
        </button>
      </header>
      <div id={bodyId} className="panel-body" hidden={!expanded}>
        {children}
      </div>
    </section>
  );
}
