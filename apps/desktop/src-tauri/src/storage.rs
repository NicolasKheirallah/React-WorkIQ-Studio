use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;
use std::sync::Mutex;

pub const MAX_DOCUMENT_BYTES: usize = 4 * 1024 * 1024;
pub const MAX_LIST_LIMIT: u32 = 500;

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
        Self::from_connection(connection)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, StorageError> {
        Self::from_connection(Connection::open_in_memory()?)
    }

    fn from_connection(connection: Connection) -> Result<Self, StorageError> {
        connection.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA foreign_keys = ON;
             CREATE TABLE IF NOT EXISTS documents (
                collection TEXT NOT NULL,
                id TEXT NOT NULL,
                document TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                PRIMARY KEY (collection, id)
             );
             CREATE INDEX IF NOT EXISTS idx_documents_collection_updated
                ON documents (collection, updated_at DESC, id);",
        )?;
        Ok(Self {
            connection: Mutex::new(connection),
        })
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
        let connection = self.connection.lock().map_err(|_| {
            StorageError::Corrupt("storage lock poisoned after an earlier panic".into())
        })?;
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
        let connection = self.connection.lock().map_err(|_| {
            StorageError::Corrupt("storage lock poisoned after an earlier panic".into())
        })?;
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
        for row in rows {
            let (id, raw, created_at, updated_at) = row?;
            let document = serde_json::from_str(&raw)
                .map_err(|error| StorageError::Corrupt(format!("{collection}/{id}: {error}")))?;
            documents.push(StoredDocument {
                collection: collection.to_string(),
                id,
                document,
                created_at,
                updated_at,
            });
        }
        Ok(documents)
    }

    pub fn get(&self, collection: &str, id: &str) -> Result<Option<StoredDocument>, StorageError> {
        validate_collection(collection)?;
        validate_id(id)?;
        let connection = self.connection.lock().map_err(|_| {
            StorageError::Corrupt("storage lock poisoned after an earlier panic".into())
        })?;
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
                let document = serde_json::from_str(&raw)
                    .map_err(|error| StorageError::Corrupt(format!("{collection}/{id}: {error}")))?;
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
        let connection = self.connection.lock().map_err(|_| {
            StorageError::Corrupt("storage lock poisoned after an earlier panic".into())
        })?;
        let changed = connection.execute(
            "DELETE FROM documents WHERE collection = ?1 AND id = ?2",
            params![collection, id],
        )?;
        Ok(changed > 0)
    }

    pub fn clear(&self, collection: &str) -> Result<usize, StorageError> {
        validate_collection(collection)?;
        let connection = self.connection.lock().map_err(|_| {
            StorageError::Corrupt("storage lock poisoned after an earlier panic".into())
        })?;
        let changed = connection.execute("DELETE FROM documents WHERE collection = ?1", params![collection])?;
        Ok(changed)
    }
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
}
