export interface PriorityItem {
  /** The marker as the file has it: "1.", "2)", or a bullet. */
  label: string;
  /** Markdown, as written. Lines that were wrapped in the file are joined. */
  text: string;
  items: PriorityItem[];
}

export interface Priorities {
  /** The date on the file's `Updated:` line. */
  updated: string | null;
  items: PriorityItem[];
}

/** What the priorities box shows. Anything but `ok` has no list, and says why. */
export interface PrioritiesBox extends Priorities {
  state: 'ok' | 'no-hub' | 'not-read' | 'no-list';
}

const ITEM = /^(\s*)(\d+[.)]|[-*+])\s+(.*)$/;

/** Reads Agent Hub's priorities.md: its date and its list, nested as in the file. Headings and paragraphs around the list are left out. */
export function parsePriorities(markdown: string): Priorities {
  const items: PriorityItem[] = [];
  /** The items the next line could belong to, outermost first. */
  let open: { indent: number; item: PriorityItem }[] = [];
  let afterBlank = false;
  for (const line of markdown.split(/\r?\n/)) {
    const text = line.trim();
    const m = ITEM.exec(line);
    if (m) {
      const indent = m[1]!.length;
      open = open.filter((o) => o.indent < indent);
      const item: PriorityItem = { label: /\d/.test(m[2]!) ? m[2]! : '•', text: m[3]!.trim(), items: [] };
      (open.at(-1)?.item.items ?? items).push(item);
      open.push({ indent, item });
    } else if (text && open.length) {
      // A wrapped line. After a blank line, only an indented one still belongs to the list.
      if (afterBlank && !/^\s/.test(line) || /^#/.test(line)) open = [];
      else open.at(-1)!.item.text += ` ${text}`;
    }
    afterBlank = !text;
  }
  return { updated: /^\W*Updated:\W*(\d{4}-\d{2}-\d{2})/im.exec(markdown)?.[1] ?? null, items };
}

/** `stored` is the file's text, '' when the hub has no such file, or null when it has not been read yet. */
export function prioritiesBox(hasHub: boolean, stored: string | null): PrioritiesBox {
  const none = { updated: null, items: [] };
  if (!hasHub) return { state: 'no-hub', ...none };
  if (stored === null) return { state: 'not-read', ...none };
  const read = parsePriorities(stored);
  return { state: read.items.length ? 'ok' : 'no-list', ...read };
}
