use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const MAX_DOCUMENT_BYTES: usize = 4 * 1024 * 1024;
pub const MAX_LIST_LIMIT: u32 = 500;

/// One entry per schema version, applied in order. Never edit a released entry; append a new one.
const MIGRATIONS: &[&str] = &[
    // 1: the 0.1 alpha layout, which databases created before versioning already have.
    "CREATE TABLE IF NOT EXISTS documents (
        collection TEXT NOT NULL,
        id TEXT NOT NULL,
        document TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (collection, id)
     );
     CREATE INDEX IF NOT EXISTS idx_documents_collection_updated
        ON documents (collection, updated_at DESC, id);",
    // 2: rows that no longer parse are set aside instead of failing the whole collection.
    "CREATE TABLE quarantine (
        collection TEXT NOT NULL,
        id TEXT NOT NULL,
        document TEXT NOT NULL,
        reason TEXT NOT NULL,
        quarantined_at INTEGER NOT NULL
     );",
];

#[derive(Debug, thiserror::Error)]
pub enum StorageError {
    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("invalid {kind}: {value:?}")]
    InvalidName { kind: &'static str, value: String },
    #[error("document is too large ({size} bytes; maximum is {max} bytes)")]
    TooLarge { size: usize, max: usize },
    #[error("stored document is corrupted: {0}")]
    Corrupt(String),
    #[error("the local database was written by a newer version of Work IQ Studio (schema {found}, this version reads up to {supported})")]
    NewerSchema { found: i64, supported: i64 },
    #[error("invalid JSON: {0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StoredDocument {
    pub collection: String,
    pub id: String,
    pub document: Value,
    pub created_at: i64,
    pub updated_at: i64,
}

/// Local SQLite document store. Secret material (refresh tokens) never goes in this database.
pub struct DocumentStore {
    connection: Mutex<Connection>,
    path: Option<PathBuf>,
}

