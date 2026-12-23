import type { SqlDb, SqlValue, Statement } from '../core/db/sqldb';
import { openSqlJs } from '../core/db/sqljs';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { GitHubTransport } from '../core/github/transport';
import { clearBytes, loadBytes, saveBytes } from './idb';
import { TauriTransport } from './githubTransport';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function tauriDb(): Promise<SqlDb> {
  const { invoke } = await import('@tauri-apps/api/core');
  const db: SqlDb = {
    engine: 'SQLite (rusqlite, bundled)',
    select: <T extends Record<string, SqlValue>>(sql: string, params: SqlValue[] = []) => invoke<T[]>('db_select', { sql, params }),
    async batch(statements: Statement[]) {
      await invoke('db_batch', { statements: statements.map((s) => ({ sql: s.sql, params: s.params ?? [] })) });
    },
  };
  const version = (await db.select<{ v: string }>('SELECT sqlite_version() AS v'))[0]?.v;
  return { ...db, engine: `SQLite ${version} (rusqlite, bundled)` };
}

/** The desktop app uses the file database in Rust. The browser build uses an in-memory sql.js database. */
export async function openAppDatabase(): Promise<SqlDb> {
  if (isTauri()) return tauriDb();
  // One copy per page. Each copy saves the whole file, so a second one would write old data over the first.
  browserDatabase ??= openBrowserDatabase().catch((e: unknown) => {
    browserDatabase = undefined;
    throw e;
  });
  return browserDatabase;
}

let browserDatabase: Promise<SqlDb> | undefined;

/** Browser build: keep the database in IndexedDB so cached data survives a reload, as it does on the desktop. */
async function openBrowserDatabase(): Promise<SqlDb> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const data = await loadBytes('neon-ops.sqlite').catch(() => undefined);
  return openSqlJs({
    wasmUrl,
    data,
    onChange: (bytes) => {
      clearTimeout(timer);
      timer = setTimeout(() => void saveBytes('neon-ops.sqlite', bytes).catch(() => undefined), 400);
    },
  });
}

/** Forget the browser build's stored database. Used by "Reset fixtures". */
export async function resetBrowserDatabase(): Promise<void> {
  await clearBytes('neon-ops.sqlite');
}

export interface CredentialStatus {
  store: string;
  secure: boolean;
  token_present: boolean;
}
export interface SelfTestReport {
  store: string;
  secure: boolean;
  passed: boolean;
  steps: { name: string; ok: boolean; detail: string }[];
}

/** What the Connection panel shows about a token. It never contains the token. */
export interface ConnectionReport {
  token_present: boolean;
  ok: boolean;
  status: number | null;
  login: string | null;
  classic_scopes: string[] | null;
  can_write: boolean;
  expires: string | null;
  rate_remaining: number | null;
  message: string;
}

/** Everything only the desktop app can do. The browser build has none of it. */
export interface Desktop {
  credentials: {
    status(): Promise<CredentialStatus>;
    /** Sends the token to Rust and nowhere else. Resolves with the new status, never the token. */
    setToken(token: string): Promise<CredentialStatus>;
    clearToken(): Promise<CredentialStatus>;
    /** Asks GitHub who the stored token belongs to. */
    check(): Promise<ConnectionReport>;
  };
  transport: GitHubTransport;
}

/** The desktop bundle, or null in a browser. */
export function makeDesktop(): Desktop | null {
  if (!isTauri()) return null;
  const invoke = async <T,>(command: string, args?: Record<string, unknown>): Promise<T> => {
    const { invoke: call } = await import('@tauri-apps/api/core');
    return call<T>(command, args);
  };
  return {
    credentials: {
      status: () => invoke<CredentialStatus>('credential_status'),
      setToken: (token) => invoke<CredentialStatus>('credential_set_token', { token }),
      clearToken: () => invoke<CredentialStatus>('credential_clear_token'),
      check: () => invoke<ConnectionReport>('github_check'),
    },
    transport: new TauriTransport(invoke),
  };
}

/** Native credential access for the System check. Neither call can return the secret. Browser builds have no native store. */
export const credentials = {
  async status(): Promise<CredentialStatus | null> {
    if (!isTauri()) return null;
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<CredentialStatus>('credential_status');
  },
  async selftest(): Promise<SelfTestReport | null> {
    if (!isTauri()) return null;
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<SelfTestReport>('credential_selftest');
  },
};
