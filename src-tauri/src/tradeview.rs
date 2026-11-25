//! The record behind the trading screens (Live, Signals, Performance):
//! `edart_core::tradeview` holds the rules; this file keeps the one copy,
//! saves today's log to a private file and tells the UI when it changed.

use std::path::PathBuf;
use std::sync::Mutex;

use edart_core::tradeview::{self, Snapshot, TradeView};
use tauri::{AppHandle, Emitter, Manager};

use crate::clock;

/// The UI listens for this and reads [`trade_view`] again.
pub const CHANGED_EVENT: &str = "trade-view-changed";

static VIEW: Mutex<Option<TradeView>> = Mutex::new(None);

fn log_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("trade-log.json"))
        .map_err(|e| e.to_string())
}

/// Use the record, reading today's log from its file the first time.
fn with<T>(app: &AppHandle, f: impl FnOnce(&mut TradeView) -> T) -> T {
    let mut guard = VIEW.lock().unwrap_or_else(|e| e.into_inner());
    let view = guard.get_or_insert_with(|| match log_path(app) {
        Ok(path) => tradeview::load(&path, clock::now()),
        Err(_) => TradeView::new(&clock::now().day()),
    });
    f(view)
}

/// Change the record, save the log if it changed, and tell the UI.
pub fn update(app: &AppHandle, f: impl FnOnce(&mut TradeView)) {
    with(app, |view| {
        f(view);
        if view.take_dirty() {
            let saved = log_path(app).and_then(|path| tradeview::save(&path, view));
            if let Err(why) = saved {
                eprintln!("edart: {why}");
            }
        }
    });
    let _ = app.emit(CHANGED_EVENT, ());
}

/// What the trading screens draw.
#[tauri::command]
pub fn trade_view(app: AppHandle) -> Snapshot {
    with(&app, |view| view.snapshot())
}
