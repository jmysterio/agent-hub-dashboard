export interface PriorityItem {
  /** The marker as the file has it: "1.", "2)", or a bullet. Empty for a paragraph. */
  label: string;
  /** Markdown, as written. Lines that were wrapped in the file are joined. */
  text: string;
  items: PriorityItem[];
  /** True for a priority the file names in a heading. What sits under that heading is in `items`, in order. */
  heading?: true;
}

export interface Priorities {
  /** The date on the file's `Updated:` or `Last updated:` line. */
  updated: string | null;
  items: PriorityItem[];
}

/** What the priorities box shows. Anything but `ok` has no list, and says why. */
export interface PrioritiesBox extends Priorities {
  state: 'ok' | 'no-hub' | 'not-read' | 'no-list';
}

const ITEM = /^(\s*)(\d+[.)]|[-*+])\s+(.*)$/;

/** A numbered heading, like "### 1. Agent Hub". */
const NAMED = /^#{1,6}\s+(\d+[.)])\s+(.+?)(?:\s+#+)?\s*$/;
const RULE = /^(?:-{3,}|\*{3,}|_{3,})$/;

/**
 * Reads Agent Hub's priorities.md: its date and its priorities, nested as in the file.
 * When headings name the priorities, each one has the paragraphs and lists under it, up to the next heading, and other sections are left out.
 * Without such headings the priorities are the file's list, and the paragraphs around it are left out.
 */
export function parsePriorities(markdown: string): Priorities {
  const rows = markdown.split(/\r?\n/);
  const named = rows.some((line) => NAMED.test(line));
  const items: PriorityItem[] = [];
  /** Where the next list or paragraph goes. Null in a section that isn't a priority. */
  let into: PriorityItem[] | null = named ? null : items;
  /** The items the next line could belong to, outermost first. */
  let open: { indent: number; item: PriorityItem }[] = [];
  let afterBlank = false;
  for (const line of rows) {
    const text = line.trim();
    const m = ITEM.exec(line);
    if (/^#{1,6}\s/.test(line)) {
      open = [];
      if (named) {
        const name = NAMED.exec(line);
        into = name ? [] : null;
        if (name) items.push({ label: name[1]!, text: name[2]!, items: into!, heading: true });
      }
    } else if (RULE.test(text)) {
      open = [];
    } else if (m && into) {
      const indent = m[1]!.length;
      open = open.filter((o) => o.indent < indent && o.item.label);
      const item: PriorityItem = { label: /\d/.test(m[2]!) ? m[2]! : '•', text: m[3]!.trim(), items: [] };
      (open.at(-1)?.item.items ?? into).push(item);
      open.push({ indent, item });
    } else if (text && into) {
      // A wrapped line. After a blank line, only an indented one still belongs to the list.
      if (afterBlank && (!/^\s/.test(line) || !open.at(-1)?.item.label)) open = [];
      if (open.length) open.at(-1)!.item.text += ` ${text}`;
      else if (named) {
        const item: PriorityItem = { label: '', text, items: [] };
        into.push(item);
        open = [{ indent: 0, item }];
      }
    }
    afterBlank = !text;
  }
  return { updated: /^\W*(?:Last\s+)?Updated:\W*(\d{4}-\d{2}-\d{2})/im.exec(markdown)?.[1] ?? null, items };
}

/** `stored` is the file's text, '' when the hub has no such file, or null when it has not been read yet. */
export function prioritiesBox(hasHub: boolean, stored: string | null): PrioritiesBox {
  const none = { updated: null, items: [] };
  if (!hasHub) return { state: 'no-hub', ...none };
  if (stored === null) return { state: 'not-read', ...none };
  const read = parsePriorities(stored);
  return { state: read.items.length ? 'ok' : 'no-list', ...read };
}

/** Where the owner edits the hub's list: on its `priorities` branch. The box shows the trunk, so an edit shows once it is merged. */
export const prioritiesEditUrl = (hubId: string): string => `https://github.com/${hubId}/edit/priorities/priorities.md`;