impl DocumentStore {
    pub fn open(path: &Path) -> Result<Self, StorageError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|error| {
                StorageError::Corrupt(format!("could not create data directory: {error}"))
            })?;
        }
        let prepared_new = !path.exists();
        let connection = Connection::open(path)?;
        if prepared_new {
            restrict_file_permissions(path);
        }
        Self::from_connection(connection, Some(path.to_path_buf()))
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, StorageError> {
        Self::from_connection(Connection::open_in_memory()?, None)
    }

    fn from_connection(mut connection: Connection, path: Option<PathBuf>) -> Result<Self, StorageError> {
        connection.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA foreign_keys = ON;",
        )?;
        migrate(&mut connection, path.as_deref())?;
        Ok(Self {
            connection: Mutex::new(connection),
            path,
        })
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Connection>, StorageError> {
        self.connection
            .lock()
            .map_err(|_| StorageError::Corrupt("storage lock poisoned after an earlier panic".into()))
    }

    pub fn put(
        &self,
        collection: &str,
        id: &str,
        document: &Value,
    ) -> Result<StoredDocument, StorageError> {
        validate_collection(collection)?;
        validate_id(id)?;
        let encoded = serde_json::to_string(document)?;
        if encoded.len() > MAX_DOCUMENT_BYTES {
            return Err(StorageError::TooLarge {
                size: encoded.len(),
                max: MAX_DOCUMENT_BYTES,
            });
        }
        let now = Utc::now().timestamp_millis();
        let connection = self.lock()?;
        connection.execute(
            "INSERT INTO documents (collection, id, document, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?4)
             ON CONFLICT(collection, id) DO UPDATE SET
                document = excluded.document,
                updated_at = excluded.updated_at",
            params![collection, id, encoded, now],
        )?;
        let (created_at, updated_at): (i64, i64) = connection.query_row(
            "SELECT created_at, updated_at FROM documents WHERE collection = ?1 AND id = ?2",
            params![collection, id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        Ok(StoredDocument {
            collection: collection.to_string(),
            id: id.to_string(),
            document: document.clone(),
            created_at,
            updated_at,
        })
    }

    pub fn list(&self, collection: &str, limit: u32, offset: u32) -> Result<Vec<StoredDocument>, StorageError> {
        validate_collection(collection)?;
        let limit = limit.clamp(1, MAX_LIST_LIMIT);
        let connection = self.lock()?;
        let mut statement = connection.prepare(
            "SELECT id, document, created_at, updated_at
             FROM documents
             WHERE collection = ?1
             ORDER BY updated_at DESC, id
             LIMIT ?2 OFFSET ?3",
        )?;
        let rows = statement.query_map(params![collection, limit, offset], |row| {
            let id: String = row.get(0)?;
            let document: String = row.get(1)?;
            let created_at: i64 = row.get(2)?;
            let updated_at: i64 = row.get(3)?;
            Ok((id, document, created_at, updated_at))
        })?;

        let mut documents = Vec::new();
        let mut unreadable = Vec::new();
        for row in rows {
            let (id, raw, created_at, updated_at) = row?;
            match serde_json::from_str(&raw) {
                Ok(document) => documents.push(StoredDocument {
                    collection: collection.to_string(),
                    id,
                    document,
                    created_at,
                    updated_at,
                }),
                Err(error) => unreadable.push((id, error.to_string())),
            }
        }
        drop(statement);
        if unreadable.is_empty() {
            return Ok(documents);
        }
        for (id, reason) in unreadable {
            quarantine(&connection, collection, &id, &reason)?;
        }
        // Query again so this page is full and later offsets do not skip rows.
        drop(connection);
        self.list(collection, limit, offset)
    }

    /// Rows set aside because they could not be parsed. They are kept until their collection is cleared.
    pub fn quarantined_count(&self) -> Result<usize, StorageError> {
        let count: i64 = self.lock()?.query_row("SELECT COUNT(*) FROM quarantine", [], |row| row.get(0))?;
        Ok(usize::try_from(count).unwrap_or(0))
    }

    /// Deletes all but the `keep` most recently updated documents of a collection.
    pub fn prune(&self, collection: &str, keep: u32) -> Result<usize, StorageError> {
        validate_collection(collection)?;
        let removed = self.lock()?.execute(
            "DELETE FROM documents WHERE collection = ?1 AND id NOT IN (
                SELECT id FROM documents WHERE collection = ?1 ORDER BY updated_at DESC, id LIMIT ?2
             )",
            params![collection, keep],
        )?;
        Ok(removed)
    }

    pub fn get(&self, collection: &str, id: &str) -> Result<Option<StoredDocument>, StorageError> {
        validate_collection(collection)?;
        validate_id(id)?;
        let connection = self.lock()?;
        let result = connection
            .query_row(
                "SELECT document, created_at, updated_at FROM documents WHERE collection = ?1 AND id = ?2",
                params![collection, id],
                |row| {
                    let document: String = row.get(0)?;
                    let created_at: i64 = row.get(1)?;
                    let updated_at: i64 = row.get(2)?;
                    Ok((document, created_at, updated_at))
                },
            )
            .optional()?;
        match result {
            None => Ok(None),
            Some((raw, created_at, updated_at)) => {
                let document = match serde_json::from_str(&raw) {
                    Ok(document) => document,
                    Err(error) => {
                        quarantine(&connection, collection, id, &error.to_string())?;
                        return Ok(None);
                    }
                };
                Ok(Some(StoredDocument {
                    collection: collection.to_string(),
                    id: id.to_string(),
                    document,
                    created_at,
                    updated_at,
                }))
            }
        }
    }

    pub fn delete(&self, collection: &str, id: &str) -> Result<bool, StorageError> {
        validate_collection(collection)?;
        validate_id(id)?;
        let connection = self.lock()?;
        let changed = connection.execute(
            "DELETE FROM documents WHERE collection = ?1 AND id = ?2",
            params![collection, id],
        )?;
        Ok(changed > 0)
    }

    pub fn clear(&self, collection: &str) -> Result<usize, StorageError> {
        validate_collection(collection)?;
        let connection = self.lock()?;
        let changed = connection.execute("DELETE FROM documents WHERE collection = ?1", params![collection])?;
        connection.execute("DELETE FROM quarantine WHERE collection = ?1", params![collection])?;
        // Upgrade backups would otherwise keep a copy of what the user just cleared.
        if let Some(path) = &self.path {
            for version in 0..MIGRATIONS.len() {
                let backup = backup_path(path, version as i64);
                if backup.exists() {
                    std::fs::remove_file(&backup).map_err(|error| {
                        StorageError::Corrupt(format!("could not remove the upgrade backup: {error}"))
                    })?;
                }
            }
        }
        Ok(changed)
    }
}

