/** The owner's own order for the repository list: repository ids, first to last. Empty until they make one. */
export type RepoOrder = string[];

/** The repositories in the owner's order. Ones the order doesn't know come last, as they were. */
export function inOrder<T extends { id: string }>(repos: T[], order: RepoOrder): T[] {
  const place = (r: T) => (order.includes(r.id) ? order.indexOf(r.id) : order.length);
  return [...repos].sort((a, b) => place(a) - place(b));
}

/** The order with a new repository at the end. The ones on screen go in before it, since the order may not know them: the demo and live lists share one order. */
export function addLast(order: RepoOrder, shown: { id: string }[], id: string): RepoOrder {
  if (!order.length || order.includes(id)) return order;
  const ids = inOrder(shown, order).map((r) => r.id);
  return [...new Set([...order, ...ids.filter((x) => x !== id), id])];
}

/** What was saved, or no order when it makes no sense. */
export function cleanOrder(saved: unknown): RepoOrder {
  return Array.isArray(saved) ? [...new Set(saved.filter((x): x is string => typeof x === 'string'))] : [];
}
