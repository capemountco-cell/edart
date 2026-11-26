//! Keeping the Mac awake while Monemetrics trades, and the login item.
//!
//! `edart_core::awake` holds the rules; this file runs `caffeinate`,
//! `pmset` (through an administrator prompt) and `osascript`, and keeps
//! the state in `awake.json` next to the settings.

use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;

use edart_core::awake::{self, AwakeMode, AwakeState, Launch, LidChange};
use serde::Serialize;
use tauri::{AppHandle, Manager};

static STATE: Mutex<Option<AwakeState>> = Mutex::new(None);
/// The `caffeinate` holding the Mac awake, if any. It also watches Monemetrics's
/// process (`-w`), so it ends when Monemetrics does, however Monemetrics ends.
static CHILD: Mutex<Option<Child>> = Mutex::new(None);

const LOGIN_LABEL: &str = "com.capemountco.edart.login";

fn path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("awake.json"))
        .map_err(|e| e.to_string())
}

fn load(app: &AppHandle) -> AwakeState {
    path(app)
        .ok()
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, state: &AwakeState) {
    let Ok(p) = path(app) else { return };
    if let Some(dir) = p.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(bytes) = serde_json::to_vec_pretty(state) {
        if let Err(e) = std::fs::write(&p, bytes) {
            eprintln!("edart: couldn’t save awake.json: {e}");
        }
    }
}

/// Use the state, reading it from its file the first time, and save it.
fn with<T>(app: &AppHandle, f: impl FnOnce(&mut AwakeState) -> T) -> T {
    let mut guard = STATE.lock().unwrap_or_else(|e| e.into_inner());
    let state = guard.get_or_insert_with(|| load(app));
    let out = f(state);
    save(app, state);
    out
}

/// The state as it is now.
pub fn state(app: &AppHandle) -> AwakeState {
    let mut guard = STATE.lock().unwrap_or_else(|e| e.into_inner());
    guard.get_or_insert_with(|| load(app)).clone()
}

/// Hold the Mac awake as `mode` says: one `caffeinate`, or none.
fn hold(mode: AwakeMode) {
    let mut child = CHILD.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(mut old) = child.take() {
        let _ = old.kill();
        let _ = old.wait();
    }
    if !cfg!(target_os = "macos") {
        return;
    }
    if let Some(flags) = mode.caffeinate_flags() {
        let spawned = Command::new("/usr/bin/caffeinate")
            .arg(flags)
            .arg("-w")
            .arg(std::process::id().to_string())
            .spawn();
        match spawned {
            Ok(c) => *child = Some(c),
            Err(e) => eprintln!("edart: couldn’t start caffeinate: {e}"),
        }
    }
}

