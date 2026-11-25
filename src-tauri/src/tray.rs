//! The menu bar item: today's profit next to the icon, and a menu to keep
//! the Mac awake, start or stop trading, and open or quit Edart.

use std::sync::Mutex;

use edart_core::awake::{self, AwakeMode};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager};

const TRAY_ID: &str = "edart-tray";

/// Everything the menu shows; the menu is rebuilt only when it changes.
#[derive(Debug, Clone, PartialEq)]
struct Shown {
    title: String,
    today: String,
    balance: String,
    running: bool,
    mode: AwakeMode,
    login: bool,
}

static LAST: Mutex<Option<Shown>> = Mutex::new(None);

fn shown(app: &AppHandle) -> Shown {
    let snap = crate::tradeview::snapshot(app);
    let closed = snap.summary.closed;
    let realized = snap.summary.realized_cents;
    let awake = crate::awake::state(app);
    Shown {
        title: awake::profit_title((closed > 0).then_some(realized)),
        today: awake::today_line(realized, closed),
        balance: awake::balance_line(snap.balances.last().map(|b| b.cents)),
        running: crate::agent::status().running,
        mode: awake.current(),
        login: awake.starts_at_login(),
    }
}

fn menu(app: &AppHandle, s: &Shown) -> tauri::Result<Menu<tauri::Wry>> {
    let info = |id: &str, text: &str| MenuItem::with_id(app, id, text, false, None::<&str>);
    let today = info("today", &s.today)?;
    let balance = info("balance", &s.balance)?;
    let trading = info(
        "trading-status",
        if s.running {
            "Trading: Running"
        } else {
            "Trading: Stopped"
        },
    )?;
    let toggle = MenuItem::with_id(
        app,
        if s.running {
            "trade-stop"
        } else {
            "trade-start"
        },
        if s.running {
            "Stop Trading"
        } else {
            "Start Trading"
        },
        true,
        None::<&str>,
    )?;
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
    let open = MenuItem::with_id(app, "open", "Open Edart", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Edart", true, Some("CmdOrCtrl+Q"))?;
    let sep = || PredefinedMenuItem::separator(app);
    let (s1, s2, s3, s4, s5) = (sep()?, sep()?, sep()?, sep()?, sep()?);
    Menu::with_items(
        app,
        &[
            &today, &balance, &trading, &s1, &toggle, &s2, &status, &modes[0], &modes[1],
            &modes[2], &modes[3], &s3, &login, &s4, &open, &s5, &quit,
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

/// Show the main window and bring Edart to the front.
pub fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => show_window(app),
        "quit" => {
            let app = app.clone();
            // Off the main thread: restoring sleep may ask for a password.
            std::thread::spawn(move || {
                crate::awake::quit(&app);
                app.exit(0);
            });
        }
        "trade-start" => {
            if let Err(why) = crate::agent::user_start(app) {
                eprintln!("edart: couldn’t start trading: {why}");
                show_window(app);
            }
        }
        "trade-stop" => crate::agent::user_stop(app),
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
        .tooltip("Edart")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| on_menu(app, event.id.as_ref()));
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    *LAST.lock().unwrap_or_else(|e| e.into_inner()) = Some(s);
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
