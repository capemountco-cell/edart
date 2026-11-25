/**
 * Words and numbers for the trading screens. Everything here only formats
 * what the Rust side recorded; no trading decision is made in the UI.
 */
import type { MarketState, Side, TradeEvent, TradeSnapshot } from "./native";

/** A minus sign that lines up with digits. */
const MINUS = "−";

/** 1542 → "$15.42". Fractions of a cent are rounded. */
export function dollars(cents: number): string {
  const rounded = Math.round(Math.abs(cents));
  const text = `$${Math.floor(rounded / 100)}.${String(rounded % 100).padStart(2, "0")}`;
  return cents < 0 && rounded > 0 ? `${MINUS}${text}` : text;
}

/** A result with its sign: 38 → "+$0.38", -21 → "−$0.21", 0 → "$0.00". */
export function signedDollars(cents: number): string {
  const rounded = Math.round(cents);
  if (rounded === 0) return "$0.00";
  return `${rounded > 0 ? "+" : MINUS}${dollars(Math.abs(rounded))}`;
}

/** Which way a result went, for its colour and arrow. */
export function resultTone(cents: number): "gain" | "loss" | "flat" {
  const rounded = Math.round(cents);
  return rounded > 0 ? "gain" : rounded < 0 ? "loss" : "flat";
}

