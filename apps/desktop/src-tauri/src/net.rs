//! Authenticated HTTP transport for provider APIs.
use crate::error::{redact, AppError, AppResult};
use crate::secrets::{AuthScheme, Bindings};
use crate::urlcheck::{is_within_base, validate_base_url};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Channel;
use tokio::sync::oneshot;

/// Hard cap on a single response body (buffered or streamed).
const MAX_BODY_BYTES: usize = 64 * 1024 * 1024;
const MAX_REQUEST_BODY_BYTES: usize = 32 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS: u64 = 120_000;
const MAX_TIMEOUT_MS: u64 = 600_000;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpRequest {
    pub request_id: String,
    pub provider_id: String,
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum HttpEvent {
    Start { status: u16, headers: HashMap<String, String> },
    Chunk { data: String },
    End,
}

#[derive(Default)]
pub struct InFlight(Mutex<HashMap<String, oneshot::Sender<()>>>);

impl InFlight {
    pub fn cancel(&self, id: &str) -> bool {
        self.0.lock().ok().and_then(|mut m| m.remove(id)).map(|tx| tx.send(()).is_ok()).unwrap_or(false)
    }
}

pub fn build_client() -> reqwest::Client {
    reqwest::Client::builder()
        // Never follow redirects: a redirect could carry the auth header elsewhere.
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(15))
        .user_agent(concat!("CookCode/", env!("CARGO_PKG_VERSION")))
        .build()
        .expect("HTTP client")
}

/// Headers the webview may not set: credentials and transport-level fields.
pub fn is_forbidden_header(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    matches!(
        n.as_str(),
        "authorization" | "x-api-key" | "x-goog-api-key" | "api-key" | "cookie" | "host" | "content-length" | "connection" | "transfer-encoding"
    ) || n.starts_with("proxy-")
        || n.starts_with("sec-")
}

/// Response headers forwarded to the webview (enough for errors & rate limits).
fn is_forwarded_header(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    matches!(
        n.as_str(),
        "content-type" | "retry-after" | "x-request-id" | "request-id" | "link" | "x-oauth-scopes" | "x-accepted-github-permissions"
    ) || n.starts_with("x-ratelimit")
        || n.starts_with("anthropic-ratelimit")
}

/// Incremental UTF-8 decoder: emits complete characters, keeps a partial tail.
#[derive(Default)]
pub struct Utf8Stream {
    pending: Vec<u8>,
}

impl Utf8Stream {
    pub fn push(&mut self, bytes: &[u8]) -> String {
        self.pending.extend_from_slice(bytes);
        let mut out = String::new();
        loop {
            match std::str::from_utf8(&self.pending) {
                Ok(s) => {
                    out.push_str(s);
                    self.pending.clear();
                    return out;
                }
                Err(e) => {
                    let valid = e.valid_up_to();
                    out.push_str(std::str::from_utf8(&self.pending[..valid]).unwrap_or_default());
                    match e.error_len() {
                        // incomplete sequence at the end: wait for more bytes
                        None => {
                            self.pending.drain(..valid);
                            return out;
                        }
                        Some(len) => {
                            out.push('\u{FFFD}');
                            self.pending.drain(..valid + len);
                        }
                    }
                }
            }
        }
    }
    pub fn finish(&mut self) -> String {
        let rest = String::from_utf8_lossy(&self.pending).into_owned();
        self.pending.clear();
        rest
    }
}

fn classify(e: &reqwest::Error) -> &'static str {
    if e.is_timeout() {
        "timeout"
    } else if e.is_connect() || e.is_request() {
        "network"
    } else if e.is_body() || e.is_decode() {
        "invalid_response"
    } else {
        "network"
    }
}

fn describe(e: &reqwest::Error) -> String {
    // Walk the source chain for a useful cause (DNS, TLS, refused…) without the URL.
    // URLs never carry credentials here (keys travel in headers), so they may stay.
    let mut msg = e.to_string();
    let mut src = std::error::Error::source(e);
    while let Some(s) = src {
        msg = format!("{msg} — {s}");
        src = s.source();
    }
    msg
}

