//! URL rules shared with `packages/shared/src/url.ts` (see docs/SECURITY.md).
use crate::error::{AppError, AppResult};
use url::{Host, Url};

fn is_local_host(host: &Host<&str>) -> bool {
    match host {
        Host::Ipv4(ip) => ip.is_loopback() || ip.is_private(),
        Host::Ipv6(ip) => ip.is_loopback(),
        Host::Domain(d) => {
            let d = d.to_ascii_lowercase();
            d == "localhost"
                || d.ends_with(".localhost")
                || d.ends_with(".local")
                || d.ends_with(".lan")
                || d.ends_with(".internal")
        }
    }
}

/// Validates and normalizes a provider base URL (no trailing slash).
pub fn validate_base_url(input: &str) -> AppResult<Url> {
    let url = Url::parse(input.trim()).map_err(|_| AppError::config("URL de base invalide."))?;
    match url.scheme() {
        "https" | "http" => {}
        _ => return Err(AppError::config("Seuls http et https sont acceptés.")),
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(AppError::config("L'URL ne doit pas contenir d'identifiants."));
    }
    if url.query().is_some() || url.fragment().is_some() {
        return Err(AppError::config("L'URL de base ne doit contenir ni paramètres ni fragment."));
    }
    let host = url.host().ok_or_else(|| AppError::config("L'URL doit contenir un hôte."))?;
    if url.scheme() == "http" && !is_local_host(&host) {
        return Err(AppError::config("HTTP non chiffré n'est autorisé que pour les serveurs locaux."));
    }
    let mut normalized = url.clone();
    let path = url.path().trim_end_matches('/').to_string();
    normalized.set_path(if path.is_empty() { "/" } else { &path });
    Ok(normalized)
}

/// True when `target` is the bound base URL or a sub-path of it, on the very
/// same origin. Dot segments are resolved by the URL parser first, so
/// `/v1/../admin` cannot escape the prefix.
pub fn is_within_base(base: &Url, target: &str) -> bool {
    let Ok(t) = Url::parse(target) else { return false };
    if t.scheme() != base.scheme()
        || t.host_str() != base.host_str()
        || t.port_or_known_default() != base.port_or_known_default()
        || !t.username().is_empty()
        || t.password().is_some()
        || t.fragment().is_some()
    {
        return false;
    }
    let base_path = base.path().trim_end_matches('/');
    let path = t.path();
    base_path.is_empty() || path == base_path || path.starts_with(&format!("{base_path}/"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_base_urls() {
        assert_eq!(validate_base_url("https://api.openai.com/v1/").unwrap().as_str(), "https://api.openai.com/v1");
        assert!(validate_base_url("http://localhost:11434/v1").is_ok());
        assert!(validate_base_url("http://192.168.1.4:1234/v1").is_ok());
        assert!(validate_base_url("http://api.example.com").is_err());
        assert!(validate_base_url("https://u:p@api.example.com").is_err());
        assert!(validate_base_url("https://api.example.com/v1?x=1").is_err());
        assert!(validate_base_url("file:///etc/passwd").is_err());
    }

    #[test]
    fn keeps_requests_under_the_bound_prefix() {
        let base = validate_base_url("https://api.example.com/v1").unwrap();
        assert!(is_within_base(&base, "https://api.example.com/v1/models"));
        assert!(is_within_base(&base, "https://api.example.com/v1/models/x:streamGenerateContent?alt=sse"));
        assert!(!is_within_base(&base, "https://api.example.com/v1-evil/models"));
        assert!(!is_within_base(&base, "https://api.example.com/v1/../admin"));
        assert!(!is_within_base(&base, "https://evil.com/v1/models"));
        assert!(!is_within_base(&base, "http://api.example.com/v1/models"));
        assert!(!is_within_base(&base, "https://api.example.com:8443/v1/models"));
        assert!(!is_within_base(&base, "https://api.example.com.evil.com/v1/models"));
        let root = validate_base_url("https://api.deepseek.com").unwrap();
        assert!(is_within_base(&root, "https://api.deepseek.com/chat/completions"));
    }
}
