import { useEffect, useRef, useState, type RefObject } from 'react';
import { repoName } from './format';

interface Drag {
  id: string;
  /** Its place among the other rows, if dropped now. */
  to: number;
}

const moved = (ids: string[], { id, to }: Drag) => {
  const others = ids.filter((x) => x !== id);
  return [...others.slice(0, to), id, ...others.slice(to)];
};

/**
 * Puts a list's rows in the owner's order: drag a row by its grip, or press up or down on the grip.
 * It follows the pointer itself. The browser's own drag and drop doesn't work in the Windows app, where Tauri keeps it for dropped files.
 * `list` holds one element per id, in the order of `ids`.
 */
export function useReorder(ids: string[], onOrder: (ids: string[]) => void): { list: RefObject<HTMLUListElement | null>; row: (id: string) => string; grip: (id: string) => React.ReactNode } {
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** Where the rows were when the drag began. The gap moves them, and must not move the places to land. */
  const start = useRef<{ boxes: DOMRect[]; top: number }>({ boxes: [], top: 0 });

  const dragging = drag?.id;
  useEffect(() => {
    if (!dragging) return;
    const cancel = (e: KeyboardEvent) => e.key === 'Escape' && setDrag(null);
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [dragging]);

  /** Where the list's content starts in the window. It changes when the list scrolls, and when the page does. */
  const topNow = () => (list.current ? list.current.getBoundingClientRect().top - list.current.scrollTop : 0);

  /** How many of the other rows the pointer is past. In a narrow window the monitors stand side by side, so a row can also be passed sideways. */
  const placeAt = (id: string, x: number, clientY: number) => {
    const { boxes, top } = start.current;
    const y = clientY + top - topNow();
    const sideBySide = boxes.some((b, i) => i > 0 && b.top === boxes[i - 1]!.top);
    return boxes.filter((b, i) => ids[i] !== id && (sideBySide ? y > b.bottom || (y > b.top && x > b.left + b.width / 2) : y > b.top + b.height / 2)).length;
  };

  const others = ids.filter((x) => x !== drag?.id);
  const stays = !drag || drag.to === ids.indexOf(drag.id);
  return {
    list,
    row: (id) => {
      if (id === dragging) return 'dragging';
      if (stays) return '';
      return id === others[drag.to] ? 'gap-before' : drag.to === others.length && id === others.at(-1) ? 'gap-after' : '';
    },
    grip: (id) => (
      <button
        type="button"
        className="grip"
        aria-label={`Move ${repoName(id)}`}
        title="Drag to reorder, or press up or down"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = { boxes: [...(list.current?.children ?? [])].map((c) => c.getBoundingClientRect()), top: topNow() };
          setDrag({ id, to: ids.indexOf(id) });
        }}
        onPointerMove={(e) => {
          if (dragging !== id) return;
          const to = placeAt(id, e.clientX, e.clientY);
          if (to !== drag!.to) setDrag({ id, to });
        }}
        onPointerUp={() => {
          if (dragging !== id) return;
          if (!stays) onOrder(moved(ids, drag!));
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
          if (!step) return;
          e.preventDefault();
          const to = ids.indexOf(id) + step;
          if (to < 0 || to >= ids.length) return;
          const button = e.currentTarget;
          onOrder(moved(ids, { id, to }));
          requestAnimationFrame(() => button.focus()); // moving a row in the page can drop its focus
        }}
      >
        <svg viewBox="0 0 8 14" aria-hidden="true"><path d="M2 2h.01M6 2h.01M2 7h.01M6 7h.01M2 12h.01M6 12h.01" /></svg>
      </button>
    ),
  };
}
