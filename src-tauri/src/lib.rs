//! eria-ui-app, Rust side: what eria-ui-core shares with eria-ui-admin (the channel to
//! eria-ui-server and, through it, to auth; the servers, the discovery), plus the
//! app's own: the checked themes of the pages, served at theme://, and the app's updates.
//! The interface only reaches the network through the commands; keys and tokens
//! never reach it.

mod themes;
#[cfg(desktop)]
mod update;

use eria_ui_core::channel::{self, Channel, Extension};
use eria_ui_core::commands as shared;
use eria_ui_core::discovery::{Discovery, Found};
use eria_ui_core::store::{ServerView, Store};
use futures_util::future::BoxFuture;
use serde_json::{Map, Value, json};
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use themes::Themes;

/// What the app adds to the channel: the themes of the pages, the releases.
struct App {
    themes: Arc<Themes>,
}

impl Extension for App {
    /// The themes the pages use, checked: their manifests, and why some were
    /// refused (their pages then show with Base).
    fn resources<'a>(&'a self, channel: &'a Channel, manifest: &'a Value) -> BoxFuture<'a, Map<String, Value>> {
        Box::pin(async move {
            let mut themes = Map::new();
            let mut errors = Map::new();
            for r in manifest["themes"].as_array().into_iter().flatten() {
                let id = r["id"].as_str().unwrap_or_default();
                let hash = r["hash"].as_str().unwrap_or_default();
                if id.is_empty() {
                    continue;
                }
                let loaded = if hash.is_empty() {
                    Err("theme missing on the server".to_string())
                } else if let Some(m) = self.themes.manifest(id, hash) {
                    Ok(m)
                } else if let Ok(m) = self.themes.load_cached(id, hash) {
                    Ok(m)
                } else {
                    let reply = channel.request(json!({"op": "theme", "value": id})).await;
                    let r = &reply["result"];
                    match (r["archive"].as_str(), r["signature"].as_str()) {
                        (Some(archive), Some(sig)) => self.themes.load(id, hash, archive, sig),
                        _ => Err(format!("not received: {}", reply["error"])),
                    }
                };
                match loaded {
                    Ok(m) => {
                        themes.insert(id.into(), m);
                    }
                    Err(e) => {
                        log::warn!("theme {id} refused: {e}");
                        errors.insert(id.into(), json!(e));
                    }
                }
            }
            let used: Vec<&str> = themes.keys().map(String::as_str).collect();
            self.themes.retain(&used);
            Map::from_iter([
                // id + hash, to check the local copies again at the next start
                ("themeRefs".into(), manifest["themes"].clone()),
                ("themes".into(), Value::Object(themes)),
                ("themeErrors".into(), Value::Object(errors)),
            ])
        })
    }

    fn release(&self, app: &AppHandle, server: String, release: Value) {
        #[cfg(desktop)]
        tauri::async_runtime::spawn(update::consider(app.clone(), server, release));
        #[cfg(mobile)]
        let _ = (app, server, release);
    }
}

/// The app version ready to install (AUTH-DESIGN §3.4), none on a phone.
#[tauri::command]
fn update_ready(app: AppHandle) -> Option<String> {
    #[cfg(desktop)]
    return app.state::<Arc<update::Updates>>().ready();
    #[cfg(mobile)]
    return {
        let _ = app;
        None
    };
}

/// Installs the ready version, then restarts.
#[tauri::command]
fn install_update(app: AppHandle) -> Result<(), String> {
    #[cfg(desktop)]
    return app.state::<Arc<update::Updates>>().install(&app);
    #[cfg(mobile)]
    return {
        let _ = app;
        Err("updates come from the store on a phone".into())
    };
}

