import { describe, expect, it } from 'vitest';
import { GitHubError } from '../core/github/transport';
import { TauriTransport } from './githubTransport';

describe('TauriTransport', () => {
  it('is the live transport and asks Rust for exactly a path and an ETag', async () => {
    const calls: { cmd: string; args: Record<string, unknown> | undefined }[] = [];
    const t = new TauriTransport(async <T,>(cmd: string, args?: Record<string, unknown>) => {
      calls.push({ cmd, args });
      return { status: 200, headers: { etag: '"x"' }, body: [1] } as T;
    });
    expect(t.mode).toBe('live');
    const res = await t.get('/repos/o/n/pulls?state=open', { etag: '"old"' });
    await t.get('/repos/o/n');
    expect(res).toEqual({ status: 200, headers: { etag: '"x"' }, body: [1] });
    expect(calls).toEqual([
      { cmd: 'github_get', args: { path: '/repos/o/n/pulls?state=open', etag: '"old"' } },
      { cmd: 'github_get', args: { path: '/repos/o/n', etag: null } },
    ]);
  });

  it('never sends a token or a URL: the argument names are fixed', async () => {
    let keys: string[] = [];
    const t = new TauriTransport(async <T,>(_cmd: string, args?: Record<string, unknown>) => {
      keys = Object.keys(args ?? {});
      return { status: 200, headers: {}, body: null } as T;
    });
    await t.get('/rate_limit');
    expect(keys.sort()).toEqual(['etag', 'path']);
  });

  it('turns a Rust refusal or network failure into a GitHubError of kind network, with the message', async () => {
    const t = new TauriTransport(async () => {
      throw 'Could not connect to api.github.com. Check the network connection or proxy.';
    });
    await expect(t.get('/repos/o/n')).rejects.toMatchObject({ name: 'GitHubError', kind: 'network', message: 'Could not connect to api.github.com. Check the network connection or proxy.' });
    const e = await t.get('/x').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GitHubError);
  });

  it('copes with an Error object as well as a string', async () => {
    const t = new TauriTransport(async () => {
      throw new Error('boom');
    });
    await expect(t.get('/repos/o/n')).rejects.toMatchObject({ kind: 'network', message: 'boom' });
  });
});
