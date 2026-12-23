import { GitHubError, type GitHubResponse, type GitHubTransport } from '../core/github/transport';

export type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

/**
 * Live GitHub, through Rust. The webview only names a path (and an ETag): Rust checks the path,
 * attaches the stored token, calls api.github.com and returns the status, a few headers and the JSON.
 * No token, URL or header ever crosses this line in either direction.
 */
export class TauriTransport implements GitHubTransport {
  readonly mode = 'live' as const;
  constructor(private readonly invoke: Invoke) {}

  async get(path: string, options?: { etag?: string }): Promise<GitHubResponse> {
    try {
      return await this.invoke<GitHubResponse>('github_get', { path, etag: options?.etag ?? null });
    } catch (error) {
      // Tauri rejects with the Rust error string. Keep its words: they are written for people.
      const message = typeof error === 'string' ? error : error instanceof Error ? error.message : String(error);
      throw new GitHubError('network', message);
    }
  }
}