/// « Rechercher une mise à jour »: eria-ui-server reads the coordinator now, then the
/// release goes through the usual checks (signed descriptor, higher version, the
/// package's sha256). The version ready to install, none when up to date.
#[tauri::command]
async fn check_update(app: AppHandle, channel: State<'_, Arc<Channel>>, store: State<'_, Arc<Store>>) -> Result<Option<String>, String> {
    let reply = channel.inner().clone().request(json!({ "op": "checkRelease" })).await;
    if let Some(message) = reply["error"]["message"].as_str() {
        return Err(message.to_string());
    }
    #[cfg(desktop)]
    {
        let release = reply["result"].clone();
        if let (false, Some(server)) = (release.is_null(), store.server()) {
            update::consider(app.clone(), server, release).await;
        }
        Ok(app.state::<Arc<update::Updates>>().ready())
    }
    #[cfg(mobile)]
    {
        let _ = (app, store);
        Ok(None)
    }
}

/// Uses a server (discovered or typed): the saved one with this address,
/// else a new one, named `name` (default: its host) in a free color. For the
/// first server; the next ones go through `add_server`.
#[tauri::command]
fn set_server(
    url: String,
    name: Option<String>,
    color: Option<String>,
    store: State<'_, Arc<Store>>,
    channel: State<'_, Arc<Channel>>,
) -> Result<(), String> {
    channel::ws_url(&url)?;
    let url = url.trim().trim_end_matches('/');
    let id = match store.list().into_iter().find(|s| s.url == url) {
        Some(saved) => saved.id,
        None => {
            let name = name.unwrap_or_else(|| eria_ui_core::store::default_name(url));
            let color = color.unwrap_or_else(|| store.free_color().to_string());
            store.add(url, &name, &color)?.id
        }
    };
    store.use_server(&id)?;
    channel.restart();
    Ok(())
}

/// Adds a server without leaving the one in use.
#[tauri::command]
fn add_server(url: String, name: String, color: String, store: State<'_, Arc<Store>>) -> Result<ServerView, String> {
    channel::ws_url(&url)?;
    store.add(&url, &name, &color)
}

/// The servers found on the LAN.
#[tauri::command]
fn servers(discovery: State<'_, Arc<Discovery>>) -> Vec<Found> {
    discovery.list()
}

/// The local copy, shown at start before the server answers: services,
/// resources, the profile last signed in (null: nobody) and this terminal.
#[tauri::command]
fn cached(store: State<'_, Arc<Store>>, app: State<'_, Arc<App>>) -> Value {
    // Only the themes loaded again from their local copy: the interface would
    // ask for another one's module before it is installed (a 404 the webview
    // keeps for the session); it comes with the server's resources instead.
    let mut resources = store.read_cache("resources");
    if let Some(r) = resources.as_mut() {
        let refs = r["themeRefs"].as_array().cloned().unwrap_or_default();
        if let Some(list) = r["themes"].as_object_mut() {
            list.retain(|id, _| {
                refs.iter()
                    .any(|t| t["id"] == id.as_str() && t["hash"].as_str().is_some_and(|h| app.themes.manifest(id, h).is_some()))
            });
        }
    }
    json!({
        "services": store.read_cache("services"),
        "resources": resources,
        "profile": store.read_cache("profile"),
        "terminal": store.read_cache("terminal"),
    })
}

// --- auth (AUTH-DESIGN §3), through eria-ui-server's tunnel ---

/// Names for the sign-in screen.
#[tauri::command]
async fn sign_in_names(channel: State<'_, Arc<Channel>>) -> Result<Value, String> {
    channel.inner().clone().sign_in_names().await
}

/// Signs a person in; error {type, message, retryAfter}.
#[tauri::command]
async fn login(profile: i64, pin: String, channel: State<'_, Arc<Channel>>) -> Result<Value, Value> {
    channel.inner().clone().login(profile, &pin).await
}

/// The phone's bio key as auth knows it; a voided one is replaced at once.
#[tauri::command]
async fn bio_state(channel: State<'_, Arc<Channel>>) -> Result<Value, String> {
    channel.inner().clone().bio_state().await
}

/// Asks again for a bio key the admin refused.
#[tauri::command]
async fn bio_renew(channel: State<'_, Arc<Channel>>) -> Result<Value, String> {
    channel.inner().clone().bio_renew().await
}

/// Signs the phone's owner in with Face ID or Touch ID.
#[tauri::command]
async fn login_bio(channel: State<'_, Arc<Channel>>) -> Result<Value, Value> {
    channel.inner().clone().login_bio().await
}

