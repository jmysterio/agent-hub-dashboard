//! SQLite access for the TypeScript core.
//!
//! Two commands only: `db_select` (read) and `db_batch` (write, atomic). A batch runs in one
//! transaction, so a failed sync can never leave half-written data behind. Parameters are always
//! bound, never spliced into the SQL.

use rusqlite::{params_from_iter, types::Value as Sql, types::ValueRef, Connection};
use serde::Deserialize;
use serde_json::{Map, Value};
use std::path::Path;
use std::sync::Mutex;

#[derive(Deserialize, Debug)]
pub struct Statement {
    pub sql: String,
    #[serde(default)]
    pub params: Vec<Value>,
}

pub struct Database(Mutex<Connection>);

fn to_sql(v: &Value) -> Result<Sql, String> {
    Ok(match v {
        Value::Null => Sql::Null,
        Value::Bool(b) => Sql::Integer(*b as i64),
        Value::Number(n) => match n.as_i64() {
            Some(i) => Sql::Integer(i),
            None => Sql::Real(n.as_f64().ok_or("number out of range")?),
        },
        Value::String(s) => Sql::Text(s.clone()),
        other => return Err(format!("unsupported parameter type: {other}")),
    })
}

fn from_ref(v: ValueRef<'_>) -> Value {
    match v {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::from(i),
        ValueRef::Real(f) => Value::from(f),
        ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(_) => Value::Null,
    }
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, String> {
        let conn = Connection::open(path).map_err(|e| e.to_string())?;
        Self::init(conn)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, String> {
        Self::init(Connection::open_in_memory().map_err(|e| e.to_string())?)
    }

    fn init(conn: Connection) -> Result<Self, String> {
        conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;").map_err(|e| e.to_string())?;
        Ok(Self(Mutex::new(conn)))
    }

    /// Runs every statement in one transaction. Returns the rows each one changed.
    pub fn batch(&self, statements: &[Statement]) -> Result<Vec<usize>, String> {
        let mut conn = self.0.lock().map_err(|_| "database lock poisoned")?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let mut changed = Vec::with_capacity(statements.len());
        for s in statements {
            let params = s.params.iter().map(to_sql).collect::<Result<Vec<_>, _>>()?;
            let n = tx.execute(&s.sql, params_from_iter(params)).map_err(|e| format!("{e} in: {}", s.sql))?;
            changed.push(n);
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(changed)
    }

    pub fn select(&self, sql: &str, params: &[Value]) -> Result<Vec<Map<String, Value>>, String> {
        let conn = self.0.lock().map_err(|_| "database lock poisoned")?;
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        let names: Vec<String> = stmt.column_names().map(|s| s.to_string()).collect();
        let bound = params.iter().map(to_sql).collect::<Result<Vec<_>, _>>()?;
        let mut rows = stmt.query(params_from_iter(bound)).map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let mut m = Map::new();
            for (i, name) in names.iter().enumerate() {
                m.insert(name.clone(), from_ref(row.get_ref(i).map_err(|e| e.to_string())?));
            }
            out.push(m);
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn st(sql: &str, params: Vec<Value>) -> Statement {
        Statement { sql: sql.into(), params }
    }

    fn db() -> Database {
        let d = Database::open_in_memory().unwrap();
        d.batch(&[st("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT NOT NULL, score REAL, note TEXT)", vec![])]).unwrap();
        d
    }

    #[test]
    fn writes_and_reads_every_value_type() {
        let d = db();
        d.batch(&[st("INSERT INTO t (id, name, score, note) VALUES (?, ?, ?, ?)", vec![json!(1), json!("a"), json!(2.5), Value::Null])]).unwrap();
        let rows = d.select("SELECT * FROM t", &[]).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["id"], json!(1));
        assert_eq!(rows[0]["name"], json!("a"));
        assert_eq!(rows[0]["score"], json!(2.5));
        assert_eq!(rows[0]["note"], Value::Null);
    }

    #[test]
    fn a_failed_batch_changes_nothing() {
        let d = db();
        let result = d.batch(&[
            st("INSERT INTO t (id, name) VALUES (1, 'kept?')", vec![]),
            st("INSERT INTO t (id, name) VALUES (1, 'duplicate key')", vec![]),
        ]);
        assert!(result.is_err());
        assert!(d.select("SELECT * FROM t", &[]).unwrap().is_empty(), "the first insert must roll back");
    }

    #[test]
    fn parameters_are_bound_not_spliced() {
        let d = db();
        let evil = "x'); DROP TABLE t; --";
        d.batch(&[st("INSERT INTO t (id, name) VALUES (?, ?)", vec![json!(1), json!(evil)])]).unwrap();
        let rows = d.select("SELECT name FROM t WHERE name = ?", &[json!(evil)]).unwrap();
        assert_eq!(rows[0]["name"], json!(evil));
    }

    #[test]
    fn booleans_are_stored_as_integers() {
        let d = db();
        d.batch(&[st("INSERT INTO t (id, name) VALUES (?, 'b')", vec![json!(true)])]).unwrap();
        assert_eq!(d.select("SELECT id FROM t", &[]).unwrap()[0]["id"], json!(1));
    }

    #[test]
    fn foreign_keys_are_enforced() {
        let d = Database::open_in_memory().unwrap();
        d.batch(&[st("CREATE TABLE p (id INTEGER PRIMARY KEY)", vec![]), st("CREATE TABLE c (id INTEGER PRIMARY KEY, p INTEGER REFERENCES p(id))", vec![])]).unwrap();
        assert!(d.batch(&[st("INSERT INTO c (id, p) VALUES (1, 99)", vec![])]).is_err());
    }
}
