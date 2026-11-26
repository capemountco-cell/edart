//! What the trading screens show of an API trading run: the market as it
//! moves (for the charts), the current signal, and the day's trade log.
//!
//! The log's words are the rule here. "BOUGHT" and "SOLD" are said only of
//! an order Kalshi filled, with the contracts and price it filled at. A
//! proposal, a question to the user, an order that didn't fill, one that
//! was skipped and one that failed each have their own word, so a signal
//! never reads as a trade.
//!
//! The app records every step into a [`TradeView`]; the screens get a
//! [`Snapshot`] of it. Today's log is kept in a small private file, so a
//! restart doesn't lose it.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::apirun::{Order, TickResponse, TickState};
use crate::ledger::{Now, Side};
use crate::settings::write_private;

/// How far back the charts' points go.
pub const KEEP_POINTS_SECS: i64 = 30 * 60;
/// The least time between two points: steps come about once a second, and
/// a chart a few hundred pixels wide can't show more.
pub const POINT_EVERY_SECS: i64 = 2;
/// The least time between two readings of the live price.
pub const SPOT_EVERY_SECS: i64 = 1;
/// Most lines kept in the log.
pub const MAX_LOG: usize = 200;
/// Most balance readings kept for the day's chart.
pub const MAX_BALANCES: usize = 600;

/// What a line of the log says happened.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EventKind {
    /// The model proposed an order; nothing was placed.
    Signal,
    /// A proposed buy is waiting for the user's yes.
    Waiting,
    /// Kalshi filled a buy.
    Bought,
    /// Kalshi filled a sell.
    Sold,
    /// The order was placed and nothing filled.
    NotFilled,
    /// Not placed: the user said no, or a fresh look changed its mind.
    Skipped,
    /// Kalshi (or the way to it) refused the order.
    Failed,
}

impl EventKind {
    /// The word the log shows. Past tense only for what was filled.
    pub fn label(self) -> &'static str {
        match self {
            EventKind::Signal => "SIGNAL",
            EventKind::Waiting => "WAITING FOR YOUR OK",
            EventKind::Bought => "BOUGHT",
            EventKind::Sold => "SOLD",
            EventKind::NotFilled => "NOT FILLED",
            EventKind::Skipped => "SKIPPED",
            EventKind::Failed => "ORDER FAILED",
        }
    }

    /// True when money changed hands.
    pub fn executed(self) -> bool {
        matches!(self, EventKind::Bought | EventKind::Sold)
    }
}

/// What one answer of the trading step means for the log, if anything.
/// `approved`: the step was asked to place an order the user (or the
/// rules) said yes to, so an answer that placed nothing skipped it.
pub fn classify(response: &TickResponse, approved: bool) -> Option<EventKind> {
    if response.order_error.is_some() && (response.order.is_some() || approved) {
        return Some(EventKind::Failed);
    }
    let Some(order) = &response.order else {
        return approved.then_some(EventKind::Skipped);
    };
    match &response.placed {
        Some(placed) if placed.filled > 0.0 => Some(if order.is_buy() {
            EventKind::Bought
        } else {
            EventKind::Sold
        }),
        Some(_) => Some(EventKind::NotFilled),
        None if approved => Some(EventKind::Skipped),
        None => Some(EventKind::Signal),
    }
}

/// One line of the log.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TradeEvent {
    /// Goes up with every line; a line keeps its id when its word changes
    /// (a signal that becomes BOUGHT is still that line).
    pub id: u64,
    /// Seconds since 1970, UTC.
    pub time: i64,
    /// The market it was in.
    pub ticker: String,
    pub kind: EventKind,
    /// A buy; otherwise a sell.
    pub buy: bool,
    pub side: Side,
    /// Filled contracts for BOUGHT and SOLD; otherwise the proposed count.
    pub contracts: f64,
    /// The average fill price for BOUGHT and SOLD; otherwise the proposed
    /// price. Cents per contract.
    pub price_cents: f64,
    /// Contracts times price: the cost of a buy, the proceeds of a sell.
    pub value_cents: f64,
    /// SOLD only: the average price those contracts were bought at, when
    /// this log has the buys.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub entry_cents: Option<f64>,
    /// SOLD only: proceeds minus cost, before fees.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result_cents: Option<f64>,
    /// SOLD only: seconds between the buy and the sell.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub held_secs: Option<i64>,
    /// Why: the model's reason, or why nothing was placed.
    #[serde(default)]
    pub note: String,
    /// The coin's price at the time, for the chart's marker.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spot: Option<f64>,
}

/// One point of the charts.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Point {
    /// Seconds since 1970, UTC.
    pub t: i64,
    pub spot: Option<f64>,
    pub target: Option<f64>,
    pub up_ask: Option<f64>,
    pub down_ask: Option<f64>,
    pub fair_up: Option<f64>,
    pub seconds_left: Option<f64>,
}

/// The coin's price at a moment: from a trading step, or from the live
/// price feed between steps. For showing only; no trade is decided on it.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Spot {
    pub t: i64,
    pub v: f64,
}

/// The account's balance at a moment.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Balance {
    pub t: i64,
    pub cents: f64,
}

/// What the one signal slot shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SignalKind {
    /// No API run is going.
    Idle,
    /// Running; nothing to do right now.
    Watching,
    /// The model wants to buy; not placed yet.
    Buy,
    /// A buy is waiting for the user's yes.
    WaitingOk,
    /// The model wants to sell what is held.
    Sell,
    /// A position is open and the model is keeping it.
    Holding,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentSignal {
    pub kind: SignalKind,
    pub side: Option<Side>,
    pub contracts: Option<f64>,
    pub price_cents: Option<f64>,
    /// The model's reason, in its words.
    pub note: String,
    /// When the slot last changed what it says.
    pub since: i64,
}

