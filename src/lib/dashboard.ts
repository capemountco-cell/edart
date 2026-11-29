import type { TodayTrade } from "./native";

/**
 * The dashboard's numbers: trades counted by the bot's confidence tier,
 * today and in buckets over a range. Everything here is plain arithmetic
 * on the backend's closed trades, so it runs in tests.
 */

/**
 * The bot's three confidence tiers, its late add-on test trades, and
 * trades the backend didn't mark.
 */
export type Tier = "high" | "medium" | "low" | "addon" | "none";

/** Every tier, in the order counts are kept. */
export const ALL_TIERS: Tier[] = ["high", "medium", "low", "addon", "none"];

export const TIERS: { key: Tier; name: string; short: string }[] = [
  { key: "high", name: "High confidence", short: "High" },
  { key: "medium", name: "Medium confidence", short: "Medium" },
  { key: "low", name: "Low confidence", short: "Low" },
];

/** The add-on test: bought with under 5 minutes left, held to the close. */
export const ADDON = { key: "addon" as const, name: "Add-on", short: "Add-on" };

export const UNMARKED = { key: "none" as const, name: "Not marked", short: "Not marked" };

/** A trade as the dashboard reads it: the backend may add `tier`. */
export type TieredTrade = TodayTrade & { tier?: string | number | null };

/** The tier the backend gave a trade, in any of the words it might use. */
export function tierOf(trade: TieredTrade): Tier {
  const raw = trade.tier;
  if (raw === null || raw === undefined) return "none";
  const word = String(raw).trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (["high", "strong", "1", "tier1", "a", "top"].includes(word)) return "high";
  if (["medium", "mid", "med", "2", "tier2", "b", "middle"].includes(word))
    return "medium";
  if (["low", "weak", "3", "tier3", "c", "bottom"].includes(word)) return "low";
  if (["addon", "add"].includes(word)) return "addon";
  return "none";
}

const isoSecs = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
};

/** When the bot made the trade: when it bought, else when it ended. */
export const tradeTime = (t: TodayTrade): number | null =>
  isoSecs(t.openedAt) ?? isoSecs(t.closedAt);

export type Counts = Record<Tier, number>;
export const zero = (): Counts => ({ high: 0, medium: 0, low: 0, addon: 0, none: 0 });
export const countTotal = (c: Counts) => c.high + c.medium + c.low + c.addon + c.none;

/** One tier's figures over some trades. */
export interface TierFigures {
  count: number;
  wins: number;
  /** After fees, as Kalshi reports it. */
  profitCents: number;
}

export type TierTable = Record<Tier, TierFigures>;

/** Count, wins and profit per tier. */
export function tierTable(trades: TieredTrade[]): TierTable {
  const out = {} as TierTable;
  for (const k of ALL_TIERS)
    out[k] = { count: 0, wins: 0, profitCents: 0 };
  for (const t of trades) {
    const row = out[tierOf(t)];
    row.count += 1;
    const p = t.profitCents ?? 0;
    if (p > 0) row.wins += 1;
    row.profitCents += p;
  }
  return out;
}

/** Local midnight of the day holding `unix`. */
export function midnight(unix: number): number {
  const d = new Date(unix * 1000);
  d.setHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

/** `unix`'s local midnight moved by `days` calendar days. */
function addDays(unix: number, days: number): number {
  const d = new Date(midnight(unix) * 1000);
  d.setDate(d.getDate() + days);
  return Math.floor(d.getTime() / 1000);
}

/** Trades made since local midnight. */
export function todaysTrades<T extends TodayTrade>(trades: T[], now: number): T[] {
  const start = midnight(now);
  return trades.filter((t) => {
    const at = tradeTime(t);
    return at !== null && at >= start && at <= now + 60;
  });
}

export type RangeKey = "hour" | "day" | "week" | "month";

export interface BucketSize {
  key: string;
  label: string;
  /** Fixed length in seconds; calendar days when `days` is set. */
  secs?: number;
  days?: number;
}

export interface RangeSpec {
  key: RangeKey;
  label: string;
  caption: string;
  /** How many days of history to ask the backend for. */
  fetchDays: number;
  sizes: BucketSize[];
}

export const RANGES: RangeSpec[] = [
  {
    key: "hour",
    label: "Hour",
    caption: "Last 60 minutes",
    fetchDays: 2,
    sizes: [
      { key: "1m", label: "Each minute", secs: 60 },
      { key: "5m", label: "Every 5 min", secs: 300 },
    ],
  },
  {
    key: "day",
    label: "Day",
    caption: "Today",
    fetchDays: 2,
    sizes: [
      { key: "15m", label: "Every 15 min", secs: 900 },
      { key: "1h", label: "Each hour", secs: 3600 },
    ],
  },
  {
    key: "week",
    label: "Week",
    caption: "Last 7 days",
    fetchDays: 8,
    sizes: [
      { key: "1d", label: "Each day", days: 1 },
      { key: "6h", label: "Every 6 hours", secs: 21600 },
    ],
  },
  {
    key: "month",
    label: "Month",
    caption: "Last 30 days",
    fetchDays: 31,
    sizes: [
      { key: "1d", label: "Each day", days: 1 },
      { key: "1w", label: "Each week", days: 7 },
    ],
  },
];

export interface Bucket {
  start: number;
  end: number;
  counts: Counts;
  /** Shown under the bar; empty for most bars so labels don't crowd. */
  label: string;
  /** Spoken and shown on hover: "14:15–14:30 · 3 trades (1 high…)". */
  tip: string;
  /** Not reached yet. */
  future: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** "1:14 PM": 12-hour time, the way the user reads it. */
export const clock = (unix: number) => {
  const d = new Date(unix * 1000);
  const h = d.getHours();
  return `${h % 12 || 12}:${pad(d.getMinutes())} ${h < 12 ? "AM" : "PM"}`;
};
/** Under a bar: "2 PM" on the hour, else "1:14 PM". */
const shortClock = (unix: number) => {
  const d = new Date(unix * 1000);
  const h = d.getHours();
  return d.getMinutes() === 0 ? `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}` : clock(unix);
};
const dayWord = (unix: number) =>
  new Date(unix * 1000).toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
  });
