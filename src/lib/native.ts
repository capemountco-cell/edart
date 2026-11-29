/**
 * Every call from the UI to Rust goes through this file, so the command
 * surface is visible in one place and argument shapes cannot drift.
 */

import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

/** True inside the Tauri window; false in a plain browser tab. */
export function nativeAvailable(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function call<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (!nativeAvailable()) {
    throw new Error(
      "The native side is not running. Start the app with `npm run dev`.",
    );
  }
  return invoke<T>(command, args);
}

/**
 * Which window this page is in: "main" for the app, "panel" for the menu
 * bar panel (`?panel` shows the panel in a browser too).
 */
export function windowLabel(): string {
  if (!nativeAvailable()) {
    return typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).has("panel")
      ? "panel"
      : "main";
  }
  try {
    return getCurrentWebviewWindow().label;
  } catch {
    return "main";
  }
}

/** The menu bar panel's buttons. */
export const panelOpenApp = () => call<void>("panel_open_app");
export const panelHide = () => call<void>("panel_hide");
export const panelQuit = () => call<void>("panel_quit");

/** Mirrors `edart_core::status::Phase`. */
export type Phase =
  | "unsupported"
  | "notStarted"
  | "needsPermission"
  | "bluetoothOff"
  | "starting"
  | "broken"
  | "waitingForPhone"
  | "pairing"
  | "refreshing"
  | "connected"
  | "paused";

/** Mirrors `edart_core::status::StatusView`. */
export interface BluetoothStatus {
  phase: Phase;
  supported: boolean;
  state: string;
  published: boolean;
  advertising: boolean;
  subscribed: boolean;
  phoneSeen: boolean;
  paused: boolean;
  /** The iPhone holds an old copy of Monemetrics's setup and was told to look again. */
  refreshing: boolean;
  macName: string | null;
  failedServices: string[];
  error: string | null;
  /** Recent Bluetooth events, oldest first. */
  events: string[];
}

/** Mirrors `edart_core::gesture::Screen`. */
export interface Screen {
  width: number;
  height: number;
}

/** Mirrors `edart_core::gesture::Gesture` (serde tag "type"). */
export type Gesture =
  | { type: "tap"; x: number; y: number }
  | { type: "double_tap"; x: number; y: number }
  | { type: "long_press"; x: number; y: number; ms?: number }
  | {
      type: "swipe";
      from_x: number;
      from_y: number;
      to_x: number;
      to_y: number;
      ms?: number;
    }
  | { type: "type_text"; text: string }
  | { type: "press_home" };

/** Mirrors `edart_core::usb::readiness::UsbPhase`. */
export type UsbPhase =
  | "unsupported"
  | "hostMissing"
  | "noDevice"
  | "restarting"
  | "untrusted"
  | "locked"
  | "oldIos"
  | "developerModeOff"
  | "developerModeManual"
  | "confirmDeveloperMode"
  | "xcodeMissing"
  | "notPrepared"
  | "preparing"
  | "diskImageMissing"
  | "serviceUnavailable"
  | "ready";

/** Mirrors `edart_core::usb::readiness::UsbStatus`. */
export interface UsbStatus {
  phase: UsbPhase;
  deviceName: string | null;
  iosVersion: string | null;
  developerMode: boolean | null;
  coreDeviceVersion: string | null;
  error: string | null;
  /** Recent USB events, oldest first. */
  events: string[];
}

/** Mirrors `edart_core::usb::readiness::DeveloperModeOutcome`. */
export type DeveloperModeOutcome = "restarting" | "useSettings";

export const usbStatus = () => call<UsbStatus>("usb_status");
/** Ask the plugged-in iPhone to turn Developer Mode on. */
export const usbEnableDeveloperMode = () =>
  call<DeveloperModeOutcome>("usb_enable_developer_mode");
/** Connect to the iPhone's developer services. Can take a minute. */
export const usbPrepare = () => call<void>("usb_prepare");