/// The day's closed trades, from this log's own BOUGHT and SOLD lines.
#[derive(Debug, Clone, PartialEq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    /// Proceeds minus cost of everything sold, before fees. A position
    /// left to the market's close isn't in it.
    pub realized_cents: f64,
    /// Sells with a known result.
    pub closed: u32,
    pub won: u32,
    pub lost: u32,
    /// Sells whose buy isn't in this log, so the result isn't known.
    pub unknown: u32,
    pub avg_hold_secs: Option<f64>,
    /// Filled buys today.
    pub bought: u32,
}

/// A line of the log as the screens get it: with its word.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct EventView {
    #[serde(flatten)]
    pub event: TradeEvent,
    pub label: &'static str,
}

/// Everything the trading screens draw.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    /// An API trading run is going.
    pub running: bool,
    /// Why the last step failed, until one works again.
    pub problem: Option<String>,
    /// The local date the log is for.
    pub day: String,
    /// The market at the last step; none when no market is open.
    pub market: Option<TickState>,
    /// The market the points belong to.
    pub ticker: Option<String>,
    /// When the last step answered.
    pub updated: Option<i64>,
    /// Oldest first, for the current market only.
    pub points: Vec<Point>,
    /// The coin's price about once a second, oldest first, for the
    /// current market only: the trading steps' readings and the live
    /// feed's between them.
    pub spots: Vec<Spot>,
    /// The newest price, wherever it came from.
    pub live: Option<Spot>,
    pub signal: CurrentSignal,
    /// Newest first.
    pub log: Vec<EventView>,
    /// Oldest first.
    pub balances: Vec<Balance>,
    pub summary: Summary,
}

/// What is kept in the file.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Saved {
    day: String,
    next_id: u64,
    log: Vec<TradeEvent>,
    balances: Vec<Balance>,
}

/// The record behind the trading screens.
#[derive(Debug, Clone, PartialEq)]
pub struct TradeView {
    day: String,
    running: bool,
    problem: Option<String>,
    market: Option<TickState>,
    ticker: Option<String>,
    updated: Option<i64>,
    /// Why the buy the model wanted isn't allowed, at the last step.
    refused: Option<String>,
    points: Vec<Point>,
    spots: Vec<Spot>,
    live: Option<Spot>,
    /// Newest first.
    log: Vec<TradeEvent>,
    balances: Vec<Balance>,
    next_id: u64,
    /// The line of a proposed order that hasn't been settled yet.
    attempt: Option<u64>,
    /// What the signal slot last said, and since when.
    slot: (SignalKind, Option<Side>, i64),
    /// The log or the balances changed since the file was written.
    dirty: bool,
}

/// The side of an order: "yes" is Up, anything else Down.
fn order_side(order: &Order) -> Side {
    if order.outcome == "yes" {
        Side::Up
    } else {
        Side::Down
    }
}

/// The side held in `state`, with its contracts.
fn held(state: &TickState) -> Option<(Side, f64)> {
    let position = state.position.as_ref()?;
    let side = match position.side.as_str() {
        "up" => Side::Up,
        "down" => Side::Down,
        _ => return None,
    };
    (position.contracts > 0.0).then_some((side, position.contracts))
}

/// The model's reason for an order: the verdict after its "BUY UP:" head,
/// or else the signal line without its emoji.
fn why(response: &TickResponse) -> String {
    let verdict = response
        .state
        .as_ref()
        .and_then(|s| s.verdict.as_deref())
        .map(str::trim)
        .filter(|v| !v.is_empty());
    if let Some(verdict) = verdict {
        return match verdict.split_once(':') {
            Some((_, reason)) if !reason.trim().is_empty() => reason.trim().to_string(),
            _ => verdict.to_string(),
        };
    }
    response
        .signal
        .as_deref()
        .map(|signal| {
            signal
                .chars()
                .filter(|c| c.is_ascii() || c.is_alphanumeric() || "¢≤≥–—·".contains(*c))
                .collect::<String>()
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
        })
        .unwrap_or_default()
}

/// What is still held of `side` in `ticker` according to the log.
struct Lot {
    contracts: f64,
    cost_cents: f64,
    /// When the first of it was bought.
    since: i64,
}

/// A count this small is nothing: rounding left over from a sell.
const DUST: f64 = 1e-6;

fn open_lot(log: &[TradeEvent], ticker: &str, side: Side) -> Option<Lot> {
    let mut lot = Lot {
        contracts: 0.0,
        cost_cents: 0.0,
        since: 0,
    };
    // The log is newest first.
    for event in log.iter().rev() {
        if event.ticker != ticker || event.side != side {
            continue;
        }
        match event.kind {
            EventKind::Bought => {
                if lot.contracts <= DUST {
                    lot.since = event.time;
                    lot.contracts = 0.0;
                    lot.cost_cents = 0.0;
                }
                lot.contracts += event.contracts;
                lot.cost_cents += event.value_cents;
            }
            EventKind::Sold if lot.contracts > DUST => {
                let sold = event.contracts.min(lot.contracts);
                lot.cost_cents -= sold * lot.cost_cents / lot.contracts;
                lot.contracts -= sold;
            }
            _ => {}
        }
    }
    (lot.contracts > DUST).then_some(lot)
}

impl Snapshot {
    /// Today's profit and finished trades for the menu bar and headers:
    /// Kalshi's own figure (fees included) when the backend sends it, else
    /// the log's (before fees). None until a trade has finished.
    pub fn profit_today(&self) -> (Option<f64>, u32) {
        if let Some(today) = self.market.as_ref().and_then(|m| m.today.as_ref()) {
            if let Some(cents) = today.profit_cents.filter(|c| c.is_finite()) {
                let n = (today.wins.unwrap_or(0.0) + today.losses.unwrap_or(0.0)).max(0.0) as u32;
                return (Some(cents), n);
            }
        }
        let closed = self.summary.closed;
        ((closed > 0).then_some(self.summary.realized_cents), closed)
    }
}

