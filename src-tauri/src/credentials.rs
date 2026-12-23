//! Secure credential access.
//!
//! The frontend never receives a secret. It can ask whether the GitHub token is present
//! (`credential_status`) and run a round-trip test with a throwaway value (`credential_selftest`).
//! There is deliberately no command that stores or returns the real token in this build:
//! NEON//OPS v1 runs in fixture mode only.
//!
//! On Windows the store is Windows Credential Manager. Everywhere else, and in tests,
//! the store is in memory and says so, so nobody mistakes it for secure storage.

use keyring_core::{CredentialStore, Entry};
use serde::Serialize;
use std::sync::Arc;

pub const SERVICE: &str = "neon-ops";
pub const GITHUB_ACCOUNT: &str = "github-token";
pub const SELFTEST_ACCOUNT: &str = "selftest";

pub struct Credentials {
    store: Arc<CredentialStore>,
    pub store_name: &'static str,
    pub secure: bool,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct CredentialStatus {
    pub store: String,
    pub secure: bool,
    pub token_present: bool,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct SelfTestStep {
    pub name: String,
    pub ok: bool,
    pub detail: String,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct SelfTestReport {
    pub store: String,
    pub secure: bool,
    pub passed: bool,
    pub steps: Vec<SelfTestStep>,
}

impl Credentials {
    pub fn with_store(store: Arc<CredentialStore>, store_name: &'static str, secure: bool) -> Self {
        Self { store, store_name, secure }
    }

    /// The platform store: Windows Credential Manager on Windows, in memory elsewhere.
    pub fn platform() -> Result<Self, String> {
        #[cfg(windows)]
        {
            let store = windows_native_keyring_store::Store::new().map_err(|e| e.to_string())?;
            Ok(Self::with_store(store, "Windows Credential Manager", true))
        }
        #[cfg(not(windows))]
        {
            let store = keyring_core::mock::Store::new().map_err(|e| e.to_string())?;
            Ok(Self::with_store(store, "in-memory (not secure, development only)", false))
        }
    }

    fn entry(&self, account: &str) -> Result<Entry, String> {
        self.store.build(SERVICE, account, None).map_err(|e| e.to_string())
    }

    pub fn status(&self) -> Result<CredentialStatus, String> {
        let token_present = match self.entry(GITHUB_ACCOUNT)?.get_password() {
            Ok(_) => true,
            Err(keyring_core::Error::NoEntry) => false,
            Err(e) => return Err(e.to_string()),
        };
        Ok(CredentialStatus { store: self.store_name.to_string(), secure: self.secure, token_present })
    }

    /// Write, read back, delete and re-read a throwaway value. Never touches the GitHub token entry.
    pub fn selftest(&self, nonce: &str) -> SelfTestReport {
        let probe = format!("neon-ops-selftest-{nonce}");
        let mut steps: Vec<SelfTestStep> = Vec::new();
        let mut step = |name: &str, result: Result<String, String>| {
            let (ok, detail) = match result {
                Ok(d) => (true, d),
                Err(e) => (false, e),
            };
            steps.push(SelfTestStep { name: name.to_string(), ok, detail });
            ok
        };

        let entry = match self.entry(SELFTEST_ACCOUNT) {
            Ok(e) => e,
            Err(e) => {
                step("open entry", Err(e));
                return self.report(steps);
            }
        };
        step("open entry", Ok(format!("service {SERVICE}, account {SELFTEST_ACCOUNT}")));

        if !step("write", entry.set_password(&probe).map(|_| "stored a throwaway value".into()).map_err(|e| e.to_string())) {
            return self.report(steps);
        }
        let read = entry.get_password().map_err(|e| e.to_string());
        let matches = matches!(&read, Ok(v) if *v == probe);
        step("read back", if matches { Ok("value matches".into()) } else { Err(read.err().unwrap_or_else(|| "value differs".into())) });
        step("delete", entry.delete_credential().map(|_| "removed".into()).map_err(|e| e.to_string()));
        let gone = matches!(entry.get_password(), Err(keyring_core::Error::NoEntry));
        step("gone after delete", if gone { Ok("entry no longer exists".into()) } else { Err("entry still readable".into()) });
        self.report(steps)
    }

    fn report(&self, steps: Vec<SelfTestStep>) -> SelfTestReport {
        let passed = !steps.is_empty() && steps.iter().all(|s| s.ok);
        SelfTestReport { store: self.store_name.to_string(), secure: self.secure, passed, steps }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mock() -> Credentials {
        Credentials::with_store(keyring_core::mock::Store::new().unwrap(), "mock", false)
    }

    #[test]
    fn status_reports_absent_token_without_error() {
        let c = mock();
        assert_eq!(c.status().unwrap(), CredentialStatus { store: "mock".into(), secure: false, token_present: false });
    }

    #[test]
    fn status_reports_present_token_and_never_returns_it() {
        let c = mock();
        c.entry(GITHUB_ACCOUNT).unwrap().set_password("fake-value-for-test-only").unwrap();
        let status = c.status().unwrap();
        assert!(status.token_present);
        let json = serde_json::to_string(&status).unwrap();
        assert!(!json.contains("fake-value-for-test-only"), "status must not carry the secret: {json}");
    }

    #[test]
    fn selftest_round_trips_and_cleans_up() {
        let c = mock();
        let report = c.selftest("t1");
        assert!(report.passed, "{report:?}");
        assert_eq!(report.steps.len(), 5);
        assert!(matches!(c.entry(SELFTEST_ACCOUNT).unwrap().get_password(), Err(keyring_core::Error::NoEntry)));
    }

    #[test]
    fn selftest_never_touches_the_github_token_entry() {
        let c = mock();
        c.entry(GITHUB_ACCOUNT).unwrap().set_password("keep-me").unwrap();
        assert!(c.selftest("t2").passed);
        assert_eq!(c.entry(GITHUB_ACCOUNT).unwrap().get_password().unwrap(), "keep-me");
    }

    #[test]
    fn selftest_report_never_contains_the_probe_value() {
        let report = mock().selftest("t3");
        let json = serde_json::to_string(&report).unwrap();
        assert!(!json.contains("neon-ops-selftest-t3"), "{json}");
    }
}
