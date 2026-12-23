import { beforeEach, describe, expect, it, vi } from 'vitest';

const opened = vi.hoisted(() => ({ count: 0, fail: false }));
vi.mock('./idb', () => ({ loadBytes: () => Promise.resolve(undefined), saveBytes: () => Promise.resolve(), clearBytes: () => Promise.resolve() }));
vi.mock('../core/db/sqljs', () => ({
  openSqlJs: () => {
    opened.count++;
    return opened.fail ? Promise.reject(new Error('no wasm')) : Promise.resolve({ engine: `copy ${opened.count}` });
  },
}));

describe('the browser build database', () => {
  beforeEach(() => {
    vi.resetModules();
    Object.assign(opened, { count: 0, fail: false });
  });

  it('is opened once, so the System check cannot save an old copy over the real one', async () => {
    const { openAppDatabase } = await import('./platform');
    const [app, systemCheck] = await Promise.all([openAppDatabase(), openAppDatabase()]);
    expect(systemCheck).toBe(app);
    expect(opened.count).toBe(1);
  });

  it('can be tried again after it failed to open', async () => {
    const { openAppDatabase } = await import('./platform');
    opened.fail = true;
    await expect(openAppDatabase()).rejects.toThrow('no wasm');
    opened.fail = false;
    await expect(openAppDatabase()).resolves.toMatchObject({ engine: 'copy 2' });
  });
});