export const bluetoothStatus = () => call<BluetoothStatus>("bt_status");
export const startBluetooth = () => call<void>("bt_start");
export const restartBluetooth = () => call<void>("bt_restart");
export const pauseBluetooth = () => call<void>("bt_pause");
export const resumeBluetooth = () => call<void>("bt_resume");
export const reachOut = () => call<void>("bt_reach_out");
export const openBluetoothSettings = () =>
  call<void>("open_bluetooth_settings");
export const perform = (gesture: Gesture, screen: Screen) =>
  call<void>("perform", { gesture, screen });

/** Mirrors `edart_core::mirror::MirrorPhase`. */
export type MirrorPhase =
  | "unsupported"
  | "off"
  | "needsPermission"
  | "denied"
  | "noDevice"
  | "starting"
  | "stalled"
  | "dark"
  | "live";

/** Mirrors `edart_core::mirror::CameraAccess`. */
export type CameraAccess =
  | "unknown"
  | "notDetermined"
  | "denied"
  | "restricted"
  | "allowed";

/** Mirrors `edart_core::mirror::MirrorStatus`. */
export interface MirrorStatus {
  phase: MirrorPhase;
  access: CameraAccess;
  deviceName: string | null;
  /** Size of the mirrored frame; gestures use it as their screen units. */
  width: number | null;
  height: number | null;
  orientation: "portrait" | "landscape" | null;
  /** Goes up with every new frame. */
  seq: number;
  error: string | null;
  /** Recent mirror events, oldest first. */
  events: string[];
}

export const mirrorStatus = () => call<MirrorStatus>("mirror_status");
/** Start showing the iPhone's screen. Asks for Camera access once. */
export const startMirror = () => call<void>("mirror_start");
export const openCameraSettings = () => call<void>("open_camera_settings");
/**
 * Address of the newest mirror frame (a JPEG). `n` only makes each address
 * different, so the webview fetches it again.
 */
export const frameUrl = (n: number) =>
  `${convertFileSrc("frame.jpg", "edart")}?n=${n}`;

/** Mirrors `edart_core::settings::SettingsView`. The token is never sent. */
export interface SettingsView {
  tokenSet: boolean;
  apiBase: string;
  apiBaseIsDefault: boolean;
  /** Where the settings file is. */
  path: string;
  /** Sent to the agent with every step; empty when there are none. */
  instructions: string;
  /** The agent may type text of its own, not only what the user wrote. */
  allowTyping: boolean;
}

/**
 * Mirrors `edart_core::settings::SettingsChange`. A field left out is left
 * alone; an empty string clears it.
 */
export interface SettingsChange {
  token?: string;
  apiBase?: string;
  instructions?: string;
  allowTyping?: boolean;
}

/** Mirrors `edart_core::agent::ConnectionTest`. */
export interface ConnectionTest {
  reachable: boolean;
  token: "accepted" | "refused" | "serviceBroken" | "unexpected" | null;
  message: string;
}

export const getSettings = () => call<SettingsView>("settings_get");
export const setSettings = (change: SettingsChange) =>
  call<SettingsView>("settings_set", { change });
/** Check that the AI service answers and accepts the saved token. */
export const testSettings = () => call<ConnectionTest>("settings_test");

/** Mirrors `edart_core::agent::Entry` (serde tag "kind"). */
export type AgentEntry =
  | { kind: "goal"; text: string }
  | { kind: "step"; n: number; thought: string; action: string }
  | { kind: "note"; text: string }
  | { kind: "problem"; text: string }
  | { kind: "finished"; success: boolean; text: string };

/** Mirrors `edart_core::agent::AgentStatus`. */
export interface AgentStatus {
  running: boolean;
  stopping: boolean;
  step: number;
  maxSteps: number;
  entries: AgentEntry[];
}

export const agentStatus = () => call<AgentStatus>("agent_status");
/** Start the agent on a goal. Rejects with a sentence when it can't. */
export const startAgent = (goal: string) => call<void>("agent_start", { goal });
/** Start an API trading run: Kalshi's API, no iPhone needed. */
export const startApiTrading = () => call<void>("api_trade_start");
/** Say something to the running agent; it answers, then carries on. */
export const sayToAgent = (text: string) => call<void>("agent_say", { text });
export const stopAgent = () => call<void>("agent_stop");

