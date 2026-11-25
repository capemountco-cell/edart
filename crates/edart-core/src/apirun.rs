//! An API trading run: Edart asks the backend's trading step
//! (`POST /api/kalshi/tick`) about once a second. The backend reads Kalshi
//! and the exchanges, runs the pricing model and, when allowed, places the
//! order through Kalshi's API: no screenshots, no iPhone.
//!
//! This module holds what Edart sends and gets back, and the rules for
//! asking the user before a buy. The network loop lives in the app.

use serde::{Deserialize, Serialize};

use crate::ledger::Now;
use crate::trading::TradingLimits;

/// Buys the user approves one by one before the run trades on its own, so
/// the first orders can be checked. "Confirm each buy" keeps asking.
pub const FIRST_APPROVALS: u32 = 3;
/// Shortest and longest pause between steps.
pub const WAIT_MS: (u64, u64) = (1_000, 30_000);
/// The pause after a step failed.
pub const RETRY_MS: u64 = 5_000;

/// What is sent to the trading step.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TickRequest {
    pub stake_cents: u32,
    pub max_trades_per_day: u32,
    pub max_spent_cents_per_day: u32,
    /// Local midnight, Unix seconds: today's buys count from here.
    pub day_since_sec: i64,
    pub mode: Mode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub approve: Option<Approve>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    /// Only report; place nothing.
    Watch,
    /// Place the order the model decides on.
    Trade,
}

/// An order the user said yes to: placed only if a fresh look still
/// decides the same one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Approve {
    pub ticker: String,
    pub outcome: String,
    pub action: String,
}

/// An order the step proposed or placed.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Order {
    pub ticker: String,
    /// "yes" (Up) or "no" (Down).
    pub outcome: String,
    /// "buy" or "sell".
    pub action: String,
    pub count: f64,
    pub price_cents: f64,
    /// "BUY 🟢 UP 3.33 contracts at 30¢ ($1.00)".
    #[serde(default)]
    pub text: String,
}

impl Order {
    pub fn is_buy(&self) -> bool {
        self.action == "buy"
    }
    pub fn approve(&self) -> Approve {
        Approve {
            ticker: self.ticker.clone(),
            outcome: self.outcome.clone(),
            action: self.action.clone(),
        }
    }
    /// Its cost in whole cents, rounded up.
    pub fn cost_cents(&self) -> u32 {
        (self.count * self.price_cents).ceil().max(0.0) as u32
    }
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Placed {
    #[serde(default)]
    pub order_id: String,
    #[serde(default)]
    pub filled: f64,
    #[serde(default)]
    pub remaining: f64,
    #[serde(default)]
    pub average_price: Option<String>,
}

impl Placed {
    /// The average fill price in cents ("0.3000" is 30¢), if Kalshi gave one.
    pub fn average_cents(&self) -> Option<f64> {
        let dollars: f64 = self.average_price.as_deref()?.trim().parse().ok()?;
        (dollars.is_finite() && dollars > 0.0).then_some(dollars * 100.0)
    }
}

/// What the account holds in the market.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Position {
    /// "up", "down" or "none".
    pub side: String,
    pub contracts: f64,
    pub entry_cents: Option<f64>,
}

/// The day's buys so far, as the backend counts them.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DayCount {
    pub buys: f64,
    pub spent_cents: f64,
}

/// The market and the account as the step saw them: what the trading
/// screens draw. Every field may be missing; prices are cents.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TickState {
    pub coin: Option<String>,
    pub ticker: Option<String>,
    /// When the market closes, ISO 8601.
    pub close_time: Option<String>,
    pub seconds_left: Option<f64>,
    pub target: Option<f64>,
    pub spot: Option<f64>,
    pub up_ask: Option<f64>,
    pub up_bid: Option<f64>,
    pub down_ask: Option<f64>,
    pub down_bid: Option<f64>,
    /// The model's chance of Up, 0 to 1.
    pub fair_up: Option<f64>,
    pub sigma_per_min: Option<f64>,
    /// "BUY UP…", "BUY DOWN…", "HOLD…", "SELL NOW…", "NO BUY…", "collecting…".
    pub verdict: Option<String>,
    pub buy_up_max: Option<f64>,
    pub buy_down_max: Option<f64>,
    pub sell_at: Option<f64>,
    pub position: Option<Position>,
    pub dust_ignored: bool,
    pub balance_cents: Option<f64>,
    pub day: Option<DayCount>,
}

/// A `state` that can't be read is no state, not a failed step: the
/// trading goes on and only the screens have less to show.
fn lenient_state<'de, D>(deserializer: D) -> Result<Option<TickState>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let value = serde_json::Value::deserialize(deserializer)?;
    Ok(serde_json::from_value(value).ok())
}