pub async fn execute(
    client: &reqwest::Client,
    bindings: &Bindings,
    inflight: &InFlight,
    req: HttpRequest,
    channel: &Channel<HttpEvent>,
) -> AppResult<()> {
    let (binding, secret) = bindings.resolve(&req.provider_id)?;
    let base = validate_base_url(&binding.base_url)?;
    if !is_within_base(&base, &req.url) {
        return Err(AppError::config("Requête refusée : l'URL sort du domaine configuré pour ce fournisseur."));
    }
    let method = match req.method.as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        _ => return Err(AppError::config("Méthode HTTP non autorisée.")),
    };
    if req.body.as_ref().is_some_and(|b| b.len() > MAX_REQUEST_BODY_BYTES) {
        return Err(AppError::config("Requête trop volumineuse."));
    }
    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(DEFAULT_TIMEOUT_MS).clamp(1_000, MAX_TIMEOUT_MS));

    let mut builder = client.request(method, &req.url);
    for (name, value) in &req.headers {
        if is_forbidden_header(name) {
            return Err(AppError::config(format!("En-tête « {name} » interdit.")));
        }
        builder = builder.header(name.as_str(), value.as_str());
    }
    if let Some(key) = secret.as_deref() {
        builder = match binding.auth_scheme {
            AuthScheme::Bearer => builder.bearer_auth(key),
            AuthScheme::XApiKey => builder.header("x-api-key", key),
            AuthScheme::XGoogApiKey => builder.header("x-goog-api-key", key),
            AuthScheme::None => builder,
        };
    }
    if let Some(body) = req.body {
        builder = builder.body(body);
    }

    let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();
    if let Ok(mut m) = inflight.0.lock() {
        m.insert(req.request_id.clone(), cancel_tx);
    }
    let result = async {
        let response = tokio::select! {
            r = tokio::time::timeout(timeout, builder.send()) => match r {
                Err(_) => return Err(AppError::new("timeout", "Le fournisseur n'a pas répondu à temps.")),
                Ok(Err(e)) => return Err(AppError::new(classify(&e), redact(&describe(&e), secret.as_deref()))),
                Ok(Ok(r)) => r,
            },
            _ = &mut cancel_rx => return Err(AppError::new("cancelled", "Requête annulée.")),
        };
        let headers = response
            .headers()
            .iter()
            .filter(|(k, _)| is_forwarded_header(k.as_str()))
            .filter_map(|(k, v)| v.to_str().ok().map(|v| (k.as_str().to_string(), v.to_string())))
            .collect();
        let _ = channel.send(HttpEvent::Start { status: response.status().as_u16(), headers });

        let mut stream = response.bytes_stream();
        let mut decoder = Utf8Stream::default();
        let mut total = 0usize;
        loop {
            // `timeout` acts as an idle timeout between chunks while streaming.
            let next = tokio::select! {
                n = tokio::time::timeout(timeout, stream.next()) => n,
                _ = &mut cancel_rx => return Err(AppError::new("cancelled", "Requête annulée.")),
            };
            match next {
                Err(_) => return Err(AppError::new("timeout", "Flux interrompu : aucune donnée reçue à temps.")),
                Ok(None) => break,
                Ok(Some(Err(e))) => return Err(AppError::new(classify(&e), redact(&describe(&e), secret.as_deref()))),
                Ok(Some(Ok(bytes))) => {
                    total += bytes.len();
                    if total > MAX_BODY_BYTES {
                        return Err(AppError::new("invalid_response", "Réponse trop volumineuse."));
                    }
                    let text = decoder.push(&bytes);
                    if !text.is_empty() {
                        let _ = channel.send(HttpEvent::Chunk { data: redact(&text, secret.as_deref()) });
                    }
                }
            }
        }
        let rest = decoder.finish();
        if !rest.is_empty() {
            let _ = channel.send(HttpEvent::Chunk { data: rest });
        }
        let _ = channel.send(HttpEvent::End);
        Ok(())
    }
    .await;
    if let Ok(mut m) = inflight.0.lock() {
        m.remove(&req.request_id);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utf8_stream_handles_split_characters() {
        let text = "héllo 👋 ça";
        let bytes = text.as_bytes();
        let mut d = Utf8Stream::default();
        let mut out = String::new();
        for chunk in bytes.chunks(1) {
            out.push_str(&d.push(chunk));
        }
        out.push_str(&d.finish());
        assert_eq!(out, text);
    }

    #[test]
    fn utf8_stream_replaces_invalid_bytes() {
        let mut d = Utf8Stream::default();
        assert_eq!(d.push(&[b'a', 0xff, b'b']), "a\u{FFFD}b");
    }

    #[test]
    fn forbids_credential_headers() {
        for h in ["Authorization", "x-api-key", "X-Goog-Api-Key", "Cookie", "Proxy-Authorization", "Host"] {
            assert!(is_forbidden_header(h), "{h}");
        }
        assert!(!is_forbidden_header("anthropic-version"));
        assert!(!is_forbidden_header("content-type"));
    }

    #[test]
    fn forwards_only_useful_response_headers() {
        for h in ["Link", "x-ratelimit-reset", "X-OAuth-Scopes", "retry-after", "x-accepted-github-permissions"] {
            assert!(is_forwarded_header(h), "{h}");
        }
        for h in ["set-cookie", "x-secret", "authorization", "server"] {
            assert!(!is_forwarded_header(h), "{h}");
        }
    }
}

