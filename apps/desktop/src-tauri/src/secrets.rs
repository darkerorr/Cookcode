//! Provider credential bindings.
//!
//! A *binding* ties a provider id to the base URL and auth scheme its key may
//! be sent to. Bindings live in a JSON file owned by the native layer (the
//! webview has no filesystem access); keys live in the OS keychain only.
//! Moving a key to another URL requires re-entering it, so a compromised
//! webview cannot redirect a stored key to an attacker-controlled host.
use crate::error::{AppError, AppResult};
use crate::urlcheck::validate_base_url;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

const KEYRING_SERVICE: &str = "dev.cookcode.desktop";
const MAX_KEY_LEN: usize = 4096;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AuthScheme {
    Bearer,
    XApiKey,
    XGoogApiKey,
    None,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Binding {
    pub base_url: String,
    pub auth_scheme: AuthScheme,
    pub has_secret: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BindingStatus {
    pub bound: bool,
    pub base_url: Option<String>,
    pub auth_scheme: Option<AuthScheme>,
    pub has_secret: bool,
}

/// Abstraction over the OS keychain so binding rules can be unit-tested.
pub trait SecretStore: Send + Sync {
    fn set(&self, account: &str, secret: &str) -> AppResult<()>;
    fn get(&self, account: &str) -> AppResult<Option<String>>;
    fn delete(&self, account: &str) -> AppResult<()>;
}

pub struct OsKeychain;

fn keychain_error(e: keyring::Error) -> AppError {
    AppError::new(
        "config",
        format!("Trousseau système indisponible ({e}). Sur Linux, un service Secret Service (GNOME Keyring, KWallet) doit être actif."),
    )
}

impl SecretStore for OsKeychain {
    fn set(&self, account: &str, secret: &str) -> AppResult<()> {
        keyring::Entry::new(KEYRING_SERVICE, account)
            .and_then(|e| e.set_password(secret))
            .map_err(keychain_error)
    }
    fn get(&self, account: &str) -> AppResult<Option<String>> {
        match keyring::Entry::new(KEYRING_SERVICE, account).and_then(|e| e.get_password()) {
            Ok(s) => Ok(Some(s)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(keychain_error(e)),
        }
    }
    fn delete(&self, account: &str) -> AppResult<()> {
        match keyring::Entry::new(KEYRING_SERVICE, account).and_then(|e| e.delete_credential()) {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(keychain_error(e)),
        }
    }
}

pub struct Bindings {
    path: Option<PathBuf>,
    map: Mutex<HashMap<String, Binding>>,
    store: Box<dyn SecretStore>,
}

fn account(provider_id: &str) -> String {
    format!("provider:{provider_id}")
}

fn validate_provider_id(id: &str) -> AppResult<()> {
    if id.is_empty() || id.len() > 128 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err(AppError::config("Identifiant de fournisseur invalide."));
    }
    Ok(())
}

fn validate_key(key: &str) -> AppResult<&str> {
    let key = key.trim();
    if key.is_empty() {
        return Err(AppError::config("La clé API est vide."));
    }
    if key.len() > MAX_KEY_LEN || key.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(AppError::config("La clé API contient des caractères invalides."));
    }
    Ok(key)
}

impl Bindings {
    pub fn load(path: Option<PathBuf>, store: Box<dyn SecretStore>) -> Self {
        let map = path
            .as_ref()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        Self { path, map: Mutex::new(map), store }
    }

    fn persist(&self, map: &HashMap<String, Binding>) -> AppResult<()> {
        let Some(path) = &self.path else { return Ok(()) };
        let json = serde_json::to_vec_pretty(map).map_err(|e| AppError::internal(e.to_string()))?;
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, json).and_then(|_| std::fs::rename(&tmp, path)).map_err(|e| AppError::internal(format!("Écriture impossible : {e}")))
    }

    pub fn bind(&self, provider_id: &str, base_url: &str, auth: AuthScheme, api_key: Option<&str>) -> AppResult<BindingStatus> {
        validate_provider_id(provider_id)?;
        let url = validate_base_url(base_url)?;
        let normalized = url.as_str().trim_end_matches('/').to_string();
        let mut map = self.map.lock().map_err(|_| AppError::internal("verrou empoisonné"))?;
        let existing = map.get(provider_id).cloned();

        let has_secret = match (auth, api_key) {
            (AuthScheme::None, _) => {
                self.store.delete(&account(provider_id))?;
                false
            }
            (_, Some(key)) => {
                self.store.set(&account(provider_id), validate_key(key)?)?;
                true
            }
            (_, None) => match &existing {
                Some(b) if b.has_secret && b.base_url == normalized && b.auth_scheme == auth => true,
                Some(b) if b.has_secret => {
                    return Err(AppError::new(
                        "config",
                        "Pour des raisons de sécurité, la clé API doit être saisie à nouveau lorsque l'URL ou le mode d'authentification change.",
                    ))
                }
                _ => false,
            },
        };
        let binding = Binding { base_url: normalized, auth_scheme: auth, has_secret };
        map.insert(provider_id.to_string(), binding.clone());
        self.persist(&map)?;
        Ok(BindingStatus { bound: true, base_url: Some(binding.base_url), auth_scheme: Some(auth), has_secret })
    }

    pub fn unbind(&self, provider_id: &str) -> AppResult<()> {
        validate_provider_id(provider_id)?;
        self.store.delete(&account(provider_id))?;
        let mut map = self.map.lock().map_err(|_| AppError::internal("verrou empoisonné"))?;
        map.remove(provider_id);
        self.persist(&map)
    }

    pub fn status(&self, provider_id: &str) -> BindingStatus {
        let map = self.map.lock().ok();
        match map.as_ref().and_then(|m| m.get(provider_id)) {
            Some(b) => BindingStatus { bound: true, base_url: Some(b.base_url.clone()), auth_scheme: Some(b.auth_scheme), has_secret: b.has_secret },
            None => BindingStatus { bound: false, base_url: None, auth_scheme: None, has_secret: false },
        }
    }

    /// Binding plus the secret, for the HTTP layer only. Never serialized.
    pub fn resolve(&self, provider_id: &str) -> AppResult<(Binding, Option<String>)> {
        let binding = self
            .map
            .lock()
            .map_err(|_| AppError::internal("verrou empoisonné"))?
            .get(provider_id)
            .cloned()
            .ok_or_else(|| AppError::config("Fournisseur non configuré dans la couche sécurisée."))?;
        let secret = if binding.has_secret { self.store.get(&account(provider_id))? } else { None };
        if binding.auth_scheme != AuthScheme::None && secret.is_none() {
            return Err(AppError::new("auth", "Aucune clé API enregistrée pour ce fournisseur."));
        }
        Ok((binding, secret))
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;

    #[derive(Default)]
    pub struct MemoryStore(pub Mutex<HashMap<String, String>>);
    impl SecretStore for MemoryStore {
        fn set(&self, a: &str, s: &str) -> AppResult<()> {
            self.0.lock().unwrap().insert(a.into(), s.into());
            Ok(())
        }
        fn get(&self, a: &str) -> AppResult<Option<String>> {
            Ok(self.0.lock().unwrap().get(a).cloned())
        }
        fn delete(&self, a: &str) -> AppResult<()> {
            self.0.lock().unwrap().remove(a);
            Ok(())
        }
    }

    fn bindings() -> Bindings {
        Bindings::load(None, Box::new(MemoryStore::default()))
    }

    #[test]
    fn key_cannot_follow_a_url_change() {
        let b = bindings();
        b.bind("prv_1", "https://api.openai.com/v1", AuthScheme::Bearer, Some("sk-test-123456")).unwrap();
        // metadata re-bind without key on the same URL keeps the secret
        assert!(b.bind("prv_1", "https://api.openai.com/v1/", AuthScheme::Bearer, None).unwrap().has_secret);
        // moving the URL without re-entering the key is refused
        assert!(b.bind("prv_1", "https://evil.example.com/v1", AuthScheme::Bearer, None).is_err());
        assert!(b.bind("prv_1", "https://api.openai.com/v1", AuthScheme::XApiKey, None).is_err());
        // with the key supplied again it is allowed
        assert!(b.bind("prv_1", "https://other.example.com/v1", AuthScheme::Bearer, Some("sk-new-123456")).is_ok());
        let (binding, secret) = b.resolve("prv_1").unwrap();
        assert_eq!(binding.base_url, "https://other.example.com/v1");
        assert_eq!(secret.as_deref(), Some("sk-new-123456"));
    }

    #[test]
    fn rejects_bad_input() {
        let b = bindings();
        assert!(b.bind("../x", "https://a.com", AuthScheme::Bearer, Some("k123456")).is_err());
        assert!(b.bind("p", "https://a.com", AuthScheme::Bearer, Some("bad key")).is_err());
        assert!(b.bind("p", "https://a.com", AuthScheme::Bearer, Some("   ")).is_err());
        assert!(b.bind("p", "http://a.com", AuthScheme::None, None).is_err());
    }

    #[test]
    fn missing_key_is_an_auth_error_and_none_scheme_needs_no_key() {
        let b = bindings();
        b.bind("p", "https://a.com/v1", AuthScheme::Bearer, None).unwrap();
        assert_eq!(b.resolve("p").unwrap_err().kind, "auth");
        b.bind("local", "http://localhost:11434/v1", AuthScheme::None, None).unwrap();
        assert!(b.resolve("local").unwrap().1.is_none());
        b.unbind("local").unwrap();
        assert!(!b.status("local").bound);
    }
}

#[cfg(test)]
mod os_keychain {
    use super::*;

    /// Touches the real OS keychain: run explicitly with `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn roundtrip_in_os_keychain() {
        let store = OsKeychain;
        let account = "provider:cookcode-selftest";
        store.set(account, "dummy-value-123").unwrap();
        assert_eq!(store.get(account).unwrap().as_deref(), Some("dummy-value-123"));
        store.delete(account).unwrap();
        assert_eq!(store.get(account).unwrap(), None);
    }
}