const monthDay = (unix: number) =>
  new Date(unix * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

/** Where the range starts and ends. */
function rangeSpan(range: RangeKey, size: BucketSize, now: number) {
  switch (range) {
    case "hour": {
      const step = size.secs ?? 60;
      const end = Math.floor(now / step) * step + step;
      return { start: end - 3600, end };
    }
    case "day":
      return { start: midnight(now), end: addDays(now, 1) };
    case "week":
      return { start: addDays(now, -6), end: addDays(now, 1) };
    case "month":
      return { start: addDays(now, -29), end: addDays(now, 1) };
  }
}

/** The bucket edges from `start` to `end`. */
function edges(start: number, end: number, size: BucketSize): number[] {
  const out = [start];
  let at = start;
  while (at < end) {
    if (size.days) {
      const d = new Date(at * 1000);
      d.setDate(d.getDate() + size.days);
      at = Math.min(end, Math.floor(d.getTime() / 1000));
    } else {
      at = Math.min(end, at + (size.secs ?? 3600));
    }
    out.push(at);
  }
  return out;
}

/** Every how many bars a label goes, so about six show. */
function labelEvery(n: number) {
  if (n <= 8) return 1;
  return Math.ceil(n / 6);
}

function bucketName(range: RangeKey, size: BucketSize, start: number, end: number) {
  if (size.days === 1) return dayWord(start);
  if (size.days) return `${monthDay(start)}–${monthDay(end - 1)}`;
  const span = `${clock(start)}–${clock(end)}`;
  return range === "week" ? `${dayWord(start)} ${span}` : span;
}

function bucketLabel(range: RangeKey, size: BucketSize, start: number) {
  if (size.days === 1) return range === "month" ? monthDay(start) : dayWord(start);
  if (size.days) return monthDay(start);
  if (range === "week") return new Date(start * 1000).getHours() === 0 ? dayWord(start) : "";
  return shortClock(start);
}

/** Trades counted by tier in each bucket of the range. */
export function buckets(
  trades: TieredTrade[],
  range: RangeKey,
  sizeKey: string,
  now: number,
): Bucket[] {
  const spec = RANGES.find((r) => r.key === range) ?? (RANGES[1] as RangeSpec);
  const size = spec.sizes.find((s) => s.key === sizeKey) ?? (spec.sizes[0] as BucketSize);
  const { start, end } = rangeSpan(range, size, now);
  const cuts = edges(start, end, size);
  const every = labelEvery(cuts.length - 1);
  const out: Bucket[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i] as number;
    const b = cuts[i + 1] as number;
    const keep = range === "week" && !size.days ? i % 4 === 0 : i % every === 0;
    out.push({
      start: a,
      end: b,
      counts: zero(),
      label: keep ? bucketLabel(range, size, a) : "",
      tip: "",
      future: a > now,
    });
  }
  for (const t of trades) {
    const at = tradeTime(t);
    if (at === null || at < start || at >= end) continue;
    const bucket = out.find((x) => at >= x.start && at < x.end);
    if (bucket) bucket.counts[tierOf(t)] += 1;
  }
  for (const x of out) {
    const name = bucketName(range, size, x.start, x.end);
    const n = countTotal(x.counts);
    x.tip = x.future
      ? `${name} · still to come`
      : `${name} · ${n} ${n === 1 ? "trade" : "trades"}` +
        (n ? ` (${tierWords(x.counts)})` : "");
  }
  return out;
}

/** "2 high, 1 medium, 1 low" (and add-ons or unmarked ones when there are any). */
export function tierWords(c: Counts): string {
  const parts = [`${c.high} high`, `${c.medium} medium`, `${c.low} low`];
  if (c.addon) parts.push(`${c.addon} add-on`);
  if (c.none) parts.push(`${c.none} not marked`);
  return parts.join(", ");
}

/** The chart's top value and its gridlines: round numbers, at most 4 steps. */
export function scale(max: number): { top: number; ticks: number[] } {
  const want = Math.max(max, 3);
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  const step = steps.find((s) => want / s <= 4) ?? Math.ceil(want / 4);
  const top = step * Math.ceil(want / step);
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return { top, ticks };
}

/** "73%", or "—" with nothing to divide. */
export const percent = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";
