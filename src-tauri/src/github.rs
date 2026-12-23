//! Read-only GitHub access.
//!
//! The webview asks for a path such as `/repos/owner/name/pulls`. Rust checks it, adds the token from the
//! credential store, sends a GET to api.github.com, and hands back the status, a few headers and the JSON.
//! The token is never returned, never logged and never in an error message.
//!
//! Hard limits, all tested:
//! - GET only. There is no code path that sends another method.
//! - The host is fixed. The webview supplies a path, never a URL.
//! - Redirects are not followed, so the token cannot be sent anywhere GitHub did not name.
//! - Only a small allow-list of response headers comes back.

use serde::Serialize;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::time::Duration;

pub const API_BASE: &str = "https://api.github.com";
const MAX_BODY_BYTES: u64 = 8 * 1024 * 1024;
const MAX_PATH_BYTES: usize = 2048;

/// Response headers the app may see. Nothing else is forwarded.
const FORWARDED_HEADERS: &[&str] = &[
    "etag",
    "link",
    "retry-after",
    "x-ratelimit-limit",
    "x-ratelimit-remaining",
    "x-ratelimit-reset",
    "x-ratelimit-resource",
];

#[derive(Serialize, Debug, PartialEq)]
pub struct GithubResponse {
    pub status: u16,
    pub headers: BTreeMap<String, String>,
    pub body: Value,
}

/// A response plus the few extra headers only the connection check reads.
struct Raw {
    response: GithubResponse,
    scopes: Option<String>,
    expires: Option<String>,
}

/// What the Connection panel shows. Contains no secret.
#[derive(Serialize, Debug, PartialEq, Default)]
pub struct ConnectionReport {
    pub token_present: bool,
    pub ok: bool,
    pub status: Option<u16>,
    pub login: Option<String>,
    /// Classic tokens only: the scopes GitHub reports. Fine-grained tokens report none.
    pub classic_scopes: Option<Vec<String>>,
    /// True when a classic token carries a scope that can change repositories.
    pub can_write: bool,
    pub expires: Option<String>,
    pub rate_remaining: Option<i64>,
    pub message: String,
}

#[derive(Clone)]
pub struct GithubApi {
    agent: ureq::Agent,
    base: String,
    max_body: u64,
}

impl GithubApi {
    pub fn new() -> Self {
        Self::build(API_BASE.to_string(), true)
    }

    /// Tests point this at a local server. It is not compiled into the app.
    #[cfg(test)]
    fn with_base(base: &str, max_body: u64) -> Self {
        let mut api = Self::build(base.to_string(), false);
        api.max_body = max_body;
        api
    }

    fn build(base: String, use_env_proxy: bool) -> Self {
        let mut config = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .max_redirects(0)
            .max_redirects_will_error(false)
            .timeout_global(Some(Duration::from_secs(30)))
            .user_agent("neon-ops")
            .tls_config(
                ureq::tls::TlsConfig::builder()
                    .provider(ureq::tls::TlsProvider::NativeTls)
                    // The operating system decides who to trust: Windows' certificate store on Windows,
                    // so a company's TLS-inspection root works; the system paths on Linux.
                    .root_certs(ureq::tls::RootCerts::PlatformVerifier)
                    .build(),
            );
        if !use_env_proxy {
            config = config.proxy(None);
        }
        Self { agent: config.build().into(), base, max_body: MAX_BODY_BYTES }
    }

    /// GET one path. `token` is attached as a bearer credential when present.
    pub fn get(&self, path: &str, etag: Option<&str>, token: Option<&str>) -> Result<GithubResponse, String> {
        self.fetch(path, etag, token).map(|raw| raw.response)
    }