impl TradeView {
    /// An empty record for `day` ("2026-11-25").
    pub fn new(day: &str) -> Self {
        TradeView {
            day: day.to_string(),
            running: false,
            problem: None,
            market: None,
            ticker: None,
            updated: None,
            refused: None,
            points: Vec::new(),
            spots: Vec::new(),
            live: None,
            log: Vec::new(),
            balances: Vec::new(),
            next_id: 1,
            attempt: None,
            slot: (SignalKind::Idle, None, 0),
            dirty: false,
        }
    }

    /// A new day starts an empty log.
    fn roll(&mut self, now: Now) {
        let day = now.day();
        if day != self.day {
            self.day = day;
            self.log.clear();
            self.balances.clear();
            self.attempt = None;
            self.dirty = true;
        }
    }

    /// An API trading run started.
    pub fn started(&mut self, now: Now) {
        self.roll(now);
        self.running = true;
        self.problem = None;
        self.refused = None;
        self.attempt = None;
        self.touch(now);
    }

    /// The run ended. A question still open was never answered.
    pub fn stopped(&mut self, now: Now) {
        self.running = false;
        self.problem = None;
        if let Some(event) = self.attempt_mut() {
            if event.kind == EventKind::Waiting {
                event.kind = EventKind::Skipped;
                event.note = "The run was stopped before you answered; not placed.".into();
            }
        }
        self.attempt = None;
        self.dirty = true;
        self.touch(now);
    }

    /// A step failed; the run tries again.
    pub fn problem(&mut self, why: &str) {
        self.problem = Some(why.to_string());
    }

    /// The proposed buy is now a question to the user.
    pub fn waiting(&mut self, now: Now) {
        if let Some(event) = self.attempt_mut() {
            event.kind = EventKind::Waiting;
            self.dirty = true;
        }
        self.touch(now);
    }

    /// The proposed order was not placed, and why.
    pub fn skipped(&mut self, now: Now, reason: &str) {
        self.settle(now, EventKind::Skipped, reason);
    }

    /// Placing the proposed order failed, and why.
    pub fn failed(&mut self, now: Now, reason: &str) {
        self.settle(now, EventKind::Failed, reason);
    }

    fn settle(&mut self, now: Now, kind: EventKind, reason: &str) {
        if let Some(event) = self.attempt_mut() {
            event.kind = kind;
            event.note = reason.to_string();
            self.dirty = true;
        }
        self.attempt = None;
        self.touch(now);
    }

    fn attempt_mut(&mut self) -> Option<&mut TradeEvent> {
        let id = self.attempt?;
        self.log.iter_mut().find(|e| e.id == id)
    }

    /// Record one answer of the trading step. `approved`: it was asked to
    /// place the order proposed just before (see [`classify`]).
    pub fn tick(&mut self, now: Now, response: &TickResponse, approved: bool) {
        self.roll(now);
        self.problem = None;
        self.updated = Some(now.unix);
        self.refused = response.refused.clone();
        self.see(now.unix, response);

        // A proposal nobody followed up on stays in the log as a SIGNAL.
        let open = self.attempt.take().filter(|_| approved);
        if let Some(kind) = classify(response, approved) {
            self.dirty = true;
            let id = match open {
                Some(id) => id,
                None => match &response.order {
                    Some(order) => self.propose(now.unix, order, response),
                    // Nothing was proposed, so there is nothing to skip.
                    None => 0,
                },
            };
            self.outcome(id, now.unix, kind, response);
            if kind == EventKind::Signal {
                self.attempt = Some(id);
            }
        }
        self.touch(now);
    }

    /// The market and the balance of this step.
    fn see(&mut self, unix: i64, response: &TickResponse) {
        let Some(state) = &response.state else {
            self.market = None;
            return;
        };
        let ticker = state.ticker.clone().or_else(|| response.ticker.clone());
        if ticker.is_some() && ticker != self.ticker {
            // A new market: its chart starts empty, and a live price read
            // for another coin no longer applies.
            self.points.clear();
            self.spots.clear();
            self.live = None;
            self.ticker = ticker;
        }
        if let Some(spot) = state.spot {
            self.spot(unix, spot);
        }
        let due = self
            .points
            .last()
            .is_none_or(|last| unix - last.t >= POINT_EVERY_SECS);
        if due && (state.spot.is_some() || state.up_ask.is_some() || state.down_ask.is_some()) {
            self.points.push(Point {
                t: unix,
                spot: state.spot,
                target: state.target,
                up_ask: state.up_ask,
                down_ask: state.down_ask,
                fair_up: state.fair_up,
                seconds_left: state.seconds_left.or(response.seconds_left.map(f64::from)),
            });
            self.points.retain(|p| p.t > unix - KEEP_POINTS_SECS);
        }
        if let Some(cents) = state.balance_cents.filter(|c| c.is_finite()) {
            if self.balances.last().is_none_or(|last| last.cents != cents) {
                self.balances.push(Balance { t: unix, cents });
                if self.balances.len() > MAX_BALANCES {
                    // Keep the day's first reading: the chart starts there.
                    self.balances.remove(1);
                }
                self.dirty = true;
            }
        }
        self.market = Some(state.clone());
    }