/** 41 → "41¢", 40.5 → "40.5¢". */
export function cents(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}¢`;
}

/** 2.4 → "2.4", 3 → "3", 3.333 → "3.33". */
export function contracts(count: number): string {
  return String(Math.round(count * 100) / 100);
}

/** 731.184 → "$731.18". */
export function price(value: number): string {
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** 322 → "5:22", 9 → "0:09". Never negative. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * How long the market on screen has left at `now` (seconds since 1970):
 * counted from its closing time on this Mac's clock, so it goes down
 * every second whether or not a trading step has just answered.
 */
export function timeLeft(snapshot: TradeSnapshot, now: number): number | null {
  const { market, updated } = snapshot;
  if (!market) return null;
  const close = market.closeTime ? Date.parse(market.closeTime) / 1000 : NaN;
  if (Number.isFinite(close)) return Math.max(0, close - now);
  if (market.secondsLeft === null || updated === null)
    return market.secondsLeft;
  return Math.max(0, market.secondsLeft - (now - updated));
}

/** The newest price of the coin: the live feed's, else the last step's. */
export function livePrice(snapshot: TradeSnapshot): number | null {
  return snapshot.live?.v ?? snapshot.market?.spot ?? null;
}

/**
 * The model's reasons in plain words: its notes say "ask" and "bid" and
 * use ≤ and ≥, which the screens spell out.
 */
export function plain(note: string): string {
  return note
    .replace(/\bask\b/gi, "price")
    .replace(/\bbid\b/gi, "selling price")
    .replace(/\s*≤\s*/g, " is at or under ")
    .replace(/\s*≥\s*/g, " is at or above ")
    .replace(/\(fair /g, "(fair value ");
}

/** 160 → "2m 40s", 45 → "45s". */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return s < 60
    ? `${s}s`
    : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

/** Seconds since 1970 → "8:16:02 PM" (or "8:16 PM") in the Mac's time. */
export function timeOfDay(unix: number, seconds = true): string {
  return new Date(unix * 1000).toLocaleTimeString("en-US", {
    hour12: true,
    hour: "numeric",
    minute: "2-digit",
    second: seconds ? "2-digit" : undefined,
  });
}

export const sideWord = (side: Side) => (side === "up" ? "UP" : "DOWN");
export const sideArrow = (side: Side) => (side === "up" ? "▲" : "▼");

/** The side held in the market, if any. */
export function heldSide(market: MarketState | null): Side | null {
  const position = market?.position;
  if (!position || !(position.contracts > 0)) return null;
  return position.side === "up" || position.side === "down"
    ? position.side
    : null;
}

/** The lines of the log that belong to the market on screen. */
export function marketEvents(snapshot: TradeSnapshot): TradeEvent[] {
  return snapshot.ticker
    ? snapshot.log.filter((event) => event.ticker === snapshot.ticker)
    : [];
}

/**
 * The side the price chart follows: the one held, else the one the open
 * signal is about, else the one last traded in this market, else Up. It
 * changes only with a trade, never from step to step.
 */
export function focusSide(snapshot: TradeSnapshot): Side {
  return (
    heldSide(snapshot.market) ??
    snapshot.signal.side ??
    marketEvents(snapshot)[0]?.side ??
    "up"
  );
}

/** What one side of the market looks like right now. Prices are cents. */
export interface SideQuote {
  side: Side;
  ask: number | null;
  bid: number | null;
  /** The model's fair value for this side, in cents (= percent). */
  fair: number | null;
  /** The most the model pays for this side. */
  buyMax: number | null;
}

export function quote(market: MarketState | null, side: Side): SideQuote {
  const up = side === "up";
  const fairUp = market?.fairUp ?? null;
  return {
    side,
    ask: (up ? market?.upAsk : market?.downAsk) ?? null,
    bid: (up ? market?.upBid : market?.downBid) ?? null,
    fair: fairUp === null ? null : (up ? fairUp : 1 - fairUp) * 100,
    buyMax: (up ? market?.buyUpMax : market?.buyDownMax) ?? null,
  };
}

/** The 15 minutes of a market, in seconds since 1970. */
const MARKET_SECS = 15 * 60;

/**
 * The time axis for the market on screen: its whole 15 minutes, so the
 * charts never rescale sideways as points arrive.
 */
export function marketWindow(snapshot: TradeSnapshot): [number, number] {
  const { market, points, updated } = snapshot;
  const parsed = market?.closeTime ? Date.parse(market.closeTime) / 1000 : NaN;
  const last = points[points.length - 1];
  const close = Number.isFinite(parsed)
    ? parsed
    : last && last.secondsLeft !== null
      ? last.t + last.secondsLeft
      : (points[0]?.t ?? updated ?? 0) + MARKET_SECS;
  const open = close - MARKET_SECS;
  // A market watched from before it opened still shows its first points.
  return [Math.min(open, points[0]?.t ?? open), close];
}

/** The next "nice" number at or above `value`: 1, 2 or 5 times a power of ten. */
export function niceCeil(value: number): number {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const lead = value / power;
  return (lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 5 ? 5 : 10) * power;
}

/**
 * The price axis: centred on the target, wide enough for everything seen,
 * and widened only in steps so the line doesn't breathe with every tick.
 */
export function spotDomain(
  values: number[],
  target: number | null,
): [number, number] {
  const seen = values.filter(Number.isFinite);
  if (seen.length === 0 && target === null) return [0, 1];
  const centre = target ?? (Math.min(...seen) + Math.max(...seen)) / 2;
  const reach = Math.max(0, ...seen.map((v) => Math.abs(v - centre)));
  // At least 0.05% of the price either side, so a flat market isn't noise.
  const half = niceCeil(Math.max(reach * 1.25, Math.abs(centre) * 0.0005));
  return [centre - half, centre + half];
}

/** One closed trade, for the Performance table. */
export interface ClosedTrade {
  id: number;
  time: number;
  side: Side;
  contracts: number;
  boughtCents: number | null;
  soldCents: number;
  why: string;
  resultCents: number | null;
  heldSecs: number | null;
}

/** The day's sells, newest first: each closes (part of) a trade. */
export function closedTrades(log: TradeEvent[]): ClosedTrade[] {
  return log
    .filter((event) => event.kind === "sold")
    .map((event) => ({
      id: event.id,
      time: event.time,
      side: event.side,
      contracts: event.contracts,
      boughtCents: event.entryCents ?? null,
      soldCents: event.priceCents,
      why: event.note,
      resultCents: event.resultCents ?? null,
      heldSecs: event.heldSecs ?? null,
    }));
}

/** The first line of a log row: what happened, in the right tense. */
export function eventTitle(event: TradeEvent): {
  label: string;
  side: Side;
  rest: string;
} {
  const amount = `${contracts(event.contracts)} at ${cents(event.priceCents)}`;
  return {
    label: event.label,
    side: event.side,
    // A fill says what it cost or brought in; anything else says it is
    // only what was asked for.
    rest:
      event.kind === "bought"
        ? `${amount} · cost ${dollars(event.valueCents)}`
        : event.kind === "sold"
          ? `${amount} · got ${dollars(event.valueCents)}`
          : `${event.buy ? "buy" : "sell"} of ${amount}`,
  };
}