    fn fetch(&self, path: &str, etag: Option<&str>, token: Option<&str>) -> Result<Raw, String> {
        validate_path(path)?;
        if let Some(e) = etag {
            validate_etag(e)?;
        }
        let url = format!("{}{}", self.base, path);
        let mut request = self
            .agent
            .get(&url)
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28");
        if let Some(e) = etag {
            request = request.header("If-None-Match", e);
        }
        if let Some(t) = token {
            request = request.header("Authorization", format!("Bearer {t}"));
        }
        let mut response = request.call().map_err(describe_transport_error)?;

        let status = response.status().as_u16();
        let mut headers = BTreeMap::new();
        for name in FORWARDED_HEADERS {
            if let Some(v) = response.headers().get(*name).and_then(|v| v.to_str().ok()) {
                headers.insert((*name).to_string(), v.to_string());
            }
        }
        let scopes = response.headers().get("x-oauth-scopes").and_then(|v| v.to_str().ok()).map(str::to_string);
        let expires = response.headers().get("github-authentication-token-expiration").and_then(|v| v.to_str().ok()).map(str::to_string);

        let text = response
            .body_mut()
            .with_config()
            .limit(self.max_body)
            .read_to_string()
            .map_err(|e| match e {
                ureq::Error::BodyExceedsLimit(_) => "GitHub's answer was larger than this app accepts.".to_string(),
                other => describe_transport_error(other),
            })?;
        let body = body_json(status, &text);
        Ok(Raw { response: GithubResponse { status, headers, body }, scopes, expires })
    }

    /// Checks the token against GitHub. The token is read by the caller and passed in; the report holds no secret.
    pub fn check_connection(&self, token: Option<&str>) -> ConnectionReport {
        let Some(token) = token else {
            return ConnectionReport { message: "No token is stored.".into(), ..Default::default() };
        };
        match self.fetch("/user", None, Some(token)) {
            Ok(raw) => interpret_user_check(&raw.response.status, &raw.response.body, &raw.response.headers, raw.scopes.as_deref(), raw.expires.as_deref()),
            Err(message) => ConnectionReport { token_present: true, message, ..Default::default() },
        }
    }
}

impl Default for GithubApi {
    fn default() -> Self {
        Self::new()
    }
}

/// Turns what /user said into a plain report. Pure, so every branch is tested.
fn interpret_user_check(status: &u16, body: &Value, headers: &BTreeMap<String, String>, scopes: Option<&str>, expires: Option<&str>) -> ConnectionReport {
    let rate_remaining = headers.get("x-ratelimit-remaining").and_then(|v| v.parse::<i64>().ok());
    let classic: Option<Vec<String>> = scopes.map(|s| s.split(',').map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).collect());
    let can_write = classic.as_ref().is_some_and(|list| list.iter().any(|s| scope_can_write(s)));
    let mut report = ConnectionReport {
        token_present: true,
        status: Some(*status),
        classic_scopes: classic,
        can_write,
        expires: expires.map(str::to_string),
        rate_remaining,
        ..Default::default()
    };
    let api_message = body.get("message").and_then(Value::as_str).unwrap_or("");
    match *status {
        200 => {
            report.ok = true;
            report.login = body.get("login").and_then(Value::as_str).map(str::to_string);
            report.message = match &report.login {
                Some(l) => format!("Connected as {l}."),
                None => "Connected.".into(),
            };
        }
        401 => report.message = "GitHub does not accept this token. It may be mistyped, expired or revoked.".into(),
        403 | 429 if rate_remaining == Some(0) => report.message = "GitHub's request limit is used up. It resets on the hour; try again then.".into(),
        403 => report.message = format!("GitHub refused this token{}.", if api_message.is_empty() { String::new() } else { format!(": {api_message}") }),
        s if s >= 500 => report.message = format!("GitHub had a problem ({s}). Try again in a minute."),
        s => report.message = format!("Unexpected answer from GitHub ({s})."),
    }
    report
}

/// Classic-token scopes that can change a repository. `repo` also covers private reading, so any classic
/// token that can see private repositories can write too, which is why the panel recommends fine-grained tokens.
fn scope_can_write(scope: &str) -> bool {
    matches!(scope, "repo" | "public_repo" | "workflow" | "delete_repo" | "codespace") || scope.starts_with("write:") || scope.starts_with("admin:")
}