#[tauri::command]
async fn logout(channel: State<'_, Arc<Channel>>) -> Result<(), ()> {
    channel.inner().clone().logout().await;
    Ok(())
}

/// The person signed in (null: nobody).
#[tauri::command]
fn profile(channel: State<'_, Arc<Channel>>) -> Value {
    channel.profile()
}

/// The admin's phone: the admin requests it may validate.
#[tauri::command]
async fn validations(channel: State<'_, Arc<Channel>>) -> Result<Value, String> {
    channel.inner().clone().validations().await
}

/// The admin's phone validates a request with Face ID.
#[tauri::command]
async fn validate_admin(request: String, channel: State<'_, Arc<Channel>>) -> Result<(), String> {
    channel.inner().clone().validate_admin(&request).await
}

/// A confirm token for a command (Face ID, AUTH-DESIGN §2.8).
#[tauri::command]
async fn confirm(thing: String, kind: String, name: String, input: Value, channel: State<'_, Arc<Channel>>) -> Result<String, String> {
    channel.inner().clone().confirm(&thing, &kind, &name, &input).await
}

/// Saves a file the person exports (the widgets of a page): asks where, then
/// writes it. False when the person cancels.
#[cfg(desktop)]
#[tauri::command]
async fn save_file(app: tauri::AppHandle, name: String, contents: String) -> Result<bool, String> {
    use tauri_plugin_dialog::DialogExt;
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = app.dialog().file().set_file_name(&name).add_filter("JSON", &["json"]).blocking_save_file() else {
            return Ok(false);
        };
        let path = path.into_path().map_err(|e| e.to_string())?;
        std::fs::write(path, contents).map_err(|e| e.to_string())?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Phones and tablets: no file to save, the export is offered on computers only.
#[cfg(mobile)]
#[tauri::command]
async fn save_file(_name: String, _contents: String) -> Result<bool, String> {
    Err("no files on this device".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    eria_ui_core::init_log();
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build()).plugin(tauri_plugin_dialog::init());
    builder
        .setup(|app| {
            #[cfg(desktop)]
            app.manage(Arc::new(update::Updates::default()));
            let data = eria_ui_core::data_dir(app)?;
            let store = Arc::new(Store::open(data.clone()));
            let themes = Arc::new(Themes::new(data.join("cache")));
            // The themes of the last session, checked again, so pages show at once.
            for r in store.read_cache("resources").and_then(|r| r["themeRefs"].as_array().cloned()).unwrap_or_default() {
                if let (Some(id), Some(hash)) = (r["id"].as_str(), r["hash"].as_str())
                    && let Err(e) = themes.load_cached(id, hash)
                {
                    log::warn!("cached theme {id} refused: {e}");
                }
            }
            let ext = Arc::new(App { themes });
            app.manage(ext.clone());
            eria_ui_core::start(app, store, ext);
            Ok(())
        })
        // Files of the checked theme, and the SDK it imports.
        .register_uri_scheme_protocol("theme", |ctx, request| {
            let path = request.uri().path().to_string();
            let themes = &ctx.app_handle().state::<Arc<App>>().themes;
            // No cache: a new version of a theme keeps the same URLs, and the
            // webview would otherwise serve the old module again, even on reload.
            let builder = tauri::http::Response::builder()
                .header("Access-Control-Allow-Origin", "*")
                .header("Cache-Control", "no-store");
            match themes.file(&path) {
                Some(body) => builder.header("Content-Type", themes::mime(&path)).body(body).unwrap(),
                None => builder.status(404).body(vec![]).unwrap(),
            }
        })
        .invoke_handler(tauri::generate_handler![
            shared::request,
            shared::server,
            shared::saved_servers,
            shared::use_server,
            shared::connected,
            shared::enrollment,
            shared::ask_enrollment,
            shared::enrollment_request,
            shared::gesture,
            update_ready,
            install_update,
            check_update,
            set_server,
            add_server,
            servers,
            cached,
            sign_in_names,
            login,
            logout,
            bio_state,
            bio_renew,
            login_bio,
            profile,
            validations,
            validate_admin,
            confirm,
            save_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running the ERIA app");
}