fn migrate(connection: &mut Connection, path: Option<&Path>) -> Result<(), StorageError> {
    let found: i64 = connection.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    let supported = MIGRATIONS.len() as i64;
    if found > supported {
        return Err(StorageError::NewerSchema { found, supported });
    }
    if found == supported {
        return Ok(());
    }

    let has_data: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'documents')",
        [],
        |row| row.get(0),
    )?;
    if let (Some(path), true) = (path, has_data) {
        let backup = backup_path(path, found);
        // An existing file is from an interrupted upgrade and is the older, safer copy.
        if !backup.exists() {
            connection.execute("VACUUM INTO ?1", params![backup.to_string_lossy()])?;
            restrict_file_permissions(&backup);
        }
    }

    for (index, sql) in MIGRATIONS.iter().enumerate().skip(found.max(0) as usize) {
        let transaction = connection.transaction()?;
        transaction.execute_batch(sql)?;
        transaction.pragma_update(None, "user_version", index as i64 + 1)?;
        transaction.commit()?;
    }
    Ok(())
}

fn backup_path(path: &Path, version: i64) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(format!(".v{version}.bak"));
    PathBuf::from(name)
}

fn quarantine(connection: &Connection, collection: &str, id: &str, reason: &str) -> Result<(), StorageError> {
    let transaction = connection.unchecked_transaction()?;
    transaction.execute(
        "INSERT INTO quarantine (collection, id, document, reason, quarantined_at)
         SELECT collection, id, document, ?3, ?4 FROM documents WHERE collection = ?1 AND id = ?2",
        params![collection, id, reason, Utc::now().timestamp_millis()],
    )?;
    transaction.execute("DELETE FROM documents WHERE collection = ?1 AND id = ?2", params![collection, id])?;
    transaction.commit()?;
    Ok(())
}

fn validate_collection(collection: &str) -> Result<(), StorageError> {
    let valid = !collection.is_empty()
        && collection.len() <= 48
        && collection.as_bytes()[0].is_ascii_lowercase()
        && collection
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_' || byte == b'-');
    if valid {
        Ok(())
    } else {
        Err(StorageError::InvalidName {
            kind: "collection",
            value: collection.to_string(),
        })
    }
}

fn validate_id(id: &str) -> Result<(), StorageError> {
    let valid = !id.is_empty()
        && id.len() <= 128
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.' | b':'));
    if valid {
        Ok(())
    } else {
        Err(StorageError::InvalidName {
            kind: "document id",
            value: id.to_string(),
        })
    }
}

#[cfg(unix)]
fn restrict_file_permissions(path: &Path) {
    use std::os::unix::fs::PermissionsExt;
    if let Ok(metadata) = std::fs::metadata(path) {
        let mut permissions = metadata.permissions();
        permissions.set_mode(0o600);
        let _ = std::fs::set_permissions(path, permissions);
    }
}

