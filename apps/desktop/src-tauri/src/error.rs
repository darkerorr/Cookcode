use serde::Serialize;

/// Error returned to the webview. `kind` mirrors `ProviderErrorKind` in
/// `@cookcode/shared` so the frontend can normalize it without parsing text.
#[derive(Debug, Clone, Serialize)]
pub struct AppError {
    pub kind: &'static str,
    pub message: String,
}

impl AppError {
    pub fn new(kind: &'static str, message: impl Into<String>) -> Self {
        Self { kind, message: message.into() }
    }
    pub fn config(message: impl Into<String>) -> Self {
        Self::new("config", message)
    }
    pub fn internal(message: impl Into<String>) -> Self {
        Self::new("unknown", message)
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.kind, self.message)
    }
}

impl std::error::Error for AppError {}

pub type AppResult<T> = Result<T, AppError>;

/// Removes `secret` from `text` (provider error bodies sometimes echo keys).
pub fn redact(text: &str, secret: Option<&str>) -> String {
    match secret {
        Some(s) if s.len() >= 6 => text.replace(s, "[redacted]"),
        _ => text.to_string(),
    }
}
