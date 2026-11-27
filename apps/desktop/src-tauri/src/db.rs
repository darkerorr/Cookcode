//! SQLite bridge. Schema and queries live in `@cookcode/database` (TypeScript);
//! this layer executes them with real transactions on a single connection.
use crate::error::{AppError, AppResult};
use rusqlite::types::{Value, ValueRef};
use rusqlite::{params_from_iter, Connection};
use serde::Deserialize;
use serde_json::{Map, Number, Value as Json};
use std::path::Path;
use std::sync::Mutex;

pub struct Db(pub Mutex<Connection>);

#[derive(Deserialize)]
pub struct Statement {
    pub sql: String,
    #[serde(default)]
    pub params: Vec<Json>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteResult {
    pub rows_affected: usize,
    pub last_insert_id: i64,
}

fn db_err(e: rusqlite::Error) -> AppError {
    AppError::new("database", e.to_string())
}

pub fn open(path: &Path) -> AppResult<Db> {
    let conn = Connection::open(path).map_err(db_err)?;
    conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;")
        .map_err(db_err)?;
    Ok(Db(Mutex::new(conn)))
}

fn to_value(v: &Json) -> AppResult<Value> {
    Ok(match v {
        Json::Null => Value::Null,
        Json::Bool(b) => Value::Integer(i64::from(*b)),
        Json::Number(n) => match n.as_i64() {
            Some(i) => Value::Integer(i),
            None => Value::Real(n.as_f64().unwrap_or(0.0)),
        },
        Json::String(s) => Value::Text(s.clone()),
        _ => return Err(AppError::new("database", "Paramètre SQL non supporté (objet ou tableau).")),
    })
}

fn params(values: &[Json]) -> AppResult<Vec<Value>> {
    values.iter().map(to_value).collect()
}

fn to_json(v: ValueRef<'_>) -> Json {
    match v {
        ValueRef::Null | ValueRef::Blob(_) => Json::Null,
        ValueRef::Integer(i) => Json::Number(i.into()),
        ValueRef::Real(f) => Number::from_f64(f).map(Json::Number).unwrap_or(Json::Null),
        ValueRef::Text(t) => Json::String(String::from_utf8_lossy(t).into_owned()),
    }
}

impl Db {
    fn conn(&self) -> AppResult<std::sync::MutexGuard<'_, Connection>> {
        self.0.lock().map_err(|_| AppError::internal("verrou base de données empoisonné"))
    }

    pub fn execute(&self, sql: &str, values: &[Json]) -> AppResult<ExecuteResult> {
        let conn = self.conn()?;
        let rows = conn.execute(sql, params_from_iter(params(values)?)).map_err(db_err)?;
        Ok(ExecuteResult { rows_affected: rows, last_insert_id: conn.last_insert_rowid() })
    }

    pub fn select(&self, sql: &str, values: &[Json]) -> AppResult<Vec<Map<String, Json>>> {
        let conn = self.conn()?;
        let mut stmt = conn.prepare(sql).map_err(db_err)?;
        let names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
        let mut rows = stmt.query(params_from_iter(params(values)?)).map_err(db_err)?;
        let mut out = Vec::new();
        while let Some(row) = rows.next().map_err(db_err)? {
            let mut obj = Map::with_capacity(names.len());
            for (i, name) in names.iter().enumerate() {
                obj.insert(name.clone(), to_json(row.get_ref(i).map_err(db_err)?));
            }
            out.push(obj);
        }
        Ok(out)
    }

    pub fn batch(&self, statements: &[Statement]) -> AppResult<()> {
        let mut conn = self.conn()?;
        let tx = conn.transaction().map_err(db_err)?;
        for s in statements {
            tx.execute(&s.sql, params_from_iter(params(&s.params)?)).map_err(db_err)?;
        }
        tx.commit().map_err(db_err)
    }

    pub fn script(&self, sql: &str) -> AppResult<()> {
        let mut conn = self.conn()?;
        let tx = conn.transaction().map_err(db_err)?;
        tx.execute_batch(sql).map_err(db_err)?;
        tx.commit().map_err(db_err)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn mem() -> Db {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        Db(Mutex::new(conn))
    }

    #[test]
    fn roundtrip_and_rollback() {
        let db = mem();
        db.script("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT NOT NULL, score REAL);").unwrap();
        db.execute("INSERT INTO t (name, score) VALUES (?, ?)", &[json!("a"), json!(1.5)]).unwrap();
        let bad = vec![
            Statement { sql: "INSERT INTO t (name) VALUES (?)".into(), params: vec![json!("b")] },
            Statement { sql: "INSERT INTO t (name) VALUES (?)".into(), params: vec![json!(null)] },
        ];
        assert!(db.batch(&bad).is_err());
        let rows = db.select("SELECT name, score FROM t", &[]).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["name"], json!("a"));
        assert_eq!(rows[0]["score"], json!(1.5));
        assert!(db.script("CREATE TABLE u (x); SELECT * FROM missing;").is_err());
        assert!(db.select("SELECT * FROM u", &[]).is_err());
        assert!(db.execute("SELECT ?", &[json!({"a": 1})]).is_err());
    }
}