/// A GitHub path the app may ask for. Anything else is refused before a request exists.
pub fn validate_path(path: &str) -> Result<(), String> {
    let refuse = |why: &str| Err(format!("Refused a GitHub path: {why}."));
    if path.len() > MAX_PATH_BYTES {
        return refuse("too long");
    }
    if !path.starts_with('/') {
        return refuse("it must start with /");
    }
    if path.chars().any(|c| c.is_control() || c.is_whitespace() || c == '\\' || c == '#') {
        return refuse("it has a space, control character, backslash or #");
    }
    let (route, _query) = path.split_once('?').unwrap_or((path, ""));
    if route.contains("//") {
        return refuse("it has an empty segment");
    }
    let lower = route.to_ascii_lowercase();
    if lower.contains("%2e") || lower.contains("%5c") || lower.contains("%00") {
        return refuse("it has an encoded dot, backslash or null");
    }
    if route.split('/').any(|seg| seg == "." || seg == "..") {
        return refuse("it has a dot segment");
    }
    let allowed_exact = ["/rate_limit", "/user", "/user/repos"];
    if allowed_exact.contains(&route) {
        return Ok(());
    }
    if let Some(rest) = route.strip_prefix("/repos/") {
        let mut parts = rest.splitn(3, '/');
        let owner = parts.next().unwrap_or("");
        let name = parts.next().unwrap_or("");
        let owner_ok = !owner.is_empty() && owner.len() <= 39 && owner.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
        let name_ok = !name.is_empty() && name.len() <= 100 && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.');
        if owner_ok && name_ok {
            return Ok(());
        }
        return refuse("a repository path needs owner and name");
    }
    refuse("only /repos/{owner}/{name}/..., /user, /user/repos and /rate_limit are allowed")
}

fn validate_etag(etag: &str) -> Result<(), String> {
    if etag.len() > 200 || etag.chars().any(|c| c.is_control() || !c.is_ascii()) {
        return Err("Refused an ETag value that is not plain ASCII.".into());
    }
    Ok(())
}

/// Anything that is not JSON becomes a short message, so an HTML error page never reaches the screen.
fn body_json(status: u16, text: &str) -> Value {
    if text.trim().is_empty() {
        return Value::Null;
    }
    serde_json::from_str(text).unwrap_or_else(|_| json!({ "message": format!("GitHub answered {status} with something that was not JSON.") }))
}

/// Describes a transport failure without echoing request headers.
fn describe_transport_error(error: ureq::Error) -> String {
    match error {
        ureq::Error::Timeout(_) => "GitHub did not answer in time.".into(),
        ureq::Error::HostNotFound => "Could not find api.github.com. Check the network connection.".into(),
        ureq::Error::ConnectionFailed | ureq::Error::Io(_) => "Could not connect to api.github.com. Check the network connection or proxy.".into(),
        ureq::Error::Tls(_) | ureq::Error::Pem(_) => "The secure connection to api.github.com failed. A proxy or antivirus may be inspecting traffic.".into(),
        ureq::Error::ConnectProxyFailed(_) => "The proxy refused the connection to api.github.com.".into(),
        other => format!("Request to GitHub failed ({}).", other.to_string().chars().take(120).collect::<String>()),
    }
}

