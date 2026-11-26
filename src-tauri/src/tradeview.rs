//! The record behind the trading screens (Live, Signals, Performance):
//! `edart_core::tradeview` holds the rules; this file keeps the one copy,
//! saves today's log to a private file and tells the UI when it changed.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use edart_core::pricefeed;
use edart_core::tradeview::{self, Snapshot, TradeView};
use tauri::{AppHandle, Emitter, Manager};

use crate::{clock, http};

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
    crate::tray::refresh(app);
}

/// What the trading screens draw.
#[tauri::command]
pub fn trade_view(app: AppHandle) -> Snapshot {
    snapshot(&app)
}

/// The record as the screens and the menu bar see it.
pub fn snapshot(app: &AppHandle) -> Snapshot {
    with(app, |view| view.snapshot())
}

/// When the screens last said they are showing prices, in milliseconds
/// since the feed started; zero for never.
static WANTED_AT: AtomicU64 = AtomicU64::new(0);
static STARTED: Mutex<Option<Instant>> = Mutex::new(None);

fn since_start() -> u64 {
    let mut started = STARTED.lock().unwrap_or_else(|e| e.into_inner());
    started
        .get_or_insert_with(Instant::now)
        .elapsed()
        .as_millis() as u64
}

/// The Live or Signals screen is open: keep the live price coming for a
/// few more seconds. The screens call this while they are showing.
#[tauri::command]
pub fn price_feed_want() {
    WANTED_AT.store(since_start().max(1), Ordering::Relaxed);
}

/// Something needs the live price: an API trading run, or a screen that
/// shows it.
fn feed_wanted(app: &AppHandle) -> bool {
    let asked = WANTED_AT.load(Ordering::Relaxed);
    let shown = asked > 0 && since_start().saturating_sub(asked) < pricefeed::WANTED_FOR_MS;
    shown || with(app, |view| view.running())
}

/// One reading of a coin's price: Coinbase, or Kraken when it doesn't answer.
fn read_price(coin: &str) -> Option<f64> {
    const TIMEOUT: Duration = Duration::from_secs(4);
    let get = |url: &str| {
        http::request(
            "GET",
            url,
            &[("accept", "application/json")],
            None,
            TIMEOUT,
            None,
        )
        .ok()
        .filter(|r| r.status == 200)
    };
    pricefeed::coinbase_url(coin)
        .and_then(|url| get(&url))
        .and_then(|r| pricefeed::coinbase(&r.body))
        .or_else(|| {
            pricefeed::kraken_url(coin)
                .and_then(|url| get(&url))
                .and_then(|r| pricefeed::kraken(&r.body))
        })
}

/// Follow the coin's price about once a second while something needs it,
/// so the screens move between trading steps. At most one request a
/// second, and none at all when nothing is showing it. For display only:
/// trades are decided by the backend's trading step.
pub fn follow_price(app: AppHandle) {
    let spawned = std::thread::Builder::new()
        .name("edart-price-feed".into())
        .spawn(move || loop {
            let began = Instant::now();
            if feed_wanted(&app) {
                // The coin of the market on screen: the feed follows it.
                let coin = with(&app, |view| view.feed_coin());
                if let Some(price) = read_price(&coin) {
                    update(&app, |view| view.price(clock::now(), price, &coin));
                }
            }
            let every = Duration::from_millis(pricefeed::EVERY_MS);
            std::thread::sleep(
                every
                    .saturating_sub(began.elapsed())
                    .max(Duration::from_millis(50)),
            );
        });
    if let Err(e) = spawned {
        eprintln!("edart: couldn’t start the price feed: {e}");
    }
}
