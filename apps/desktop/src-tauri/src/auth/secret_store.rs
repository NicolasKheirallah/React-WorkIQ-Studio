use std::collections::HashMap;
use std::sync::Mutex;

pub const KEYRING_SERVICE: &str = "dev.workiqstudio.credentials";

/// Minimal secret storage abstraction so token-lifecycle logic can be tested without an OS keychain.
pub trait SecretStore: Send + Sync {
    fn probe(&self) -> Result<(), String>;
    fn get(&self, account: &str) -> Result<Option<String>, String>;
    fn set(&self, account: &str, secret: &str) -> Result<(), String>;
    fn delete(&self, account: &str) -> Result<(), String>;
}

/// OS-native secret store: macOS Keychain, Windows Credential Manager, or freedesktop Secret Service.
pub struct KeyringStore;

impl KeyringStore {
    fn entry(account: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(KEYRING_SERVICE, account).map_err(|error| format!("OS credential store unavailable: {error}"))
    }
}

impl SecretStore for KeyringStore {
    fn probe(&self) -> Result<(), String> {
        let entry = Self::entry("__probe__")?;
        // Entry creation initializes the platform store. Do not write a probe credential.
        drop(entry);
        Ok(())
    }

    fn get(&self, account: &str) -> Result<Option<String>, String> {
        let entry = Self::entry(account)?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(error) if matches!(error, keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(format!("could not read from the OS credential store: {error}")),
        }
    }

    fn set(&self, account: &str, secret: &str) -> Result<(), String> {
        let entry = Self::entry(account)?;
        entry
            .set_password(secret)
            .map_err(|error| format!("could not save to the OS credential store: {error}"))
    }

    fn delete(&self, account: &str) -> Result<(), String> {
        let entry = Self::entry(account)?;
        match entry.delete_credential() {
            Ok(()) => Ok(()),
            Err(error) if matches!(error, keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(format!("could not delete from the OS credential store: {error}")),
        }
    }
}

#[derive(Default)]
pub struct MemoryStore {
    values: Mutex<HashMap<String, String>>,
    probe_error: Option<String>,
}

impl MemoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn unavailable() -> Self {
        Self {
            values: Mutex::new(HashMap::new()),
            probe_error: Some("test store is unavailable".into()),
        }
    }

    #[cfg(test)]
    pub fn snapshot(&self) -> HashMap<String, String> {
        self.values.lock().expect("memory store").clone()
    }
}

impl SecretStore for MemoryStore {
    fn probe(&self) -> Result<(), String> {
        match &self.probe_error {
            Some(error) => Err(error.clone()),
            None => Ok(()),
        }
    }

    fn get(&self, account: &str) -> Result<Option<String>, String> {
        Ok(self.values.lock().expect("memory store").get(account).cloned())
    }

    fn set(&self, account: &str, secret: &str) -> Result<(), String> {
        self.values
            .lock()
            .expect("memory store")
            .insert(account.to_string(), secret.to_string());
        Ok(())
    }

    fn delete(&self, account: &str) -> Result<(), String> {
        self.values.lock().expect("memory store").remove(account);
        Ok(())
    }
}

pub fn account_key(profile_id: &str) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(profile_id.as_bytes());
    let prefix: String = digest.iter().take(16).map(|byte| format!("{byte:02x}")).collect();
    format!("profile:{prefix}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn memory_store_round_trip() {
        let store = MemoryStore::new();
        store.probe().unwrap();
        assert!(store.get("a").unwrap().is_none());
        store.set("a", "secret").unwrap();
        assert_eq!(store.get("a").unwrap().as_deref(), Some("secret"));
        store.delete("a").unwrap();
        assert!(store.get("a").unwrap().is_none());
        store.delete("missing").unwrap();
    }

    #[test]
    fn unavailable_store_probe_fails() {
        let store = MemoryStore::unavailable();
        assert!(store.probe().is_err());
    }

    #[test]
    fn account_key_is_stable_and_does_not_embed_profile_name() {
        let key = account_key("profile-sensitive-name");
        assert!(key.starts_with("profile:"));
        assert_eq!(key, account_key("profile-sensitive-name"));
        assert!(!key.contains("sensitive"));
        assert_ne!(key, account_key("profile-other"));
    }
}
