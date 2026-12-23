import { describe, expect, it } from 'vitest';
import { migrate, migrations, currentVersion } from './migrations';
import { openSqlJs } from './sqljs';

describe('sql.js adapter', () => {
  it('creates and reads a table', async () => {
    const db = await openSqlJs();
    await db.batch([{ sql: 'CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT)' }, { sql: 'INSERT INTO t VALUES (?, ?)', params: [1, 'one'] }]);
    expect(await db.select('SELECT * FROM t')).toEqual([{ id: 1, name: 'one' }]);
  });

  it('rolls back a failed batch completely', async () => {
    const db = await openSqlJs();
    await db.batch([{ sql: 'CREATE TABLE t (id INTEGER PRIMARY KEY)' }]);
    await expect(db.batch([{ sql: 'INSERT INTO t VALUES (1)' }, { sql: 'INSERT INTO t VALUES (1)' }])).rejects.toThrow();
    expect(await db.select('SELECT * FROM t')).toEqual([]);
  });

  it('binds parameters instead of splicing them', async () => {
    const db = await openSqlJs();
    const evil = "x'); DROP TABLE t; --";
    await db.batch([{ sql: 'CREATE TABLE t (name TEXT)' }, { sql: 'INSERT INTO t VALUES (?)', params: [evil] }]);
    expect(await db.select('SELECT name FROM t WHERE name = ?', [evil])).toEqual([{ name: evil }]);
  });

  it('hands the database file to onChange after each batch', async () => {
    let size = 0;
    const db = await openSqlJs({ onChange: (bytes) => (size = bytes.length) });
    await db.batch([{ sql: 'CREATE TABLE t (id INTEGER)' }]);
    expect(size).toBeGreaterThan(0);
  });
});

describe('migrations', () => {
  it('applies all migrations once and reports the version', async () => {
    const db = await openSqlJs();
    const last = migrations[migrations.length - 1]!.version;
    expect(await migrate(db)).toBe(last);
    expect(await migrate(db)).toBe(last);
    expect(await currentVersion(db)).toBe(last);
  });

  it('leaves the database at the old version if a migration fails', async () => {
    const db = await openSqlJs();
    await migrate(db, [{ version: 1, name: 'ok', statements: ['CREATE TABLE a (id INTEGER)'] }]);
    await expect(migrate(db, [
      { version: 1, name: 'ok', statements: ['CREATE TABLE a (id INTEGER)'] },
      { version: 2, name: 'bad', statements: ['CREATE TABLE b (id INTEGER)', 'THIS IS NOT SQL'] },
    ])).rejects.toThrow();
    expect(await currentVersion(db)).toBe(1);
    expect(await db.select("SELECT name FROM sqlite_master WHERE name = 'b'")).toEqual([]);
  });
});