/** Mirrors `edart_core::awake::AwakeMode`. */
export type AwakeMode = "off" | "system" | "systemDisplay" | "lidClosed";

/** Mirrors `awake::AwakeView` in the shell. */
export interface AwakeView {
  mode: AwakeMode;
  status: string;
  startAtLogin: boolean;
}

export const getAwake = () => call<AwakeView>("awake_get");
/** Switching to or from "lidClosed" asks for the Mac's password. */
export const setAwake = (mode: AwakeMode) =>
  call<AwakeView>("awake_set", { mode });
export const setStartAtLogin = (on: boolean) =>
  call<AwakeView>("awake_login", { on });
/** Forget the conversation. */
export const clearAgent = () => call<void>("agent_clear");
/**
 * Call `handler` whenever the agent's status changes. Returns a function
 * that stops listening. Does nothing outside the Tauri window.
 */
export async function onAgentChanged(handler: () => void): Promise<() => void> {
  if (!nativeAvailable()) return () => {};
  return listen("agent-changed", () => handler());
}

/** Mirrors `edart_core::ledger::Counters`. */
export interface TradingCounters {
  /** The local date, "2026-11-19". */
  day: string;
  trades: number;
  spentCents: number;
}

/** Mirrors `edart_core::guard::BuyInfo`. */
export interface BuyInfo {
  side: "up" | "down" | null;
  stakeCents: number;
  market: string;
}

/** Mirrors `edart_core::trading::PendingBuy`. */
export interface PendingBuy {
  /** "Up, $0.10, ZEC 15 min". */
  summary: string;
  buy: BuyInfo;
  secondsLeft: number;
}

/** Mirrors `edart_core::trading::TradingView`. */
export interface TradingView {
  enabled: boolean;
  stakeCents: number;
  maxTradesPerDay: number;
  maxLossCentsPerDay: number;
  confirmEachBuy: boolean;
  maxSteps: number;
  /** The one app the agent may use. */
  app: string;
  /** Buys are allowed only in this market; empty is any market. */
  market: string;
  /** The most that can be lost in a day under these rules. */
  worstCaseCents: number;
  /** "Kalshi only · $0.10 · 3/10 buys · $0.30/$1.00". */
  summary: string;
  playbook: string;
  playbookIsDefault: boolean;
  today: TradingCounters;
  tradesLeft: number;
  /** Why the ledger can't be read; nothing can be bought until it can. */
  ledgerError: string | null;
  /** A buy waiting for the user's yes or no. */
  pending: PendingBuy | null;
}

/**
 * Mirrors `edart_core::trading::TradingChange`. A field left out is left
 * alone. Out-of-range values are refused with a sentence.
 */
export interface TradingChange {
  enabled?: boolean;
  stakeCents?: number;
  maxTradesPerDay?: number;
  maxLossCentsPerDay?: number;
  confirmEachBuy?: boolean;
  maxSteps?: number;
  app?: string;
  market?: string;
  /** Empty goes back to the built-in playbook. */
  playbook?: string;
}

/** Mirrors `edart_core::ledger::LedgerEvent`. */
export interface LedgerEvent {
  /** Seconds since 1970. */
  time: number;
  day: string;
  kind: "buy" | "sell" | "blocked";
  side?: "up" | "down";
  stakeCents: number;
  market?: string;
  reason?: string;
}

export const getTrading = () => call<TradingView>("trading_get");
/** Change the trading rules. They hold from the next gesture on. */
export const setTrading = (change: TradingChange) =>
  call<TradingView>("trading_set", { change });
/** The newest lines of the trading ledger, newest first. */
export const tradingLedger = () => call<LedgerEvent[]>("trading_ledger");
/** Answer the buy that is waiting for approval. */
export const confirmTrade = (approve: boolean) =>
  call<void>("trading_confirm", { approve });
/**
 * Call `handler` whenever the trading rules, the ledger or a pending
 * confirmation change. Returns a function that stops listening.
 */