/// Turn system-wide sleep off or back on. macOS asks for an
/// administrator's password; false when it was refused or failed.
fn run_pmset(change: LidChange) -> bool {
    if !cfg!(target_os = "macos") {
        return false;
    }
    let script = format!(
        "do shell script \"/usr/bin/pmset -a disablesleep {}\" with administrator privileges",
        change.pmset_value()
    );
    Command::new("/usr/bin/osascript")
        .arg("-e")
        .arg(script)
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

/// Ask, after an unclean quit that left sleep off: true to keep it off.
fn ask_keep_lid() -> bool {
    if !cfg!(target_os = "macos") {
        return true;
    }
    let script = "display dialog \"Your Mac is still set to stay awake even with the lid closed. \
Do you want to keep it awake, or restore normal sleep?\" with title \"Monemetrics did not quit cleanly last time\" \
buttons {\"Restore Normal Sleep\", \"Keep Awake\"} default button \"Keep Awake\" with icon caution";
    Command::new("/usr/bin/osascript")
        .arg("-e")
        .arg(script)
        .output()
        .map(|out| String::from_utf8_lossy(&out.stdout).contains("Keep Awake"))
        .unwrap_or(true)
}

/// At launch: deal with an unclean last quit, hold the saved mode, and
/// set up the login item. Runs off the main thread (it may show a dialog
/// or a password prompt).
pub fn launch(app: &AppHandle) {
    let launch = state(app).on_launch();
    if launch == Launch::AskAboutLid && !ask_keep_lid() {
        with(app, |s| {
            if run_pmset(LidChange::RestoreSleep) {
                s.lid_done(LidChange::RestoreSleep);
                s.mode = Some(AwakeMode::System);
            }
        });
    }
    let (mode, login) = with(app, |s| {
        s.session_open = true;
        (s.current(), s.starts_at_login())
    });
    hold(mode);
    apply_login(login);
    crate::tray::refresh(app);
}

/// Switch to `mode`, asking for a password when system-wide sleep must
/// change.
pub fn set(app: &AppHandle, mode: AwakeMode) {
    let change = with(app, |s| s.switch(mode));
    if let Some(change) = change {
        let ok = run_pmset(change);
        with(app, |s| {
            if ok {
                s.lid_done(change)
            } else {
                s.lid_failed()
            }
        });
    }
    hold(state(app).current());
    crate::tray::refresh(app);
}

/// A trading run started: keep the system awake unless the user chose a
/// mode. Returns the mode turned on, if any.
pub fn on_run_start(app: &AppHandle) -> Option<AwakeMode> {
    let turned_on = with(app, |s| s.on_run_start());
    if let Some(mode) = turned_on {
        hold(mode);
        crate::tray::refresh(app);
    }
    turned_on
}

/// At a clean quit: restore system-wide sleep and mark the session closed.
pub fn quit(app: &AppHandle) {
    let change = state(app).on_quit();
    if let Some(change) = change {
        let ok = run_pmset(change);
        with(app, |s| {
            if ok {
                s.lid_done(change)
            }
        });
    }
    with(app, |s| s.session_open = false);
    hold(AwakeMode::Off);
}

fn login_plist_path() -> Option<PathBuf> {
    std::env::var_os("HOME").map(|home| {
        PathBuf::from(home)
            .join("Library/LaunchAgents")
            .join(format!("{LOGIN_LABEL}.plist"))
    })
}

/// Write or remove the login item.
fn apply_login(on: bool) {
    if !cfg!(target_os = "macos") {
        return;
    }
    let Some(path) = login_plist_path() else {
        return;
    };
    if on {
        let plist = awake::launch_agent_plist(LOGIN_LABEL, "com.capemountco.edart");
        if std::fs::read_to_string(&path).ok().as_deref() == Some(plist.as_str()) {
            return;
        }
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Err(e) = std::fs::write(&path, plist) {
            eprintln!("edart: couldn’t add the login item: {e}");
        }
    } else if path.exists() {
        let _ = std::fs::remove_file(&path);
    }
}

pub fn set_login(app: &AppHandle, on: bool) {
    with(app, |s| s.start_at_login = Some(on));
    apply_login(on);
    crate::tray::refresh(app);
}

/// What the Settings screen shows.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AwakeView {
    pub mode: AwakeMode,
    pub status: &'static str,
    pub start_at_login: bool,
}

#[tauri::command]
pub fn awake_get(app: AppHandle) -> AwakeView {
    let s = state(&app);
    AwakeView {
        mode: s.current(),
        status: s.current().status_text(),
        start_at_login: s.starts_at_login(),
    }
}

/// Switch mode. Off the main thread: the password prompt waits for the user.
#[tauri::command]
pub async fn awake_set(app: AppHandle, mode: AwakeMode) -> Result<AwakeView, String> {
    let worker = app.clone();
    tauri::async_runtime::spawn_blocking(move || set(&worker, mode))
        .await
        .map_err(|e| e.to_string())?;
    Ok(awake_get(app))
}

#[tauri::command]
pub fn awake_login(app: AppHandle, on: bool) -> AwakeView {
    set_login(&app, on);
    awake_get(app)
}