#[cfg(test)]
mod e2e {
    //! Runs `execute` against a real local HTTP server.
    use super::*;
    use crate::secrets::tests::MemoryStore;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex as StdMutex};
    use tauri::ipc::InvokeResponseBody;

    /// Minimal HTTP/1.1 server: records request heads, answers by path.
    fn serve() -> (String, Arc<StdMutex<Vec<String>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = format!("http://{}", listener.local_addr().unwrap());
        let seen = Arc::new(StdMutex::new(Vec::new()));
        let log = seen.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut s = stream.unwrap();
                let mut buf = [0u8; 8192];
                let n = s.read(&mut buf).unwrap_or(0);
                let head = String::from_utf8_lossy(&buf[..n]).to_string();
                log.lock().unwrap().push(head.clone());
                let path = head.split_whitespace().nth(1).unwrap_or("/").to_string();
                let resp = if path.starts_with("/v1/redirect") {
                    "HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:1/steal\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_string()
                } else {
                    let body = "data: {\"choices\":[{\"delta\":{\"content\":\"Bonjour é\"}}]}\n\ndata: [DONE]\n\n";
                    format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nX-Secret: no\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body)
                };
                let _ = s.write_all(resp.as_bytes());
            }
        });
        (addr, seen)
    }

    fn collector() -> (Channel<HttpEvent>, Arc<StdMutex<Vec<String>>>) {
        let events = Arc::new(StdMutex::new(Vec::new()));
        let sink = events.clone();
        let channel = Channel::new(move |body: InvokeResponseBody| {
            if let InvokeResponseBody::Json(json) = body {
                sink.lock().unwrap().push(json);
            }
            Ok(())
        });
        (channel, events)
    }

    fn request(url: String, headers: HashMap<String, String>) -> HttpRequest {
        HttpRequest { request_id: "r1".into(), provider_id: "prv_1".into(), method: "GET".into(), url, headers, body: None, timeout_ms: Some(5_000) }
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn injects_key_streams_and_enforces_rules() {
        let (addr, seen) = serve();
        let bindings = Bindings::load(None, Box::new(MemoryStore::default()));
        bindings.bind("prv_1", &format!("{addr}/v1"), AuthScheme::Bearer, Some("sk-test-abcdef123")).unwrap();
        let client = build_client();
        let inflight = InFlight::default();

        // 1. normal streamed request: key injected by native layer, body delivered
        let (ch, events) = collector();
        execute(&client, &bindings, &inflight, request(format!("{addr}/v1/chat/completions"), HashMap::new()), &ch).await.unwrap();
        let joined = events.lock().unwrap().join("\n");
        assert!(joined.contains("\"status\":200"), "{joined}");
        assert!(joined.contains("Bonjour é"), "{joined}");
        assert!(joined.contains("\"type\":\"end\""));
        assert!(!joined.contains("x-secret"), "non-allowlisted headers must not be forwarded");
        assert!(seen.lock().unwrap()[0].to_lowercase().contains("authorization: bearer sk-test-abcdef123"));

        // 2. URL outside the bound prefix is refused before any network call
        let before = seen.lock().unwrap().len();
        let (ch, _) = collector();
        let err = execute(&client, &bindings, &inflight, request(format!("{addr}/admin"), HashMap::new()), &ch).await.unwrap_err();
        assert_eq!(err.kind, "config");
        assert_eq!(seen.lock().unwrap().len(), before);

        // 3. the webview cannot set its own credentials
        let (ch, _) = collector();
        let h = HashMap::from([("Authorization".to_string(), "Bearer stolen".to_string())]);
        assert!(execute(&client, &bindings, &inflight, request(format!("{addr}/v1/models"), h), &ch).await.is_err());

        // 4. redirects are not followed (the 302 is returned as-is)
        let (ch, events) = collector();
        execute(&client, &bindings, &inflight, request(format!("{addr}/v1/redirect"), HashMap::new()), &ch).await.unwrap();
        assert!(events.lock().unwrap()[0].contains("\"status\":302"));
        assert!(!seen.lock().unwrap().iter().any(|h| h.contains("/steal")));
    }
}
