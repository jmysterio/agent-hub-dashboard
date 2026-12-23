/**
 * The only way the core reaches GitHub. Two implementations:
 * FixtureTransport (this build) and, later, a Tauri command that attaches the read-only token in Rust.
 * Paths are GitHub REST paths such as `/repos/owner/name/pulls?state=open`. GET only: NEON//OPS never writes.
 */
export interface GitHubResponse {
  status: number;
  /** Lower-case header names. */
  headers: Record<string, string>;
  body: unknown;
}

export interface GitHubTransport {
  readonly mode: 'fixture' | 'live';
  get(path: string, options?: { etag?: string }): Promise<GitHubResponse>;
}

/** 'auth' = GitHub does not accept the credential (401). 'forbidden' = the credential is fine, but it may not read this (403, not a rate limit). */
export type FailureKind = 'network' | 'rate-limit' | 'auth' | 'forbidden' | 'not-found' | 'server' | 'unexpected';

export class GitHubError extends Error {
  constructor(
    public readonly kind: FailureKind,
    message: string,
    public readonly status?: number,
    /** ISO time when a rate limit lifts. */
    public readonly retryAt?: string,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}