export async function onTradingChanged(
  handler: () => void,
): Promise<() => void> {
  if (!nativeAvailable()) return () => {};
  return listen("trading-changed", () => handler());
}

/** Which side of an up/down market. Mirrors `edart_core::ledger::Side`. */
export type Side = "up" | "down";

/** Mirrors `edart_core::apirun::TickState`: the market at the last step. */
export interface MarketState {
  coin: string | null;
  ticker: string | null;
  /** When the market closes, ISO 8601. */
  closeTime: string | null;
  secondsLeft: number | null;
  target: number | null;
  spot: number | null;
  /** Prices are cents. */
  upAsk: number | null;
  upBid: number | null;
  downAsk: number | null;
  downBid: number | null;
  /** The model's chance of Up, 0 to 1. */
  fairUp: number | null;
  /** Volatility as a fraction of the price per √minute. */
  sigmaPerMin: number | null;
  verdict: string | null;
  buyUpMax: number | null;
  buyDownMax: number | null;
  sellAt: number | null;
  position: {
    side: string;
    contracts: number;
    entryCents: number | null;
    /** What it cost, fees included (newer backends). */
    costCents?: number | null;
    /** What selling it now would bring. */
    worthCents?: number | null;
    /** What it pays if the market ends on its side. */
    ifWinCents?: number | null;
    coin?: string | null;
    ticker?: string | null;
  } | null;
  dustIgnored: boolean;
  balanceCents: number | null;
  day: { buys: number; spentCents: number } | null;
  /** Today from Kalshi's own records, fees included (newer backends). */
  today?: TodayFigures | null;
  /** The model's reasoning in plain sentences, newest first. */
  thinking?: string[];
  /** What is happening, in one sentence. */
  headline?: string | null;
  /** Every coin's market, for the watching screen. */
  coins?: CoinCard[];
}

/** Mirrors `edart_core::apirun::TodayTrade`: one closed trade, Kalshi's numbers. */
export interface TodayTrade {
  coin: string | null;
  ticker: string | null;
  side: string | null;
  contracts: number | null;
  boughtAtCents: number | null;
  soldAtCents: number | null;
  costCents: number | null;
  proceedsCents: number | null;
  feesCents: number | null;
  profitCents: number | null;
  /** ISO 8601. */
  openedAt: string | null;
  closedAt: string | null;
  how: string | null;
}

/** Mirrors `edart_core::apirun::Today`. */
export interface TodayFigures {
  profitCents: number | null;
  wins: number | null;
  losses: number | null;
  trades: TodayTrade[];
}

/** Mirrors `edart_core::apirun::CoinState`. */
export interface CoinCard {
  coin: string | null;
  ticker: string | null;
  spot: number | null;
  target: number | null;
  secondsLeft: number | null;
  upAsk: number | null;
  downAsk: number | null;
  fairUp: number | null;
  verdict: string | null;
  sentence: string | null;
  tag: "bargain" | "almost" | "fair" | string | null;
}

/** Mirrors `edart_core::apirun::SellResponse`. */
export interface SellAnswer {
  ok: boolean;
  text: string | null;
  placed: {
    orderId: string;
    filled: number;
    remaining: number;
    averagePrice: string | null;
  } | null;
  orderError: string | null;
  error: string | null;
}

/** One day of the trade history: Kalshi's numbers, fees included. */
export interface HistoryDay {
  /** "YYYY-MM-DD" in the asked time zone. */
  date: string;
  profitCents: number;
  feesCents: number;
  trades: number;
  wins: number;
  losses: number;
}

/** The backend's trade history (GET /api/kalshi/history). */
export interface HistoryAnswer {
  trades: TodayTrade[];
  days: HistoryDay[];
  totals: {
    profitCents: number;
    feesCents: number;
    trades: number;
    wins: number;
    losses: number;
  };
  balanceCents: number | null;
  /**
   * The trading rules now in force: `since` is when they took effect
   * (ISO 8601). Null or missing on older backends.
   */
  setup?: { since: string | null; name?: string | null } | null;
}

