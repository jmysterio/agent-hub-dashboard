/**
 * The only database surface the core uses. Two adapters implement it:
 * sql.js (tests and the browser fixture build) and the Tauri commands (the desktop app).
 * `batch` is atomic: every statement is applied or none is.
 */
export type SqlValue = string | number | null;
export type Row = Record<string, SqlValue>;

export interface Statement {
  sql: string;
  params?: SqlValue[];
}

export interface SqlDb {
  readonly engine: string;
  select<T extends Row = Row>(sql: string, params?: SqlValue[]): Promise<T[]>;
  batch(statements: Statement[]): Promise<void>;
}
