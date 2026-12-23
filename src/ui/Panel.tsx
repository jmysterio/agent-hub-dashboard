import { useId, type ReactNode } from 'react';

interface PanelProps {
  title: string;
  meta?: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
  className?: string;
}

/** A bento panel: a header plate with a toggle, and a body that is hidden when collapsed. */
export function Panel({ title, meta, expanded, onToggle, children, className = '' }: PanelProps) {
  const bodyId = useId();
  return (
    <section className={`panel ${expanded ? 'is-expanded' : 'is-collapsed'} ${className}`} aria-label={title}>
      <header className="plate">
        <span>{title}</span>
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
