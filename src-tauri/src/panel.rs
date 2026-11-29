//! The menu bar panel: a small window under the menu bar icon with today
//! at a glance (profit, trades by confidence tier, trades each hour, the
//! last trade) and the keep-awake controls. A left click on the icon opens
//! or closes it, clicking elsewhere closes it, and a right click still
//! shows the plain menu. It shows; it never trades.

use tauri::{
    AppHandle, Manager, PhysicalPosition, Rect, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

/// The panel's window label; the page draws the panel instead of the app
/// when it finds itself in this window.
pub const LABEL: &str = "panel";
const WIDTH: f64 = 360.0;
const HEIGHT: f64 = 540.0;
/// The gap between the menu bar and the panel, in points.
const GAP: f64 = 6.0;

fn window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(existing) = app.get_webview_window(LABEL) {
        return Ok(existing);
    }
    let made = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
        .title("Monemetrics")
        .inner_size(WIDTH, HEIGHT)
        .resizable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .build()?;
    let handle = made.clone();
    made.on_window_event(move |event| {
        // Like a menu: it goes away when you click anywhere else.
        if let WindowEvent::Focused(false) = event {
            let _ = handle.hide();
        }
    });
    Ok(made)
}

/// Open the panel under the menu bar icon at `icon`, or close it if open.
pub fn toggle(app: &AppHandle, icon: Rect) {
    let panel = match window(app) {
        Ok(panel) => panel,
        Err(e) => {
            eprintln!("edart: couldn’t open the menu bar panel: {e}");
            return;
        }
    };
    if panel.is_visible().unwrap_or(false) {
        let _ = panel.hide();
        return;
    }
    let scale = panel.scale_factor().unwrap_or(1.0);
    let at = icon.position.to_physical::<f64>(scale);
    let size = icon.size.to_physical::<f64>(scale);
    let x = at.x + size.width / 2.0 - WIDTH * scale / 2.0;
    let y = at.y + size.height + GAP * scale;
    let _ = panel.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
    let _ = panel.show();
    let _ = panel.set_focus();
}

/// Close the panel if it is open.
pub fn hide(app: &AppHandle) {
    if let Some(panel) = app.get_webview_window(LABEL) {
        let _ = panel.hide();
    }
}