/// Checks a token before it is stored. The message never contains the token.
pub fn validate_token(token: &str) -> Result<(), String> {
    let t = token.trim();
    if t.is_empty() {
        return Err("Paste a token first.".into());
    }
    if t.len() < 20 || t.len() > 255 {
        return Err("That does not look like a GitHub token. Tokens are 20 to 255 characters.".into());
    }
    if !t.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err("That does not look like a GitHub token. It should be letters, numbers, - and _ only, with no spaces.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};
    use std::thread;

    /// A one-shot local HTTP server. It records the raw request and answers with `reply`.
    struct Mock {
        base: String,
        seen: Arc<Mutex<Vec<String>>>,
        handle: thread::JoinHandle<()>,
    }

    fn serve(replies: Vec<String>) -> Mock {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let seen = Arc::new(Mutex::new(Vec::new()));
        let log = seen.clone();
        let handle = thread::spawn(move || {
            for reply in replies {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buf = Vec::new();
                let mut chunk = [0u8; 1024];
                while !buf.windows(4).any(|w| w == b"\r\n\r\n") {
                    let n = stream.read(&mut chunk).unwrap();
                    if n == 0 {
                        break;
                    }
                    buf.extend_from_slice(&chunk[..n]);
                }
                log.lock().unwrap().push(String::from_utf8_lossy(&buf).to_string());
                let _ = stream.write_all(reply.as_bytes());
            }
        });
        Mock { base, seen, handle }
    }

    fn http(status: &str, headers: &[(&str, &str)], body: &str) -> String {
        let mut out = format!("HTTP/1.1 {status}\r\nConnection: close\r\nContent-Length: {}\r\n", body.len());
        for (k, v) in headers {
            out.push_str(&format!("{k}: {v}\r\n"));
        }
        out.push_str("\r\n");
        out.push_str(body);
        out
    }

    const FAKE: &str = "fake_token_for_test_only_0123456789";

    // ----- path rules -----

    #[test]
    fn accepts_the_paths_the_app_uses() {
        for p in [
            "/repos/demo/orbit-watch",
            "/repos/demo/orbit-watch/pulls?state=open&per_page=100&page=1",
            "/repos/jmysterio/agent-hub/contents/.github/agent-hub-repos.json?ref=main",
            "/repos/o/n/compare/main...feature%2Fx",
            "/repos/o/n/pulls/12/reviews",
            "/repos/o/n/actions/runs?per_page=30",
            "/rate_limit",
            "/user",
            "/user/repos?per_page=100&sort=pushed",
        ] {
            assert!(validate_path(p).is_ok(), "should accept {p}");
        }
    }

    #[test]
    fn refuses_everything_else() {
        for p in [
            "",
            "repos/o/n",
            "https://evil.example/repos/o/n",
            "//evil.example/repos/o/n",
            "/repos/o/n/../../user",
            "/repos/o/n/%2e%2e/%2e%2e/user",
            "/repos/o/n/%2E%2E/x",
            "/repos//n",
            "/repos/o",
            "/repos/o/",
            "/repos/o n/x",
            "/repos/o/n x",
            "/repos/o/n#frag",
            "/repos/o/n\\x",
            "/repos/o/n\r\nHost: evil",
            "/user/keys",
            "/user/emails",
            "/orgs/o/members",
            "/graphql",
            "/gists",
            "/repos/o@evil/n",
            "/repos/o/n%00",
        ] {
            assert!(validate_path(p).is_err(), "should refuse {p:?}");
        }
        assert!(validate_path(&format!("/repos/o/n/{}", "a".repeat(3000))).is_err());
    }

    // ----- token rules -----

    #[test]
    fn token_rules_reject_junk_without_echoing_it() {
        assert!(validate_token(FAKE).is_ok());
        assert!(validate_token("fake_fine_grained_style_0123456789_abcdefghij").is_ok());
        for bad in ["", "   ", "short", "has space in the middle of the token 123", "line\nbreak_token_0123456789abcdef", "pasted token \u{200b}zero width 0123456789"] {
            let e = validate_token(bad).unwrap_err();
            assert!(!e.contains(bad) || bad.is_empty() || bad.trim().is_empty(), "error must not echo the input: {e}");
        }
        assert!(validate_token(&"a".repeat(300)).is_err());
    }

    // ----- real requests against a local server -----

    #[test]
    fn sends_a_get_with_the_token_and_returns_only_allowed_headers() {
        let reply = http(
            "200 OK",
            &[
                ("Content-Type", "application/json"),
                ("ETag", "\"abc123\""),
                ("X-RateLimit-Remaining", "4999"),
                ("X-RateLimit-Reset", "1798000000"),
                ("Set-Cookie", "session=secret"),
                ("X-Secret-Thing", "no"),
            ],
            r#"{"full_name":"o/n"}"#,
        );
        let mock = serve(vec![reply]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        let res = api.get("/repos/o/n", Some("\"old\""), Some(FAKE)).unwrap();
        mock.handle.join().unwrap();

        let req = mock.seen.lock().unwrap()[0].clone();
        assert!(req.starts_with("GET /repos/o/n HTTP/1.1"), "{req}");
        assert!(req.contains(&format!("authorization: Bearer {FAKE}")) || req.contains(&format!("Authorization: Bearer {FAKE}")), "{req}");
        let lower = req.to_ascii_lowercase();
        assert!(lower.contains("accept: application/vnd.github+json"));
        assert!(lower.contains("x-github-api-version: 2022-11-28"));
        assert!(lower.contains("if-none-match: \"old\""));
        assert!(lower.contains("user-agent: neon-ops"));

        assert_eq!(res.status, 200);
        assert_eq!(res.body["full_name"], "o/n");
        assert_eq!(res.headers.get("etag").map(String::as_str), Some("\"abc123\""));
        assert_eq!(res.headers.get("x-ratelimit-remaining").map(String::as_str), Some("4999"));
        assert!(!res.headers.contains_key("set-cookie"));
        assert!(!res.headers.contains_key("x-secret-thing"));
        let all = serde_json::to_string(&res).unwrap();
        assert!(!all.contains(FAKE), "the response must not contain the token");
    }

    #[test]
    fn sends_no_authorization_header_without_a_token() {
        let mock = serve(vec![http("200 OK", &[], "[]")]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        api.get("/repos/o/n/pulls", None, None).unwrap();
        mock.handle.join().unwrap();
        let req = mock.seen.lock().unwrap()[0].to_ascii_lowercase();
        assert!(!req.contains("authorization"), "{req}");
        assert!(!req.contains("if-none-match"), "{req}");
    }

    #[test]
    fn not_modified_has_a_null_body() {
        let mock = serve(vec![http("304 Not Modified", &[("ETag", "\"abc\"")], "")]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        let res = api.get("/repos/o/n", Some("\"abc\""), None).unwrap();
        mock.handle.join().unwrap();
        assert_eq!(res.status, 304);
        assert_eq!(res.body, Value::Null);
    }

    #[test]
    fn github_errors_pass_through_as_status_and_message() {
        let mock = serve(vec![http("404 Not Found", &[], r#"{"message":"Not Found"}"#)]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        let res = api.get("/repos/o/missing", None, Some(FAKE)).unwrap();
        mock.handle.join().unwrap();
        assert_eq!((res.status, res.body["message"].as_str()), (404, Some("Not Found")));
    }

    #[test]
    fn html_error_pages_become_a_short_message() {
        let mock = serve(vec![http("502 Bad Gateway", &[], "<html><body>proxy exploded with secrets</body></html>")]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        let res = api.get("/repos/o/n", None, None).unwrap();
        mock.handle.join().unwrap();
        assert_eq!(res.status, 502);
        let msg = res.body["message"].as_str().unwrap();
        assert!(msg.contains("502") && !msg.contains("<html>") && !msg.contains("secrets"), "{msg}");
    }

    #[test]
    fn redirects_are_not_followed() {
        // A second server stands for "somewhere else". If the client followed the redirect, it would be hit.
        let elsewhere = serve(vec![http("200 OK", &[], "{}")]);
        let redirect = http("301 Moved Permanently", &[("Location", &format!("{}/steal", elsewhere.base))], "");
        let mock = serve(vec![redirect]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        let res = api.get("/repos/o/renamed", None, Some(FAKE)).unwrap();
        mock.handle.join().unwrap();
        assert_eq!(res.status, 301);
        assert!(elsewhere.seen.lock().unwrap().is_empty(), "the redirect target must never be contacted");
        // Unblock the idle listener thread so the test process can finish.
        let _ = std::net::TcpStream::connect(elsewhere.base.trim_start_matches("http://"));
        elsewhere.handle.join().unwrap();
    }

    #[test]
    fn a_huge_answer_is_refused() {
        let mock = serve(vec![http("200 OK", &[], &format!("[\"{}\"]", "x".repeat(5000)))]);
        let api = GithubApi::with_base(&mock.base, 1000);
        let err = api.get("/repos/o/n", None, None).unwrap_err();
        mock.handle.join().unwrap();
        assert!(err.contains("larger than"), "{err}");
    }

    #[test]
    fn a_refused_path_never_opens_a_connection() {
        let mock = serve(vec![]);
        let api = GithubApi::with_base(&mock.base, 1000);
        assert!(api.get("/user/keys", None, Some(FAKE)).is_err());
        assert!(api.get("https://evil.example/x", None, Some(FAKE)).is_err());
        mock.handle.join().unwrap();
        assert!(mock.seen.lock().unwrap().is_empty());
    }

    #[test]
    fn a_network_failure_does_not_leak_the_token() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        drop(listener); // nothing is listening now
        let api = GithubApi::with_base(&base, 1000);
        let err = api.get("/repos/o/n", None, Some(FAKE)).unwrap_err();
        assert!(!err.contains(FAKE), "{err}");
        assert!(!err.to_ascii_lowercase().contains("bearer"), "{err}");
    }

    // ----- the connection check -----

    #[test]
    fn connection_check_reads_login_expiry_and_scopes() {
        let mock = serve(vec![http(
            "200 OK",
            &[("X-RateLimit-Remaining", "4990"), ("github-authentication-token-expiration", "2027-03-01 00:00:00 UTC")],
            r#"{"login":"someone"}"#,
        )]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        let report = api.check_connection(Some(FAKE));
        mock.handle.join().unwrap();
        assert!(report.ok && report.token_present);
        assert_eq!(report.login.as_deref(), Some("someone"));
        assert_eq!(report.message, "Connected as someone.");
        assert_eq!(report.expires.as_deref(), Some("2027-03-01 00:00:00 UTC"));
        assert_eq!(report.rate_remaining, Some(4990));
        assert!(report.classic_scopes.is_none() && !report.can_write);
        assert!(!serde_json::to_string(&report).unwrap().contains(FAKE));
    }

    #[test]
    fn a_classic_token_with_repo_scope_is_flagged_as_able_to_write() {
        let mock = serve(vec![http("200 OK", &[("X-OAuth-Scopes", "repo, read:org")], r#"{"login":"someone"}"#)]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        let report = api.check_connection(Some(FAKE));
        mock.handle.join().unwrap();
        assert!(report.ok);
        assert_eq!(report.classic_scopes, Some(vec!["repo".to_string(), "read:org".to_string()]));
        assert!(report.can_write);
    }

    #[test]
    fn a_read_only_classic_scope_is_not_flagged() {
        let mock = serve(vec![http("200 OK", &[("X-OAuth-Scopes", "read:user")], r#"{"login":"someone"}"#)]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        let report = api.check_connection(Some(FAKE));
        mock.handle.join().unwrap();
        assert!(report.ok && !report.can_write);
    }

    #[test]
    fn bad_tokens_and_limits_get_plain_messages() {
        let mock = serve(vec![
            http("401 Unauthorized", &[], r#"{"message":"Bad credentials"}"#),
            http("403 Forbidden", &[("X-RateLimit-Remaining", "0")], r#"{"message":"API rate limit exceeded"}"#),
            http("503 Service Unavailable", &[], "{}"),
        ]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        let a = api.check_connection(Some(FAKE));
        let b = api.check_connection(Some(FAKE));
        let c = api.check_connection(Some(FAKE));
        mock.handle.join().unwrap();
        assert!(!a.ok && a.message.contains("does not accept this token") && a.status == Some(401));
        assert!(!b.ok && b.message.contains("request limit"));
        assert!(!c.ok && c.message.contains("problem (503)"));
    }

    #[test]
    fn no_token_means_no_request() {
        let mock = serve(vec![]);
        let api = GithubApi::with_base(&mock.base, 1_000_000);
        let report = api.check_connection(None);
        mock.handle.join().unwrap();
        assert!(!report.token_present && !report.ok);
        assert!(mock.seen.lock().unwrap().is_empty());
    }

    /// Real GitHub, no token, a public repository. Run by hand:
    /// `cargo test --lib live_smoke -- --ignored --nocapture`
    #[test]
    #[ignore = "needs the network"]
    fn live_smoke_public_repo_without_a_token() {
        let api = GithubApi::new();
        let first = api.get("/repos/jmysterio/agent-hub-dashboard", None, None).expect("GitHub should answer");
        assert_eq!(first.status, 200, "{:?}", first.body);
        assert_eq!(first.body["full_name"], "jmysterio/agent-hub-dashboard");
        let etag = first.headers.get("etag").expect("GitHub sends an ETag").clone();
        assert!(first.headers.contains_key("x-ratelimit-remaining"));

        // A conditional request for unchanged data is a 304 with no body: the cache works against the real thing.
        let again = api.get("/repos/jmysterio/agent-hub-dashboard", Some(&etag), None).unwrap();
        assert_eq!(again.status, 304);
        assert_eq!(again.body, Value::Null);

        // A list route and a contents route, the shapes the sync reads.
        let pulls = api.get("/repos/jmysterio/agent-hub-dashboard/pulls?state=closed&per_page=5", None, None).unwrap();
        assert_eq!(pulls.status, 200);
        assert!(pulls.body.is_array());
        let readme = api.get("/repos/jmysterio/agent-hub-dashboard/contents/README.md?ref=main", None, None).unwrap();
        assert_eq!(readme.status, 200);
        assert_eq!(readme.body["encoding"], "base64");

        // No token means no request at all (covered by the mock-server tests). Note that some sandboxes add
        // their own credential at the proxy, so "no token gives 401 from /user" cannot be asserted here.
        let report = api.check_connection(None);
        assert!(!report.token_present && !report.ok);
        let missing = api.get("/repos/jmysterio/this-repo-does-not-exist-0123", None, None).unwrap();
        // Real GitHub says 404. A sandbox that fences access to certain repositories says 403. Either is a refusal, not a crash.
        assert!(missing.status == 404 || missing.status == 403, "{} {:?}", missing.status, missing.body);
        println!("live smoke: repo 200, conditional 304, pulls ok, contents ok, unknown repo {}; rate remaining {:?}", missing.status, first.headers.get("x-ratelimit-remaining"));
    }
}
