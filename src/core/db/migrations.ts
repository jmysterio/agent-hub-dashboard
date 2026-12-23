import type { SqlDb, Statement } from './sqldb';

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

/** Append only. A shipped migration is never edited. */
export const migrations: Migration[] = [
  {
    version: 1,
    name: 'app_meta',
    statements: [
      `CREATE TABLE app_meta (
         key        TEXT PRIMARY KEY,
         value      TEXT NOT NULL,
         updated_at TEXT NOT NULL
       )`,
    ],
  },
];

export async function currentVersion(db: SqlDb): Promise<number> {
  const rows = await db.select<{ user_version: number }>('PRAGMA user_version');
  return Number(rows[0]?.user_version ?? 0);
}

/** Applies every pending migration, each in its own atomic batch. Returns the version reached. */
export async function migrate(db: SqlDb, list: Migration[] = migrations): Promise<number> {
  let version = await currentVersion(db);
  for (const m of [...list].sort((a, b) => a.version - b.version)) {
    if (m.version <= version) continue;
    const statements: Statement[] = [...m.statements.map((sql) => ({ sql })), { sql: `PRAGMA user_version = ${m.version}` }];
    await db.batch(statements);
    version = m.version;
  }
  return version;
}