/// What the trading step answers.
#[derive(Debug, Clone, PartialEq, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TickResponse {
    pub ticker: Option<String>,
    pub seconds_left: Option<u32>,
    /// The pricing line ("📊 …").
    pub line: Option<String>,
    /// The trade signal ("🟡 TRADE: …"), if any.
    pub signal: Option<String>,
    pub order: Option<Order>,
    /// Why a buy the model wanted isn't allowed (a limit).
    pub refused: Option<String>,
    pub placed: Option<Placed>,
    pub order_error: Option<String>,
    pub approval_expired: bool,
    pub next_look_ms: Option<u64>,
    pub error: Option<String>,
    /// Absent on errors and when no market is open.
    #[serde(deserialize_with = "lenient_state")]
    pub state: Option<TickState>,
}

impl TickResponse {
    /// How long to wait before the next step.
    pub fn wait_ms(&self) -> u64 {
        self.next_look_ms
            .unwrap_or(WAIT_MS.0)
            .clamp(WAIT_MS.0, WAIT_MS.1)
    }

    /// The chat line for this step: (what happened, details).
    pub fn describe(&self) -> (String, String) {
        let mut details: Vec<String> = Vec::new();
        if let Some(signal) = &self.signal {
            details.push(signal.clone());
        }
        let action = match (&self.order, &self.placed, &self.order_error) {
            (Some(order), _, Some(err)) => format!("Order failed: {}. {err}", order.text),
            (Some(order), Some(placed), None) if placed.filled > 0.0 => {
                let price = placed
                    .average_price
                    .as_deref()
                    .map(|p| format!(" at ${p}"))
                    .unwrap_or_default();
                format!(
                    "Placed: {} (filled {:.2}{price})",
                    order.text, placed.filled
                )
            }
            (Some(order), Some(_), None) => {
                format!(
                    "Not filled: {} (the price moved; nothing was bought or sold)",
                    order.text
                )
            }
            (Some(order), None, None) => format!("Proposed: {}", order.text),
            (None, ..) => "Watching".to_string(),
        };
        if let Some(why) = &self.refused {
            details.push(format!("No buy: {why}."));
        }
        if self.approval_expired {
            details.push(
                "The approved order no longer holds after a fresh look, so it wasn't placed."
                    .into(),
            );
        }
        if let Some(line) = &self.line {
            details.push(line.clone());
        }
        (action, details.join("\n"))
    }
}

/// Whether a buy needs the user's yes first: the first few of a run, or all
/// of them with "Confirm each buy" on. Sells never do: they only reduce risk.
pub fn needs_approval(order: &Order, approved_so_far: u32, limits: &TradingLimits) -> bool {
    order.is_buy() && (limits.confirm_each_buy || approved_so_far < FIRST_APPROVALS)
}

/// The request for one step.
pub fn request(
    limits: &TradingLimits,
    now: Now,
    mode: Mode,
    approve: Option<Approve>,
) -> TickRequest {
    TickRequest {
        stake_cents: limits.stake_cents,
        max_trades_per_day: limits.max_trades_per_day,
        max_spent_cents_per_day: limits.max_loss_cents_per_day,
        day_since_sec: local_midnight(now),
        mode,
        approve,
    }
}

