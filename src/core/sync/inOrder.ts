/**
 * Runs `task` for every item at once and returns the results in item order, whatever order they finished in.
 *
 * It does not limit how many run at once; the GitHub client does that, so the limit holds for everything that asks.
 * Every task is let finish before this returns or throws, so nothing is left running behind a failed sync. If any fail,
 * the first failure to happen is thrown: the cause, not the tasks the client stopped because of it.
 */
export async function inOrder<I, T>(items: readonly I[], task: (item: I, index: number) => Promise<T>): Promise<T[]> {
  let first: { error: unknown } | null = null;
  const settled = await Promise.allSettled(
    items.map(async (item, index) => {
      try {
        return await task(item, index);
      } catch (error) {
        first ??= { error };
        throw error;
      }
    }),
  );
  if (first) throw (first as { error: unknown }).error;
  return settled.map((s) => (s as PromiseFulfilledResult<T>).value);
}
