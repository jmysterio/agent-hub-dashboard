import type { SqlDb, SqlValue, Statement } from '../core/db/sqldb';
import { openSqlJs } from '../core/db/sqljs';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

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
export function openAppDatabase(): Promise<SqlDb> {
  return isTauri() ? tauriDb() : openSqlJs({ wasmUrl });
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

/** Native credential access. Neither call can return the secret. Browser builds have no native store. */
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
