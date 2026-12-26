//! LLM Harbour account: seamless credit balance after login.
//!
//! Login routes (verified live 2026-12-25):
//! - Email/password -> POST https://api.llmharbour.com/auth/login
//!   returns a session token; GET /billing/balance (session auth)
//!   returns the credit balance. Session TTL is 24h server-side;
//!   on expiry the UI asks the user to sign in again. We never call
//!   POST /auth/session (refresh rotates token_version and would
//!   sign the user out of the web console) and never call
//!   POST /auth/logout (revokes every session); logout here only
//!   deletes the locally stored credential.
//! - API key (lh_live_...) -> GET /v1/balance. That endpoint is
//!   prepared in the LLM Harbour backend patch shipped with this
//!   release; until it is deployed the call 404s and the UI says so
//!   plainly (no mock balance, ever).
//!
//! Credentials live in <app config dir>/harbour-account.json
//! (~/.harbour-switch/), owner-only on Unix. Passwords are never
//! stored; secrets are never logged or returned to the frontend.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::Duration;

const API_BASE: &str = "https://api.llmharbour.com";

#[derive(Debug, Default, Serialize, Deserialize)]
struct StoredAccount {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    email: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    session_token: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    api_key: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct HarbourCredit {
    pub logged_in: bool,
    pub email: Option<String>,
    /// "session" | "api_key" | null
    pub source: Option<String>,
    pub available_usd: Option<String>,
    pub currency: Option<String>,
    pub in_debt: bool,
    /// Human-readable problem (expired session, offline, endpoint
    /// not deployed yet...). Balance fields stay null on error.
    pub error: Option<String>,
}

fn store_path() -> PathBuf {
    crate::config::get_app_config_dir().join("harbour-account.json")
}

fn load() -> StoredAccount {
    std::fs::read_to_string(store_path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save(account: &StoredAccount) -> Result<(), String> {
    let path = store_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let body = serde_json::to_string(account).map_err(|e| e.to_string())?;
    std::fs::write(&path, body).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(
            &path,
            std::fs::Permissions::from_mode(0o600),
        );
    }
    Ok(())
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())
}

fn detail_of(body: &serde_json::Value, fallback: &str) -> String {
    body.get("detail")
        .and_then(|v| v.as_str())
        .or_else(|| {
            body.get("error")
                .and_then(|e| e.get("message"))
                .and_then(|v| v.as_str())
        })
        .unwrap_or(fallback)
        .to_string()
}

async fn fetch_balance(account: &StoredAccount) -> HarbourCredit {
    let base = HarbourCredit {
        logged_in: account.session_token.is_some() || account.api_key.is_some(),
        email: account.email.clone(),
        source: None,
        available_usd: None,
        currency: None,
        in_debt: false,
        error: None,
    };
    let (url, token, source) = if let Some(t) = &account.session_token {
        (format!("{API_BASE}/billing/balance"), t.clone(), "session")
    } else if let Some(k) = &account.api_key {
        (format!("{API_BASE}/v1/balance"), k.clone(), "api_key")
    } else {
        return base;
    };
    let mut out = HarbourCredit {
        source: Some(source.to_string()),
        ..base
    };
    let resp = match client() {
        Ok(c) => c.get(&url).bearer_auth(&token).send().await,
        Err(e) => {
            out.error = Some(e);
            return out;
        }
    };
    let resp = match resp {
        Ok(r) => r,
        Err(_) => {
            out.error = Some("offline — could not reach api.llmharbour.com".into());
            return out;
        }
    };
    let status = resp.status();
    let body: serde_json::Value = resp.json().await.unwrap_or_default();
    if status.is_success() {
        out.available_usd = body
            .get("available_usd")
            .and_then(|v| v.as_str().map(str::to_string).or_else(|| v.as_f64().map(|n| n.to_string())));
        out.currency = body
            .get("currency")
            .and_then(|v| v.as_str())
            .map(str::to_string);
        out.in_debt = body
            .get("in_debt")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        if out.available_usd.is_none() {
            out.error = Some("balance response had no available_usd".into());
        }
    } else if status.as_u16() == 401 {
        out.error = Some(if source == "session" {
            "session expired — sign in again".into()
        } else {
            "API key not accepted — check the key".into()
        });
    } else if status.as_u16() == 404 && source == "api_key" {
        out.error = Some(
            "key saved; balance-by-key endpoint not live yet — sign in with email to see credits"
                .into(),
        );
    } else {
        out.error = Some(detail_of(&body, "balance request failed"));
    }
    out
}

#[tauri::command]
pub async fn harbour_credit() -> Result<HarbourCredit, String> {
    Ok(fetch_balance(&load()).await)
}

#[tauri::command]
pub async fn harbour_login(email: String, password: String) -> Result<HarbourCredit, String> {
    let email = email.trim().to_lowercase();
    if email.is_empty() || password.is_empty() {
        return Err("enter your LLM Harbour email and password".into());
    }
    let resp = client()?
        .post(format!("{API_BASE}/auth/login"))
        .json(&serde_json::json!({ "email": email, "password": password }))
        .send()
        .await
        .map_err(|_| "offline — could not reach api.llmharbour.com".to_string())?;
    let status = resp.status();
    let body: serde_json::Value = resp.json().await.unwrap_or_default();
    if !status.is_success() {
        return Err(detail_of(&body, "sign-in failed"));
    }
    let token = body
        .get("session_token")
        .and_then(|v| v.as_str())
        .ok_or("sign-in response had no session token")?
        .to_string();
    let mut account = load();
    account.email = Some(
        body.get("email")
            .and_then(|v| v.as_str())
            .unwrap_or(&email)
            .to_string(),
    );
    account.session_token = Some(token);
    save(&account)?;
    Ok(fetch_balance(&account).await)
}

#[tauri::command]
pub async fn harbour_set_api_key(api_key: String) -> Result<HarbourCredit, String> {
    let key = api_key.trim().to_string();
    if !key.starts_with("lh_live_") {
        return Err("that does not look like an LLM Harbour key (lh_live_...)".into());
    }
    let mut account = load();
    account.api_key = Some(key);
    save(&account)?;
    Ok(fetch_balance(&account).await)
}

#[tauri::command]
pub async fn harbour_logout() -> Result<HarbourCredit, String> {
    // Local only: server logout would revoke the web console too.
    let _ = std::fs::remove_file(store_path());
    Ok(fetch_balance(&StoredAccount::default()).await)
}

/// One-click setup result for the Harbour panel install buttons.
#[derive(Debug, Serialize)]
pub struct HarbourSetupResult {
    /// "done" | "needs_key" | "manual"
    pub status: String,
    pub message: String,
}

fn harbour_settings_config(app: &str, key: &str) -> Option<serde_json::Value> {
    use serde_json::json;
    Some(match app {
        "claude" => json!({"env": {
            "ANTHROPIC_BASE_URL": "https://api.llmharbour.com",
            "ANTHROPIC_AUTH_TOKEN": key,
            "ANTHROPIC_MODEL": "openai/gpt-6.3-astra",
            "ANTHROPIC_DEFAULT_HAIKU_MODEL": "anthropic/claude-haiku-5-5",
            "ANTHROPIC_DEFAULT_SONNET_MODEL": "anthropic/claude-sonnet-5-5",
            "ANTHROPIC_DEFAULT_OPUS_MODEL": "anthropic/claude-opus-5-5",
            "ANTHROPIC_DEFAULT_FABLE_MODEL": "anthropic/claude-fable-5-2"
        }}),
        "codex" => json!({
            "auth": {"OPENAI_API_KEY": key},
            "config": "model_provider = \"custom\"\nmodel = \"openai/gpt-6.3-astra\"\nmodel_reasoning_effort = \"high\"\n\n[model_providers.custom]\nname = \"LLM Harbour\"\nbase_url = \"https://api.llmharbour.com/v1\"\nwire_api = \"responses\"\nrequires_openai_auth = true"
        }),
        "gemini" => json!({"env": {
            "GOOGLE_GEMINI_BASE_URL": "https://api.llmharbour.com/v1",
            "GEMINI_API_KEY": key,
            "GEMINI_MODEL": "google/gemini-3.8-flash"
        }}),
        "opencode" => json!({
            "npm": "@ai-sdk/openai-compatible",
            "name": "LLM Harbour",
            "options": {"baseURL": "https://api.llmharbour.com/v1", "apiKey": key},
            "models": {"openai/gpt-6.3-astra": {"name": "GPT-6.3 Astra"}}
        }),
        _ => return None,
    })
}

/// Apply the LLM Harbour provider preset for `app` using the saved
/// lh_live_ key (never returned to the frontend, never logged):
/// create the provider if missing, then switch to it. Existing
/// config handling/backup is the provider service's own switch logic.
#[tauri::command]
pub async fn harbour_one_click_setup(
    state: tauri::State<'_, crate::store::AppState>,
    app: String,
) -> Result<HarbourSetupResult, String> {
    use std::str::FromStr;
    let Some(key) = load().api_key else {
        return Ok(HarbourSetupResult {
            status: "needs_key".into(),
            message: "Save your lh_live_ key in the credit panel first, then one-click setup applies it.".into(),
        });
    };
    let Some(settings_config) = harbour_settings_config(&app, &key) else {
        return Ok(HarbourSetupResult {
            status: "manual".into(),
            message: "Installed. Open the tool tab and add the LLM Harbour preset with your lh_live_ key.".into(),
        });
    };
    let app_type = crate::app_config::AppType::from_str(&app)?;
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        use crate::services::ProviderService;
        let existing = ProviderService::list(&state, app_type.clone())
            .map_err(|e| e.to_string())?
            .into_values()
            .find(|p| p.name == "LLM Harbour");
        let id = match existing {
            Some(p) => p.id,
            None => {
                let provider = crate::provider::Provider {
                    id: format!("llm-harbour-{app}"),
                    name: "LLM Harbour".into(),
                    settings_config,
                    website_url: Some("https://llmharbour.com".into()),
                    category: Some("aggregator".into()),
                    created_at: None,
                    sort_index: Some(0),
                    notes: None,
                    meta: None,
                    icon: Some("llmharbour".into()),
                    icon_color: None,
                    in_failover_queue: false,
                };
                let id = provider.id.clone();
                ProviderService::add(&state, app_type.clone(), provider, true)
                    .map_err(|e| e.to_string())?;
                id
            }
        };
        ProviderService::switch(&state, app_type, &id).map_err(|e| e.to_string())?;
        Ok::<_, String>(HarbourSetupResult {
            status: "done".into(),
            message: "LLM Harbour is set up and active for this tool.".into(),
        })
    })
    .await
    .map_err(|e| format!("one-click setup task failed: {e}"))?
}
