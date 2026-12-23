import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import type { Row, SqlDb, SqlValue, Statement } from './sqldb';

let sqlPromise: Promise<SqlJsStatic> | undefined;

export interface SqlJsOptions {
  /** Where the browser build finds sql-wasm.wasm. Node finds it on its own. */
  wasmUrl?: string;
  /** Called after each successful batch with the whole database file, so a caller can persist it. */
  onChange?: (bytes: Uint8Array) => void;
  /** The wasm file's bytes, for environments (jsdom tests) where neither file nor URL loading is available. */
  wasmBinary?: ArrayBuffer;
  /** An existing database file to open. */
  data?: Uint8Array;
}

function sqlJs(options: SqlJsOptions): Promise<SqlJsStatic> {
  sqlPromise ??= initSqlJs(options.wasmBinary ? { wasmBinary: options.wasmBinary } : options.wasmUrl ? { locateFile: () => options.wasmUrl! } : {});
  return sqlPromise;
}

export async function openSqlJs(options: SqlJsOptions = {}): Promise<SqlDb> {
  const SQL = await sqlJs(options);
  const db: Database = new SQL.Database(options.data);
  db.run('PRAGMA foreign_keys = ON');
  const version = db.exec('SELECT sqlite_version()')[0]?.values[0]?.[0];

  return {
    engine: `SQLite ${version} (sql.js)`,
    async select<T extends Row = Row>(sql: string, params: SqlValue[] = []): Promise<T[]> {
      const stmt = db.prepare(sql);
      try {
        stmt.bind(params);
        const rows: T[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject() as T);
        return rows;
      } finally {
        stmt.free();
      }
    },
    async batch(statements: Statement[]): Promise<void> {
      db.run('BEGIN');
      try {
        for (const s of statements) db.run(s.sql, s.params ?? []);
        db.run('COMMIT');
      } catch (error) {
        db.run('ROLLBACK');
        throw error;
      }
      options.onChange?.(db.export());
    },
  };
}