#[cfg(not(unix))]
fn restrict_file_permissions(_path: &Path) {}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn put_list_get_update_delete_roundtrip() {
        let store = DocumentStore::open_in_memory().expect("memory store");
        let first = store
            .put("traces", "trace_1", &json!({"operation": "retrieve"}))
            .expect("put");
        assert_eq!(first.document["operation"], "retrieve");

        let updated = store
            .put("traces", "trace_1", &json!({"operation": "ask"}))
            .expect("update");
        assert_eq!(updated.created_at, first.created_at);
        assert!(updated.updated_at >= first.updated_at);

        let fetched = store.get("traces", "trace_1").expect("get").expect("present");
        assert_eq!(fetched.document["operation"], "ask");

        store.put("traces", "trace_2", &json!({"n": 2})).expect("put 2");
        store.put("requests", "request_1", &json!({"n": 3})).expect("put other collection");
        let traces = store.list("traces", 50, 0).expect("list");
        assert_eq!(traces.len(), 2);
        assert!(traces.iter().all(|doc| doc.collection == "traces"));

        assert!(store.delete("traces", "trace_1").expect("delete"));
        assert!(!store.delete("traces", "trace_1").expect("delete missing"));
        assert_eq!(store.clear("traces").expect("clear"), 1);
        assert!(store.list("traces", 50, 0).expect("list").is_empty());
    }

    #[test]
    fn rejects_invalid_collection_and_id_names() {
        let store = DocumentStore::open_in_memory().expect("memory store");
        assert!(matches!(
            store.put("Bad Collection", "id", &json!({})),
            Err(StorageError::InvalidName { kind: "collection", .. })
        ));
        assert!(matches!(
            store.put("traces", "../escape", &json!({})),
            Err(StorageError::InvalidName { kind: "document id", .. })
        ));
    }

    #[test]
    fn rejects_oversized_documents() {
        let store = DocumentStore::open_in_memory().expect("memory store");
        let huge = json!({ "payload": "x".repeat(MAX_DOCUMENT_BYTES + 1) });
        assert!(matches!(
            store.put("traces", "huge", &huge),
            Err(StorageError::TooLarge { .. })
        ));
    }

    #[test]
    fn persists_across_reopen() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("studio.sqlite3");
        {
            let store = DocumentStore::open(&path).expect("open");
            store.put("requests", "req_1", &json!({"name": "Persisted"})).expect("put");
        }
        let reopened = DocumentStore::open(&path).expect("reopen");
        let document = reopened.get("requests", "req_1").expect("get").expect("present");
        assert_eq!(document.document["name"], "Persisted");
    }

    fn legacy_database(path: &Path, rows: &[(&str, &str)]) {
        let connection = Connection::open(path).expect("open");
        connection.execute_batch(MIGRATIONS[0]).expect("0.1 schema");
        for (index, (id, raw)) in rows.iter().enumerate() {
            connection
                .execute(
                    "INSERT INTO documents VALUES ('traces', ?1, ?2, ?3, ?3)",
                    params![id, raw, index as i64],
                )
                .expect("row");
        }
    }

    fn schema_version(path: &Path) -> i64 {
        Connection::open(path)
            .expect("open")
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .expect("version")
    }

    #[test]
    fn upgrades_an_unversioned_database_after_backing_it_up() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("studio.sqlite3");
        legacy_database(&path, &[("a", r#"{"n":1}"#)]);

        let store = DocumentStore::open(&path).expect("upgrade");
        assert_eq!(store.list("traces", 10, 0).expect("list").len(), 1);
        assert_eq!(schema_version(&path), MIGRATIONS.len() as i64);
        assert_eq!(schema_version(&backup_path(&path, 0)), 0, "backup is the pre-upgrade file");

        drop(store);
        let store = DocumentStore::open(&path).expect("reopen");
        assert!(!backup_path(&path, MIGRATIONS.len() as i64).exists());
        store.clear("traces").expect("clear");
        assert!(!backup_path(&path, 0).exists(), "clearing history also removes its copy");
    }

    #[test]
    fn a_new_database_needs_no_backup() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("studio.sqlite3");
        DocumentStore::open(&path).expect("create");
        assert!(!backup_path(&path, 0).exists());
    }

    #[test]
    fn refuses_a_database_from_a_newer_version_without_touching_it() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("studio.sqlite3");
        Connection::open(&path)
            .expect("open")
            .pragma_update(None, "user_version", 99)
            .expect("set version");
        assert!(matches!(DocumentStore::open(&path), Err(StorageError::NewerSchema { found: 99, .. })));
        assert_eq!(schema_version(&path), 99);
    }

    #[test]
    fn an_unreadable_row_is_set_aside_and_the_rest_still_load() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("studio.sqlite3");
        legacy_database(&path, &[("good", r#"{"n":1}"#), ("bad", "{not json"), ("worse", "")]);
        let store = DocumentStore::open(&path).expect("open");

        let listed = store.list("traces", 10, 0).expect("list");
        assert_eq!(listed.iter().map(|doc| doc.id.as_str()).collect::<Vec<_>>(), ["good"]);
        assert_eq!(store.quarantined_count().expect("count"), 2);
        assert!(store.get("traces", "bad").expect("get").is_none());
    }

    #[test]
    fn prune_keeps_the_most_recent_documents_of_one_collection() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("studio.sqlite3");
        legacy_database(&path, &[("old", "{}"), ("mid", "{}"), ("new", "{}")]);
        let store = DocumentStore::open(&path).expect("open");
        store.put("saved_requests", "r", &json!({})).expect("other collection");

        assert_eq!(store.prune("traces", 2).expect("prune"), 1);
        let ids: Vec<String> = store.list("traces", 10, 0).expect("list").into_iter().map(|doc| doc.id).collect();
        assert_eq!(ids, ["new", "mid"]);
        assert_eq!(store.list("saved_requests", 10, 0).expect("list").len(), 1);
    }
}