    /// A reading of the coin's price from the live feed, between trading
    /// steps. It moves the charts and the big number; nothing is decided
    /// on it.
    ///
    /// `coin` is the coin the reading is for: one for another coin (the
    /// market switched while it was being read) is dropped, so a ZEC price
    /// never lands on an Ethereum market's chart.
    pub fn price(&mut self, now: Now, value: f64, coin: &str) {
        if value.is_finite() && value > 0.0 && coin.eq_ignore_ascii_case(&self.feed_coin()) {
            self.spot(now.unix, value);
        }
    }

    /// The coin the live feed should read: the current market's, else ZEC.
    pub fn feed_coin(&self) -> String {
        self.market
            .as_ref()
            .and_then(|m| m.coin.clone())
            .filter(|c| !c.trim().is_empty())
            .unwrap_or_else(|| "ZEC".into())
    }

    fn spot(&mut self, unix: i64, value: f64) {
        let reading = Spot { t: unix, v: value };
        self.live = Some(reading);
        match self.spots.last_mut() {
            // Two readings in one second: the newer one stands.
            Some(last) if unix - last.t < SPOT_EVERY_SECS => last.v = value,
            _ => self.spots.push(reading),
        }
        self.spots.retain(|p| p.t > unix - KEEP_POINTS_SECS);
    }

    /// True while an API trading run is going.
    pub fn running(&self) -> bool {
        self.running
    }

    /// A new line for a proposed order. Returns its id.
    fn propose(&mut self, unix: i64, order: &Order, response: &TickResponse) -> u64 {
        let id = self.next_id;
        self.next_id += 1;
        self.log.insert(
            0,
            TradeEvent {
                id,
                time: unix,
                ticker: order.ticker.clone(),
                kind: EventKind::Signal,
                buy: order.is_buy(),
                side: order_side(order),
                contracts: order.count,
                price_cents: order.price_cents,
                value_cents: order.count * order.price_cents,
                entry_cents: None,
                result_cents: None,
                held_secs: None,
                note: why(response),
                spot: response.state.as_ref().and_then(|s| s.spot),
            },
        );
        self.log.truncate(MAX_LOG);
        id
    }

    /// Give line `id` its outcome.
    fn outcome(&mut self, id: u64, unix: i64, kind: EventKind, response: &TickResponse) {
        let Some(index) = self.log.iter().position(|e| e.id == id) else {
            return;
        };
        let mut event = self.log[index].clone();
        event.kind = kind;
        match kind {
            EventKind::Signal | EventKind::Waiting => {}
            EventKind::Bought | EventKind::Sold => {
                event.time = unix;
                if let (Some(order), Some(placed)) = (&response.order, &response.placed) {
                    event.contracts = placed.filled;
                    event.price_cents = placed.average_cents().unwrap_or(order.price_cents);
                    event.value_cents = event.contracts * event.price_cents;
                }
                if let Some(spot) = response.state.as_ref().and_then(|s| s.spot) {
                    event.spot = Some(spot);
                }
                if kind == EventKind::Sold {
                    // What it cost, from the lines older than this one.
                    if let Some(lot) = open_lot(&self.log[index + 1..], &event.ticker, event.side) {
                        let entry = lot.cost_cents / lot.contracts;
                        event.entry_cents = Some(entry);
                        event.result_cents = Some(event.contracts * (event.price_cents - entry));
                        event.held_secs = Some((unix - lot.since).max(0));
                    }
                }
            }
            EventKind::NotFilled => {
                event.note = format!(
                    "The price moved; nothing was {}.",
                    if event.buy { "bought" } else { "sold" }
                );
            }
            EventKind::Skipped => {
                event.note =
                    "After a fresh look the model no longer wanted this order; not placed.".into();
            }
            EventKind::Failed => {
                event.note = response
                    .order_error
                    .clone()
                    .unwrap_or_else(|| "The order was refused.".into());
            }
        }
        self.log[index] = event;
    }

    /// What the signal slot says now.
    fn signal(&self) -> CurrentSignal {
        let since = self.slot.2;
        let slot = |kind, side, contracts, price_cents, note: &str| CurrentSignal {
            kind,
            side,
            contracts,
            price_cents,
            note: note.to_string(),
            since,
        };
        if !self.running {
            return slot(SignalKind::Idle, None, None, None, "");
        }
        let open = self
            .attempt
            .and_then(|id| self.log.iter().find(|e| e.id == id));
        if let Some(event) = open {
            let kind = match (event.kind, event.buy) {
                (EventKind::Waiting, _) => SignalKind::WaitingOk,
                (_, true) => SignalKind::Buy,
                (_, false) => SignalKind::Sell,
            };
            return slot(
                kind,
                Some(event.side),
                Some(event.contracts),
                Some(event.price_cents),
                &event.note,
            );
        }
        let Some(state) = &self.market else {
            return slot(
                SignalKind::Watching,
                None,
                None,
                None,
                "No market is open right now.",
            );
        };
        let verdict = state.verdict.as_deref().unwrap_or_default();
        match held(state) {
            Some((side, contracts)) => {
                let selling = verdict.starts_with("SELL NOW");
                let (bid, entry) = (
                    match side {
                        Side::Up => state.up_bid,
                        Side::Down => state.down_bid,
                    },
                    state.position.as_ref().and_then(|p| p.entry_cents),
                );
                slot(
                    if selling {
                        SignalKind::Sell
                    } else {
                        SignalKind::Holding
                    },
                    Some(side),
                    Some(contracts),
                    if selling {
                        bid.or(state.sell_at)
                    } else {
                        entry
                    },
                    verdict,
                )
            }
            None => {
                let note = match &self.refused {
                    Some(reason) => format!("No buy: {reason}."),
                    None => verdict.to_string(),
                };
                slot(SignalKind::Watching, None, None, None, &note)
            }
        }
    }