/** Closed trades over the last `days` days, by day in the time zone `tz`. */
export const loadHistory = (days: number, tz: string) =>
  call<HistoryAnswer>("api_history", { days, tz });

/** Sell the whole held position now, at today's best price. */
export const sellNow = (ticker: string | null) =>
  call<SellAnswer>("api_sell", { ticker });

/** Mirrors `edart_core::tradeview::EventKind`. */
export type TradeEventKind =
  | "signal"
  | "waiting"
  | "bought"
  | "sold"
  | "notFilled"
  | "skipped"
  | "failed";

/** Mirrors `edart_core::tradeview::EventView`: one line of the trade log. */
export interface TradeEvent {
  /** Goes up with every line; a line keeps its id when its word changes. */
  id: number;
  /** Seconds since 1970. */
  time: number;
  ticker: string;
  kind: TradeEventKind;
  /** The word for `kind`: "BOUGHT" and "SOLD" only for filled orders. */
  label: string;
  buy: boolean;
  side: Side;
  /** Filled contracts for bought and sold; otherwise the proposed count. */
  contracts: number;
  /** The average fill price for bought and sold; otherwise proposed. */
  priceCents: number;
  /** Contracts times price. */
  valueCents: number;
  /** Sold only, when the log has the buys. */
  entryCents?: number;
  /** Sold only: proceeds minus cost, before fees. */
  resultCents?: number;
  heldSecs?: number;
  note: string;
  /** The coin's price at the time. */
  spot?: number;
}

/** Mirrors `edart_core::tradeview::Point`. */
export interface TradePoint {
  t: number;
  spot: number | null;
  target: number | null;
  upAsk: number | null;
  downAsk: number | null;
  fairUp: number | null;
  secondsLeft: number | null;
}

/** Mirrors `edart_core::tradeview::CurrentSignal`. */
export interface CurrentSignal {
  kind: "idle" | "watching" | "buy" | "waitingOk" | "sell" | "holding";
  side: Side | null;
  contracts: number | null;
  priceCents: number | null;
  /** The model's reason, in its words. */
  note: string;
  /** When the slot last changed what it says, seconds since 1970. */
  since: number;
}

/** Mirrors `edart_core::tradeview::Summary`. */
export interface TradeSummary {
  /** Before fees; positions left to the close aren't in it. */
  realizedCents: number;
  closed: number;
  won: number;
  lost: number;
  /** Sells whose buy isn't in the log. */
  unknown: number;
  avgHoldSecs: number | null;
  bought: number;
}

/** Mirrors `edart_core::tradeview::Snapshot`. */
export interface TradeSnapshot {
  /** An API trading run is going. */
  running: boolean;
  /** Why the last step failed, until one works again. */
  problem: string | null;
  day: string;
  market: MarketState | null;
  /** The market the points belong to. */
  ticker: string | null;
  updated: number | null;
  /** Oldest first, the current market only. */
  points: TradePoint[];
  /**
   * The coin's price about once a second, oldest first, the current
   * market only: the trading steps' readings and the live feed's.
   */
  spots: { t: number; v: number }[];
  /** The newest price, wherever it came from. For showing only. */
  live: { t: number; v: number } | null;
  signal: CurrentSignal;
  /** Newest first. */
  log: TradeEvent[];
  /** Oldest first. */
  balances: { t: number; cents: number }[];
  summary: TradeSummary;
}

/**
 * Say that a screen is showing the live price, so the Mac keeps reading
 * it (about once a second) for a few more seconds. Call it every couple
 * of seconds while such a screen is open.
 */
export const wantPriceFeed = () => call<void>("price_feed_want");

/** What the trading screens (Live, Signals, Performance) draw. */
export const tradeView = () => call<TradeSnapshot>("trade_view");
/**
 * Call `handler` whenever the trade view changes (about once a second
 * during an API trading run). Returns a function that stops listening.
 */
export async function onTradeViewChanged(
  handler: () => void,
): Promise<() => void> {
  if (!nativeAvailable()) return () => {};
  return listen("trade-view-changed", () => handler());
}
