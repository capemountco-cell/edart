//! The menu bar item: today's profit and trade count next to the icon,
//! from the backend's trade history. A left click opens
//! the panel (see `crate::panel`); a right click shows a menu to keep the
//! Mac awake and open or quit Monemetrics. The Mac never trades (see
//! `edart_core::trading::MAC_TRADING_ALLOWED`), so there is no Start.

use std::sync::Mutex;

use edart_core::awake::{self, AwakeMode};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

const TRAY_ID: &str = "edart-tray";

/// Everything the menu shows; the menu is rebuilt only when it changes.
#[derive(Debug, Clone, PartialEq)]
struct Shown {
    title: String,
    today: String,
    balance: String,
    mode: AwakeMode,
    login: bool,
}

static LAST: Mutex<Option<Shown>> = Mutex::new(None);

/// Today's trading from the backend's history, refreshed every minute.
/// The Mac doesn't trade, so its own trading loop has nothing to report.
static TODAY: Mutex<Option<edart_core::menubar::Today>> = Mutex::new(None);

/// How often the menu bar reads the trade history.
const HISTORY_EVERY: std::time::Duration = std::time::Duration::from_secs(60);

/// Read the trade history now and every minute after, and show today's
/// figures in the menu bar (only this setup's trades, as on the Dashboard).
fn follow_history(app: AppHandle) {
    let spawned = std::thread::Builder::new()
        .name("edart-menubar-history".into())
        .spawn(move || loop {
            match crate::agent::history(2, "UTC", &app) {
                Ok(answer) => {
                    let today =
                        edart_core::menubar::today_from_history(&answer, crate::clock::now());
                    *TODAY.lock().unwrap_or_else(|e| e.into_inner()) = today;
                    refresh(&app);
                }
                Err(why) => eprintln!("edart: menu bar couldn’t read the history: {why}"),
            }
            std::thread::sleep(HISTORY_EVERY);
        });
    if let Err(e) = spawned {
        eprintln!("edart: couldn’t start the menu bar's history reader: {e}");
    }
}

fn shown(app: &AppHandle) -> Shown {
    let snap = crate::tradeview::snapshot(app);
    let awake = crate::awake::state(app);
    let history = *TODAY.lock().unwrap_or_else(|e| e.into_inner());
    let (title, today) = match history {
        Some(t) => (
            edart_core::menubar::title(t),
            awake::today_line(t.profit_cents, t.trades),
        ),
        None => {
            let (profit, closed) = snap.profit_today();
            (
                awake::profit_title(profit),
                awake::today_line(profit.unwrap_or(0.0), closed),
            )
        }
    };
    Shown {
        title,
        today,
        balance: awake::balance_line(snap.balances.last().map(|b| b.cents)),
        mode: awake.current(),
        login: awake.starts_at_login(),
    }
}

fn menu(app: &AppHandle, s: &Shown) -> tauri::Result<Menu<tauri::Wry>> {
    let info = |id: &str, text: &str| MenuItem::with_id(app, id, text, false, None::<&str>);
    let today = info("today", &s.today)?;
    let balance = info("balance", &s.balance)?;
    let trading = info("trading-status", "Trading runs on the server")?;
    let status = info("awake-status", s.mode.status_text())?;
    let modes = AwakeMode::ALL
        .iter()
        .map(|m| {
            CheckMenuItem::with_id(
                app,
                mode_id(*m),
                m.label(),
                true,
                *m == s.mode,
                None::<&str>,
            )
        })
        .collect::<tauri::Result<Vec<_>>>()?;
    let login =
        CheckMenuItem::with_id(app, "login", "Start at Login", true, s.login, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", "Open Monemetrics", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Monemetrics", true, Some("CmdOrCtrl+Q"))?;
    let sep = || PredefinedMenuItem::separator(app);
    let (s2, s3, s4, s5) = (sep()?, sep()?, sep()?, sep()?);
    Menu::with_items(
        app,
        &[
            &today, &balance, &trading, &s2, &status, &modes[0], &modes[1], &modes[2], &modes[3],
            &s3, &login, &s4, &open, &s5, &quit,
        ],
    )
}

fn mode_id(mode: AwakeMode) -> &'static str {
    match mode {
        AwakeMode::Off => "awake-off",
        AwakeMode::System => "awake-system",
        AwakeMode::SystemDisplay => "awake-display",
        AwakeMode::LidClosed => "awake-lid",
    }
}

fn mode_for(id: &str) -> Option<AwakeMode> {
    AwakeMode::ALL.into_iter().find(|m| mode_id(*m) == id)
}

/// Show the main window and bring Monemetrics to the front.
pub fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Restore sleep, then quit Monemetrics.
pub fn quit(app: &AppHandle) {
    let app = app.clone();
    // Off the main thread: restoring sleep may ask for a password.
    std::thread::spawn(move || {
        crate::awake::quit(&app);
        app.exit(0);
    });
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => show_window(app),
        "quit" => quit(app),
        "login" => {
            let on = !crate::awake::state(app).starts_at_login();
            crate::awake::set_login(app, on);
        }
        other => {
            if let Some(mode) = mode_for(other) {
                let app = app.clone();
                std::thread::spawn(move || crate::awake::set(&app, mode));
            }
        }
    }
    refresh_now(app);
}

/// Put the item in the menu bar.
pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let s = shown(app);
    let menu = menu(app, &s)?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .title(&s.title)
        .tooltip("Monemetrics")
        .menu(&menu)
        // Left click: the panel. Right click: the menu.
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                rect,
                ..
            } = event
            {
                crate::panel::toggle(tray.app_handle(), rect);
            }
        })
        .on_menu_event(|app, event| on_menu(app, event.id.as_ref()));
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    *LAST.lock().unwrap_or_else(|e| e.into_inner()) = Some(s);
    follow_history(app.clone());
    Ok(())
}

/// Update the item when what it shows changed. Cheap to call often.
pub fn refresh(app: &AppHandle) {
    let s = shown(app);
    {
        let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
        match last.as_ref() {
            None => return, // not created yet
            Some(old) if *old == s => return,
            _ => *last = Some(s.clone()),
        }
    }
    let worker = app.clone();
    let _ = app.run_on_main_thread(move || {
        let Some(tray) = worker.tray_by_id(TRAY_ID) else {
            return;
        };
        let _ = tray.set_title(Some(&s.title));
        if let Ok(m) = menu(&worker, &s) {
            let _ = tray.set_menu(Some(m));
        }
    });
}

/// Rebuild even if nothing seems to have changed (a check item toggled by
/// a click shows its own state until rebuilt).
fn refresh_now(app: &AppHandle) {
    if let Some(last) = LAST.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
        last.title.push('\u{0}');
    }
    refresh(app);
}