    /// Note when the signal slot changes what it says.
    fn touch(&mut self, now: Now) {
        let signal = self.signal();
        if (signal.kind, signal.side) != (self.slot.0, self.slot.1) {
            self.slot = (signal.kind, signal.side, now.unix);
        }
    }

    fn summary(&self) -> Summary {
        let mut summary = Summary::default();
        let mut held_total = 0.0;
        for event in &self.log {
            match (event.kind, event.result_cents) {
                (EventKind::Bought, _) => summary.bought += 1,
                (EventKind::Sold, Some(result)) => {
                    summary.closed += 1;
                    summary.realized_cents += result;
                    // Under half a cent either way is neither.
                    if result >= 0.5 {
                        summary.won += 1;
                    } else if result <= -0.5 {
                        summary.lost += 1;
                    }
                    held_total += event.held_secs.unwrap_or(0) as f64;
                }
                (EventKind::Sold, None) => summary.unknown += 1,
                _ => {}
            }
        }
        if summary.closed > 0 {
            summary.avg_hold_secs = Some(held_total / f64::from(summary.closed));
        }
        summary
    }

    /// What the screens draw.
    pub fn snapshot(&self) -> Snapshot {
        Snapshot {
            running: self.running,
            problem: self.problem.clone(),
            day: self.day.clone(),
            market: self.market.clone(),
            ticker: self.ticker.clone(),
            updated: self.updated,
            points: self.points.clone(),
            spots: self.spots.clone(),
            live: self.live,
            signal: self.signal(),
            log: self
                .log
                .iter()
                .map(|event| EventView {
                    label: event.kind.label(),
                    event: event.clone(),
                })
                .collect(),
            balances: self.balances.clone(),
            summary: self.summary(),
        }
    }

    /// True once after the log or the balances changed: time to [`save`].
    pub fn take_dirty(&mut self) -> bool {
        std::mem::take(&mut self.dirty)
    }
}

/// Read today's log. A missing or damaged file, or one from another day,
/// is an empty log: it is a record to look at, and never stops a trade.
pub fn load(path: &Path, now: Now) -> TradeView {
    let day = now.day();
    let mut view = TradeView::new(&day);
    let saved = std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Saved>(&text).ok());
    if let Some(saved) = saved.filter(|s| s.day == day) {
        view.next_id = saved
            .log
            .iter()
            .map(|e| e.id + 1)
            .max()
            .unwrap_or(1)
            .max(saved.next_id);
        view.log = saved.log;
        view.log.truncate(MAX_LOG);
        view.balances = saved.balances;
        // A question nobody is asking any more.
        for event in &mut view.log {
            if event.kind == EventKind::Waiting {
                event.kind = EventKind::Skipped;
                event.note = "Monemetrics was closed before you answered; not placed.".into();
            }
        }
    }
    view
}