/// Local midnight of `now`, Unix seconds.
pub fn local_midnight(now: Now) -> i64 {
    let local = now.unix + i64::from(now.utc_offset);
    now.unix - local.rem_euclid(86_400)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn order(action: &str) -> Order {
        Order {
            ticker: "KXZEC15M-T".into(),
            outcome: "yes".into(),
            action: action.into(),
            count: 3.33,
            price_cents: 30.0,
            text: "BUY 🟢 UP 3.33 contracts at 30¢ ($1.00)".into(),
        }
    }

    #[test]
    fn the_first_buys_ask_and_sells_never_do() {
        let limits = TradingLimits::default();
        assert!(needs_approval(&order("buy"), 0, &limits));
        assert!(needs_approval(&order("buy"), FIRST_APPROVALS - 1, &limits));
        assert!(!needs_approval(&order("buy"), FIRST_APPROVALS, &limits));
        assert!(!needs_approval(&order("sell"), 0, &limits));
        let always = TradingLimits {
            confirm_each_buy: true,
            ..TradingLimits::default()
        };
        assert!(needs_approval(&order("buy"), 99, &always));
    }

    #[test]
    fn the_request_carries_the_limits_and_local_midnight() {
        let limits = TradingLimits {
            stake_cents: 100,
            max_trades_per_day: 30,
            max_loss_cents_per_day: 1500,
            ..TradingLimits::default()
        };
        // 2026-11-25 03:30 UTC is 22:30 the day before in New York (-5 h).
        let now = Now {
            unix: 1_795_577_400,
            utc_offset: -5 * 3600,
        };
        let r = request(&limits, now, Mode::Watch, None);
        let json = serde_json::to_value(&r).unwrap();
        assert_eq!(json["stakeCents"], 100);
        assert_eq!(json["maxSpentCentsPerDay"], 1500);
        assert_eq!(json["mode"], "watch");
        assert!(json.get("approve").is_none());
        let midnight = r.day_since_sec;
        assert!(midnight <= now.unix && now.unix - midnight < 86_400);
        assert_eq!((midnight + i64::from(now.utc_offset)).rem_euclid(86_400), 0);
    }

    #[test]
    fn answers_become_chat_lines_and_waits_stay_in_range() {
        let watching: TickResponse = serde_json::from_str(
            r#"{"line":"📊 ZEC 729.9 / target 730 · 600s","signal":null,"order":null,"nextLookMs":200}"#,
        )
        .unwrap();
        assert_eq!(watching.describe().0, "Watching");
        assert_eq!(watching.wait_ms(), WAIT_MS.0);

        let placed: TickResponse = serde_json::from_str(
            r#"{"line":"📊 x","signal":"🟡 TRADE: BUY 🟢 UP $1.00 now.","order":{"ticker":"T","outcome":"yes","action":"buy","count":3.33,"priceCents":30,"text":"BUY 🟢 UP 3.33 contracts at 30¢ ($1.00)"},"placed":{"orderId":"o1","filled":3.33,"remaining":0,"averagePrice":"0.3000"},"nextLookMs":90000}"#,
        )
        .unwrap();
        let (action, details) = placed.describe();
        assert!(action.starts_with("Placed: BUY 🟢 UP 3.33"));
        assert!(details.starts_with("🟡 TRADE:"));
        assert_eq!(placed.wait_ms(), WAIT_MS.1);
        assert_eq!(placed.order.as_ref().unwrap().cost_cents(), 100);

        let missed: TickResponse = serde_json::from_str(
            r#"{"order":{"ticker":"T","outcome":"no","action":"sell","count":1,"priceCents":60,"text":"SELL 🔴 DOWN"},"placed":{"orderId":"o2","filled":0,"remaining":1}}"#,
        )
        .unwrap();
        assert!(missed.describe().0.starts_with("Not filled"));
    }

    #[test]
    fn the_state_is_read_and_a_bad_one_is_only_missing() {
        let full: TickResponse = serde_json::from_str(
            r#"{"line":"📊 x","state":{"coin":"ZEC","ticker":"KXZEC15M-A","closeTime":"2026-11-25T04:15:00Z","secondsLeft":402,"target":730.02,"spot":731.18,"upAsk":41,"upBid":39,"downAsk":61,"downBid":null,"fairUp":0.486,"sigmaPerMin":0.0007,"verdict":"BUY UP: ask 41¢ ≤ 44¢","buyUpMax":44,"buyDownMax":47,"sellAt":null,"position":{"side":"none","contracts":0,"entryCents":0},"dustIgnored":false,"balanceCents":1542,"day":{"buys":3,"spentCents":300}}}"#,
        )
        .unwrap();
        let state = full.state.unwrap();
        assert_eq!(state.ticker.as_deref(), Some("KXZEC15M-A"));
        assert_eq!(state.up_ask, Some(41.0));
        assert_eq!(state.down_bid, None);
        assert_eq!(state.day.unwrap().buys, 3.0);

        // Missing fields are fine; a state of the wrong shape is dropped.
        let sparse: TickResponse =
            serde_json::from_str(r#"{"state":{"ticker":"T","newField":[1]}}"#).unwrap();
        assert_eq!(sparse.state.unwrap().spot, None);
        let odd: TickResponse =
            serde_json::from_str(r#"{"line":"📊 x","state":{"spot":"high"}}"#).unwrap();
        assert_eq!(odd.state, None);
        assert_eq!(odd.line.as_deref(), Some("📊 x"));
        let none: TickResponse = serde_json::from_str(r#"{"state":null}"#).unwrap();
        assert_eq!(none.state, None);
    }

    #[test]
    fn the_average_price_is_dollars() {
        let placed = |p: Option<&str>| Placed {
            order_id: "o".into(),
            filled: 1.0,
            remaining: 0.0,
            average_price: p.map(str::to_string),
        };
        assert_eq!(placed(Some("0.3000")).average_cents(), Some(30.0));
        assert_eq!(placed(Some("")).average_cents(), None);
        assert_eq!(placed(None).average_cents(), None);
    }
}