/// Write today's log: private to the user, and whole or not at all.
pub fn save(path: &Path, view: &TradeView) -> Result<(), String> {
    let saved = Saved {
        day: view.day.clone(),
        next_id: view.next_id,
        log: view.log.clone(),
        balances: view.balances.clone(),
    };
    let text = serde_json::to_string(&saved).map_err(|e| e.to_string())?;
    write_private(path, &text).map_err(|e| format!("Couldn’t save the trade log: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::apirun::{Placed, Position};

    /// 2026-11-25 03:30:00 UTC.
    const T0: i64 = 1_795_577_400;

    fn at(secs: i64) -> Now {
        Now {
            unix: T0 + secs,
            utc_offset: 0,
        }
    }

    fn order(action: &str, outcome: &str) -> Order {
        Order {
            ticker: "KXZEC15M-A".into(),
            outcome: outcome.into(),
            action: action.into(),
            count: 2.5,
            price_cents: 40.0,
            text: String::new(),
        }
    }

    fn placed(filled: f64, average: Option<&str>) -> Placed {
        Placed {
            order_id: "o1".into(),
            filled,
            remaining: 0.0,
            average_price: average.map(str::to_string),
        }
    }

    fn state(ticker: &str, spot: f64) -> TickState {
        TickState {
            coin: Some("ZEC".into()),
            ticker: Some(ticker.into()),
            target: Some(730.0),
            spot: Some(spot),
            up_ask: Some(41.0),
            up_bid: Some(39.0),
            down_ask: Some(61.0),
            down_bid: Some(59.0),
            fair_up: Some(0.48),
            verdict: Some("HOLD: no edge".into()),
            balance_cents: Some(1500.0),
            ..TickState::default()
        }
    }

    fn watching(ticker: &str, spot: f64) -> TickResponse {
        TickResponse {
            state: Some(state(ticker, spot)),
            ..TickResponse::default()
        }
    }

    fn with_order(
        action: &str,
        outcome: &str,
        fill: Option<Placed>,
        verdict: &str,
    ) -> TickResponse {
        let mut response = watching("KXZEC15M-A", 731.0);
        response.order = Some(order(action, outcome));
        response.placed = fill;
        response.state.as_mut().unwrap().verdict = Some(verdict.into());
        response
    }

    fn running() -> TradeView {
        let mut view = TradeView::new(&at(0).day());
        view.started(at(0));
        view
    }

    #[test]
    fn only_a_fill_is_bought_or_sold() {
        let buy = |fill| with_order("buy", "yes", fill, "BUY UP: cheap");
        let sell = |fill| with_order("sell", "yes", fill, "SELL NOW: fair");
        // Proposed, nothing placed.
        assert_eq!(classify(&buy(None), false), Some(EventKind::Signal));
        assert_eq!(classify(&sell(None), false), Some(EventKind::Signal));
        // Filled.
        let filled = || Some(placed(2.5, Some("0.4000")));
        assert_eq!(classify(&buy(filled()), false), Some(EventKind::Bought));
        assert_eq!(classify(&buy(filled()), true), Some(EventKind::Bought));
        assert_eq!(classify(&sell(filled()), false), Some(EventKind::Sold));
        // Placed, nothing filled.
        let none = || Some(placed(0.0, None));
        assert_eq!(classify(&buy(none()), true), Some(EventKind::NotFilled));
        assert_eq!(classify(&sell(none()), false), Some(EventKind::NotFilled));
        // Approved, but a fresh look placed nothing.
        assert_eq!(classify(&buy(None), true), Some(EventKind::Skipped));
        assert_eq!(
            classify(&watching("KXZEC15M-A", 731.0), true),
            Some(EventKind::Skipped)
        );
        // Kalshi refused it, even if the answer also carries a fill of 0.
        let mut failed = buy(none());
        failed.order_error = Some("insufficient balance".into());
        assert_eq!(classify(&failed, true), Some(EventKind::Failed));
        // Just watching.
        assert_eq!(classify(&watching("KXZEC15M-A", 731.0), false), None);

        // The words: past tense only for fills.
        for kind in [
            EventKind::Signal,
            EventKind::Waiting,
            EventKind::NotFilled,
            EventKind::Skipped,
            EventKind::Failed,
        ] {
            assert!(!kind.executed());
            assert!(!kind.label().contains("BOUGHT") && !kind.label().contains("SOLD"));
        }
        assert_eq!(EventKind::Bought.label(), "BOUGHT");
        assert_eq!(EventKind::Sold.label(), "SOLD");
        assert_eq!(EventKind::Waiting.label(), "WAITING FOR YOUR OK");
        assert_eq!(EventKind::Failed.label(), "ORDER FAILED");
    }

    #[test]
    fn an_approved_buy_is_one_line_that_ends_bought_at_the_fill() {
        let mut view = running();
        view.tick(
            at(10),
            &with_order("buy", "yes", None, "BUY UP: ask 40¢ ≤ 44¢"),
            false,
        );
        let snap = view.snapshot();
        assert_eq!(snap.log.len(), 1);
        assert_eq!(snap.log[0].label, "SIGNAL");
        assert_eq!(snap.log[0].event.note, "ask 40¢ ≤ 44¢");
        assert_eq!(snap.signal.kind, SignalKind::Buy);
        assert_eq!(snap.signal.side, Some(Side::Up));

        view.waiting(at(11));
        let snap = view.snapshot();
        assert_eq!(snap.log[0].label, "WAITING FOR YOUR OK");
        assert_eq!(snap.signal.kind, SignalKind::WaitingOk);
        assert_eq!(snap.summary.bought, 0);

        // Filled a little differently from what was proposed.
        view.tick(
            at(20),
            &with_order("buy", "yes", Some(placed(2.4, Some("0.4100"))), "HOLD"),
            true,
        );
        let snap = view.snapshot();
        assert_eq!(snap.log.len(), 1);
        let line = &snap.log[0];
        assert_eq!(line.label, "BOUGHT");
        assert_eq!(line.event.id, 1);
        assert_eq!(line.event.time, T0 + 20);
        assert_eq!(line.event.contracts, 2.4);
        assert!((line.event.price_cents - 41.0).abs() < 1e-9);
        assert!((line.event.value_cents - 98.4).abs() < 1e-9);
        // The reason it was bought for is kept.
        assert_eq!(line.event.note, "ask 40¢ ≤ 44¢");
        assert_eq!(snap.summary.bought, 1);
        assert_eq!(snap.summary.closed, 0);
    }

    #[test]
    fn a_sell_closes_the_trade_with_its_result() {
        let mut view = running();
        view.tick(
            at(0),
            &with_order(
                "buy",
                "no",
                Some(placed(2.0, Some("0.4000"))),
                "BUY DOWN: x",
            ),
            false,
        );
        view.tick(
            at(30),
            &with_order(
                "buy",
                "no",
                Some(placed(2.0, Some("0.5000"))),
                "BUY DOWN: x",
            ),
            false,
        );
        // Half sold at 60¢: bought at an average of 45¢.
        view.tick(
            at(100),
            &with_order(
                "sell",
                "no",
                Some(placed(2.0, Some("0.6000"))),
                "SELL NOW: reached fair value",
            ),
            false,
        );
        let snap = view.snapshot();
        let sold = &snap.log[0];
        assert_eq!(sold.label, "SOLD");
        assert_eq!(sold.event.side, Side::Down);
        assert!((sold.event.entry_cents.unwrap() - 45.0).abs() < 1e-9);
        assert!((sold.event.result_cents.unwrap() - 30.0).abs() < 1e-9);
        assert_eq!(sold.event.held_secs, Some(100));
        assert_eq!(sold.event.note, "reached fair value");
        // The rest at a loss.
        view.tick(
            at(160),
            &with_order(
                "sell",
                "no",
                Some(placed(2.0, Some("0.3000"))),
                "SELL NOW: late",
            ),
            false,
        );
        let summary = view.snapshot().summary;
        assert_eq!((summary.closed, summary.won, summary.lost), (2, 1, 1));
        assert!((summary.realized_cents - 0.0).abs() < 1e-9);
        assert_eq!(summary.avg_hold_secs, Some(130.0));
        assert_eq!(summary.bought, 2);
        // Nothing is left of that lot: a later sell has no known cost.
        view.tick(
            at(200),
            &with_order(
                "sell",
                "no",
                Some(placed(1.0, Some("0.3000"))),
                "SELL NOW: late",
            ),
            false,
        );
        let snap = view.snapshot();
        assert_eq!(snap.log[0].event.result_cents, None);
        assert_eq!(snap.summary.unknown, 1);
        assert_eq!(snap.summary.closed, 2);
    }

    #[test]
    fn what_was_not_placed_never_reads_as_a_trade() {
        // Declined.
        let mut view = running();
        let propose = with_order("buy", "yes", None, "BUY UP: cheap");
        view.tick(at(0), &propose, false);
        view.waiting(at(1));
        view.skipped(at(5), "You said no; not placed.");
        let snap = view.snapshot();
        assert_eq!(snap.log[0].label, "SKIPPED");
        assert_eq!(snap.log[0].event.note, "You said no; not placed.");
        assert_eq!(snap.signal.kind, SignalKind::Watching);

        // Approved, but the fresh look disagrees.
        view.tick(at(10), &propose, false);
        view.waiting(at(11));
        let mut expired = watching("KXZEC15M-A", 731.0);
        expired.approval_expired = true;
        view.tick(at(15), &expired, true);
        let snap = view.snapshot();
        assert_eq!(snap.log.len(), 2);
        assert_eq!(snap.log[0].label, "SKIPPED");
        assert!(snap.log[0].event.note.contains("fresh look"));

        // Approved and placed, nothing filled.
        view.tick(at(20), &propose, false);
        view.tick(
            at(25),
            &with_order("buy", "yes", Some(placed(0.0, None)), "BUY UP: cheap"),
            true,
        );
        assert_eq!(view.snapshot().log[0].label, "NOT FILLED");

        // Kalshi refused.
        view.tick(at(30), &propose, false);
        let mut refused = with_order("buy", "yes", None, "BUY UP: cheap");
        refused.order_error = Some("insufficient balance".into());
        view.tick(at(35), &refused, true);
        let snap = view.snapshot();
        assert_eq!(snap.log[0].label, "ORDER FAILED");
        assert_eq!(snap.log[0].event.note, "insufficient balance");

        // The request itself failed.
        view.tick(at(40), &propose, false);
        view.failed(at(45), "No answer from the trading step.");
        assert_eq!(view.snapshot().log[0].label, "ORDER FAILED");

        // A proposal nobody followed up on stays a signal.
        view.tick(at(50), &propose, false);
        view.tick(at(51), &watching("KXZEC15M-A", 731.0), false);
        let snap = view.snapshot();
        assert_eq!(snap.log[0].label, "SIGNAL");
        assert_eq!(snap.log.len(), 6);
        assert_eq!(snap.summary, Summary::default());

        // Stopping with a question open skips it.
        view.tick(at(60), &propose, false);
        view.waiting(at(61));
        view.stopped(at(62));
        let snap = view.snapshot();
        assert_eq!(snap.log[0].label, "SKIPPED");
        assert_eq!(snap.signal.kind, SignalKind::Idle);
        assert!(!snap.running);
    }

    #[test]
    fn points_are_spaced_kept_half_an_hour_and_start_over_with_a_market() {
        let mut view = running();
        for second in 0..10 {
            view.tick(
                at(second),
                &watching("KXZEC15M-A", 730.0 + second as f64),
                false,
            );
        }
        let snap = view.snapshot();
        // One every two seconds.
        assert_eq!(snap.points.len(), 5);
        assert_eq!(snap.points[0].t, T0);
        assert_eq!(snap.points[4].spot, Some(738.0));
        assert_eq!(snap.ticker.as_deref(), Some("KXZEC15M-A"));

        // A trade in this market.
        view.tick(
            at(12),
            &with_order("buy", "yes", Some(placed(1.0, Some("0.4000"))), "BUY UP: x"),
            false,
        );

        // Half an hour on, the old points are gone.
        view.tick(
            at(KEEP_POINTS_SECS + 5),
            &watching("KXZEC15M-A", 700.0),
            false,
        );
        let snap = view.snapshot();
        assert_eq!(
            snap.points.iter().map(|p| p.t - T0).collect::<Vec<_>>(),
            vec![6, 8, 12, KEEP_POINTS_SECS + 5]
        );

        // A new market: the chart starts empty; the log keeps the old
        // market's line, under the old market's name.
        view.tick(
            at(KEEP_POINTS_SECS + 7),
            &watching("KXZEC15M-B", 701.0),
            false,
        );
        let snap = view.snapshot();
        assert_eq!(snap.points.len(), 1);
        assert_eq!(snap.ticker.as_deref(), Some("KXZEC15M-B"));
        assert_eq!(snap.log.len(), 1);
        assert_eq!(snap.log[0].event.ticker, "KXZEC15M-A");
        assert!(snap
            .log
            .iter()
            .all(|e| Some(&e.event.ticker) != snap.ticker.as_ref()));

        // The live feed's readings join the steps', once a second, and
        // start over with the market like the points do.
        assert_eq!(snap.spots.len(), 1);
        let coin = view.feed_coin();
        view.price(at(KEEP_POINTS_SECS + 8), 701.5, &coin);
        view.price(at(KEEP_POINTS_SECS + 8), 701.6, &coin);
        view.price(at(KEEP_POINTS_SECS + 8), f64::NAN, &coin);
        // A reading for another coin never lands on this market's chart.
        view.price(at(KEEP_POINTS_SECS + 8), 1686.0, "ETH");
        let snap = view.snapshot();
        assert_eq!(
            snap.spots,
            vec![
                Spot {
                    t: T0 + KEEP_POINTS_SECS + 7,
                    v: 701.0
                },
                Spot {
                    t: T0 + KEEP_POINTS_SECS + 8,
                    v: 701.6
                },
            ]
        );
        assert_eq!(snap.live, snap.spots.last().copied());
        // They never touch the log or what the model saw.
        assert_eq!(snap.log.len(), 1);
        assert_eq!(snap.market.as_ref().unwrap().spot, Some(701.0));

        // No state: no market, and the points wait.
        view.tick(at(KEEP_POINTS_SECS + 9), &TickResponse::default(), false);
        let snap = view.snapshot();
        assert_eq!(snap.market, None);
        assert_eq!(snap.points.len(), 1);
        assert_eq!(snap.signal.kind, SignalKind::Watching);
    }

    #[test]
    fn the_log_is_capped_and_a_new_day_starts_it_again() {
        let mut view = running();
        for n in 0..(MAX_LOG as i64 + 20) {
            view.tick(
                at(n),
                &with_order("buy", "yes", Some(placed(1.0, Some("0.4000"))), "BUY UP: x"),
                false,
            );
        }
        let snap = view.snapshot();
        assert_eq!(snap.log.len(), MAX_LOG);
        // Newest first, ids still going up.
        assert_eq!(snap.log[0].event.id, MAX_LOG as u64 + 20);
        assert!(snap.log[0].event.time > snap.log[1].event.time);
        // The balance is recorded when it changes, not every step.
        assert_eq!(snap.balances.len(), 1);

        view.tick(at(86_400), &watching("KXZEC15M-Z", 700.0), false);
        let snap = view.snapshot();
        assert_eq!(snap.day, "2026-11-26");
        assert!(snap.log.is_empty());
        assert_eq!(snap.balances.len(), 1);
    }

    #[test]
    fn the_slot_follows_the_position_and_keeps_its_time() {
        let mut view = TradeView::new(&at(0).day());
        assert_eq!(view.snapshot().signal.kind, SignalKind::Idle);
        view.started(at(0));
        view.tick(at(1), &watching("KXZEC15M-A", 731.0), false);
        let signal = view.snapshot().signal;
        assert_eq!(signal.kind, SignalKind::Watching);
        assert_eq!(signal.note, "HOLD: no edge");
        assert_eq!(signal.since, T0);

        let mut holding = watching("KXZEC15M-A", 731.0);
        {
            let state = holding.state.as_mut().unwrap();
            state.position = Some(Position {
                side: "down".into(),
                contracts: 2.0,
                entry_cents: Some(55.0),
                ..Position::default()
            });
            state.verdict = Some("HOLD: below fair value".into());
        }
        view.tick(at(5), &holding, false);
        view.tick(at(9), &holding, false);
        let signal = view.snapshot().signal;
        assert_eq!(signal.kind, SignalKind::Holding);
        assert_eq!(signal.side, Some(Side::Down));
        assert_eq!(signal.price_cents, Some(55.0));
        // Unchanged since the first step that said so.
        assert_eq!(signal.since, T0 + 5);

        holding.state.as_mut().unwrap().verdict = Some("SELL NOW: reached fair value".into());
        view.tick(at(12), &holding, false);
        let signal = view.snapshot().signal;
        assert_eq!(signal.kind, SignalKind::Sell);
        assert_eq!(signal.price_cents, Some(59.0));
        assert_eq!(signal.since, T0 + 12);

        // A limit stops a buy the model wanted.
        let mut refused = watching("KXZEC15M-A", 731.0);
        refused.refused = Some("today’s buys are used up".into());
        view.tick(at(20), &refused, false);
        let signal = view.snapshot().signal;
        assert_eq!(signal.kind, SignalKind::Watching);
        assert_eq!(signal.note, "No buy: today’s buys are used up.");

        view.problem("the trading step answered 502");
        assert!(view.snapshot().problem.is_some());
        view.tick(at(21), &watching("KXZEC15M-A", 731.0), false);
        assert_eq!(view.snapshot().problem, None);
    }

    #[test]
    fn todays_log_survives_a_restart_and_yesterdays_does_not() {
        let dir = std::env::temp_dir().join(format!("edart-tradeview-{}", std::process::id()));
        let path = dir.join("trade-log.json");
        let _ = std::fs::remove_file(&path);
        assert!(load(&path, at(0)).snapshot().log.is_empty());

        let mut view = running();
        assert!(!view.take_dirty());
        view.tick(
            at(1),
            &with_order("buy", "yes", Some(placed(1.0, Some("0.4000"))), "BUY UP: x"),
            false,
        );
        view.tick(at(3), &with_order("buy", "yes", None, "BUY UP: x"), false);
        view.waiting(at(4));
        assert!(view.take_dirty());
        assert!(!view.take_dirty());
        save(&path, &view).unwrap();

        let back = load(&path, at(600));
        let snap = back.snapshot();
        assert!(!snap.running);
        assert_eq!(snap.log.len(), 2);
        // The question went with the app.
        assert_eq!(snap.log[0].label, "SKIPPED");
        assert_eq!(snap.log[1].label, "BOUGHT");
        assert_eq!(snap.balances.len(), 1);
        assert_eq!(snap.summary.bought, 1);
        // New lines carry on from the old ids.
        let mut back = back;
        back.started(at(601));
        back.tick(at(602), &with_order("buy", "yes", None, "BUY UP: x"), false);
        assert_eq!(back.snapshot().log[0].event.id, 3);

        assert!(load(&path, at(86_400)).snapshot().log.is_empty());
        std::fs::write(&path, "not json").unwrap();
        assert!(load(&path, at(0)).snapshot().log.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn profit_today_prefers_kalshis_figure() {
        let mut view = running();
        view.tick(at(1), &watching("KXZEC15M-A", 731.0), false);
        assert_eq!(view.snapshot().profit_today(), (None, 0));
        let mut r = watching("KXZEC15M-A", 731.0);
        r.state.as_mut().unwrap().today = Some(crate::apirun::Today {
            profit_cents: Some(594.0),
            wins: Some(4.0),
            losses: Some(1.0),
            trades: vec![],
        });
        view.tick(at(2), &r, false);
        assert_eq!(view.snapshot().profit_today(), (Some(594.0), 5));
    }
}
