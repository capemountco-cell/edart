/**
 * What the Now and Today screens say, in plain words. Each screen opens
 * with one sentence, then the money in three numbers, then a picture.
 *
 * Newer backends send most of this ready-made (`headline`, `thinking`,
 * `coins`, `today`, and the position's money in Kalshi's own numbers);
 * everything here falls back to working it out from the market and the
 * app's own trade log when they don't.
 */
import type {
  CoinCard,
  HistoryDay,
  MarketState,
  Side,
  TradeEvent,
  TradeSnapshot,
  TodayTrade,
} from "./native";
import { closedTrades, dollars, heldSide, livePrice, timeOfDay } from "./trade";

const COIN_NAMES: Record<string, string> = {
  ZEC: "ZEC",
  BTC: "Bitcoin",
  ETH: "Ethereum",
  SOL: "Solana",
  XRP: "XRP",
  DOGE: "Dogecoin",
};

/** "DOGE" → "Dogecoin". */
export function coinName(code: string | null | undefined): string {
  if (!code) return "the coin";
  return COIN_NAMES[code.toUpperCase()] ?? code;
}

/** 29.5 → "29.5¢", 40 → "40¢". */
export function shareCents(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}¢`;
}

/** +$2.05 / −$1.87 / $0.00. */
export function signed(cents: number): string {
  if (Math.abs(cents) < 0.5) return "$0.00";
  return `${cents > 0 ? "+" : "−"}${dollars(Math.abs(cents))}`;
}

/** The money in the position held now. */
export interface PositionMoney {
  coin: string;
  side: Side;
  contracts: number;
  /** Per share, in cents. */
  paidEach: number | null;
  worthEach: number | null;
  paidCents: number;
  worthCents: number | null;
  diffCents: number | null;
  /** Difference as a share of what was paid, 0.45 = 45%. */
  diffShare: number | null;
  /** What it pays if the market ends on its side. */
  ifWinCents: number;
}

export function positionMoney(
  market: MarketState | null,
): PositionMoney | null {
  const side = heldSide(market);
  if (!market || !side || !market.position) return null;
  const p = market.position;
  const bid = side === "up" ? market.upBid : market.downBid;
  const paidCents =
    p.costCents ?? (p.entryCents !== null ? p.contracts * p.entryCents : 0);
  const worthCents = p.worthCents ?? (bid !== null ? p.contracts * bid : null);
  const diffCents = worthCents !== null ? worthCents - paidCents : null;
  return {
    coin: coinName(p.coin ?? market.coin),
    side,
    contracts: p.contracts,
    paidEach: p.entryCents ?? null,
    worthEach: bid,
    paidCents,
    worthCents,
    diffCents,
    diffShare:
      diffCents !== null && paidCents > 0 ? diffCents / paidCents : null,
    ifWinCents: p.ifWinCents ?? p.contracts * 100,
  };
}

/** Which side the coin's price is on right now: "up", "down" or exactly at it. */
export function winningSide(
  price: number | null,
  target: number | null,
): Side | "even" | null {
  if (price === null || target === null) return null;
  if (Math.abs(price - target) < Math.abs(target) * 1e-7) return "even";
  return price > target ? "up" : "down";
}

/** Is the held side winning right now? */
export function holdingWins(snapshot: TradeSnapshot): boolean | null {
  const side = heldSide(snapshot.market);
  const now = winningSide(livePrice(snapshot), snapshot.market?.target ?? null);
  if (!side || now === null || now === "even") return null;
  return side === now;
}

/** The sentence at the top of the Now screen. */
export function headline(snapshot: TradeSnapshot | null): string {
  if (!snapshot) return "Monemetrics is starting up.";
  const market = snapshot.market;
  if (market?.headline) return market.headline;
  const money = positionMoney(market);
  if (money) {
    const bet = `Monemetrics bet ${money.coin} goes ${money.side === "up" ? "UP" : "DOWN"}.`;
    if (money.diffCents === null) return bet;
    if (Math.abs(money.diffCents) < 0.5)
      return `${bet} If it sold now, you'd break even.`;
    return `${bet} If it sold now, you'd ${money.diffCents > 0 ? "make" : "lose"} ${dollars(Math.abs(money.diffCents))}.`;
  }
  if (!snapshot.running)
    return "Monemetrics is paused. Your money is safe in cash.";
  return "Your money is safe in cash. Monemetrics is waiting for a bargain.";
}

/** The plain line under the headline. */
export function subline(snapshot: TradeSnapshot | null): string {
  if (!snapshot) return "";
  const market = snapshot.market;
  const money = positionMoney(market);
  if (money && market) {
    const wins = holdingWins(snapshot);
    const where =
      wins === null
        ? `${money.coin} is right at its finish line.`
        : wins
          ? `${money.coin} is on the side of its finish line where this bet wins.`
          : `${money.coin} is on the side of its finish line where this bet loses, for now.`;
    const sell =
      market.sellAt !== null
        ? ` Monemetrics will sell when a share reaches what it's worth, about ${shareCents(market.sellAt)}, or in the last minute no matter what.`
        : " Monemetrics will sell when the price catches up with what the bet is worth, or in the last minute.";
    return where + sell;
  }
  if (!snapshot.running) {
    return "Nothing is bought or sold while it's paused. Press Start to let it trade on its own again.";
  }
  return "It checks six coins every few seconds and only buys when a bet costs well below what it's worth, after fees. Right now every bet is priced about right.";
}

/** One line of "What Monemetrics is thinking". */
export interface ThoughtLine {
  key: string;
  time: string | null;
  text: string;
}

const PLAIN_WORDS: [RegExp, string][] = [
  [/\bask\b/gi, "price"],
  [/\bbid\b/gi, "selling price"],
  [/\s*≤\s*/g, " is at or under "],
  [/\s*≥\s*/g, " is at or above "],
  [/\(fair /g, "(worth "],
];

function plainNote(note: string): string {
  return PLAIN_WORDS.reduce(
    (text, [find, put]) => text.replace(find, put),
    note,
  );
}

function eventThought(event: TradeEvent): string | null {
  const side = event.side === "up" ? "UP" : "DOWN";
  switch (event.kind) {
    case "bought":
      return `Bought ${side} for ${dollars(event.valueCents)}, ${shareCents(event.priceCents)} a share.`;
    case "sold": {
      const result =
        event.resultCents !== undefined
          ? ` That's ${signed(event.resultCents)}.`
          : "";
      return `Sold ${side} for ${dollars(event.valueCents)}, ${shareCents(event.priceCents)} a share.${result}`;
    }
    case "notFilled":
      return `Tried to trade ${side}, but nothing was on offer at that price.`;
    case "failed":
      return `An order didn't go through: ${event.note}`;
    default:
      return event.note ? plainNote(event.note) : null;
  }
}

/** Newest first: the backend's sentences, else the log's trades. */
export function thoughts(
  snapshot: TradeSnapshot | null,
  limit = 5,
): ThoughtLine[] {
  if (!snapshot) return [];
  const said = snapshot.market?.thinking;
  if (said && said.length > 0) {
    return said
      .slice(0, limit)
      .map((text, i) => ({ key: `t${i}`, time: null, text }));
  }
  const fromLog = snapshot.log
    .filter(
      (e) =>
        e.ticker === snapshot.ticker ||
        e.kind === "bought" ||
        e.kind === "sold",
    )
    .slice(0, limit)
    .flatMap((e) => {
      const text = eventThought(e);
      return text
        ? [{ key: `e${e.id}`, time: timeOfDay(e.time, false), text }]
        : [];
    });
  if (fromLog.length > 0) return fromLog;
  const verdict = snapshot.market?.verdict;
  return verdict ? [{ key: "v", time: null, text: plainNote(verdict) }] : [];
}

/** One finished trade, ready to read. */
export interface PlainTrade {
  key: string;
  /** "2:24 PM". */
  time: string;
  /** Seconds since 1970, when it closed (for the balance chart). */
  closedAt: number | null;
  sentence: string;
  profitCents: number | null;
}

export interface TodaySummary {
  /** Kalshi's own records (fees included) rather than the app's log. */
  fromKalshi: boolean;
  profitCents: number | null;
  wins: number;
  losses: number;
  trades: PlainTrade[];
  /** Typical buy-to-sell time, seconds. */
  typicalHoldSecs: number | null;
}

const isoSecs = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t / 1000 : null;
};

function heldText(secs: number): string {
  if (secs < 60) return `${Math.round(secs)} seconds later`;
  const minutes = Math.round(secs / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"} later`;
}

/**
 * One of Kalshi's closed trades as a sentence: "Bet Dogecoin goes DOWN for
 * $3.98 at 29.5¢ a share. Sold at 48¢ for $6.48, 53 seconds later." A trade
 * held to the end says how the market ended instead of a sale.
 */
export function kalshiTradeLine(t: TodayTrade, i: number): PlainTrade {
  const opened = isoSecs(t.openedAt);
  const closed = isoSecs(t.closedAt);
  const side = t.side === "up" ? "UP" : "DOWN";
  const cost =
    t.costCents ??
    (t.contracts && t.boughtAtCents ? t.contracts * t.boughtAtCents : null);
  const bought =
    `Bet ${coinName(t.coin)} goes ${side}` +
    (cost !== null ? ` for ${dollars(cost)}` : "") +
    (t.boughtAtCents !== null
      ? ` at ${shareCents(t.boughtAtCents)} a share`
      : "") +
    ".";
  const later =
    opened !== null && closed !== null ? `, ${heldText(closed - opened)}` : "";
  const settled = (t.how ?? "").startsWith("settled");
  const ended = settled
    ? t.how === "settled-won" ||
      (t.how === "settled" && (t.profitCents ?? 0) >= 0)
      ? ` Held to the end and won${t.proceedsCents !== null ? ` ${dollars(t.proceedsCents)}` : ""}.`
      : " Held to the end; the market finished on the other side."
    : t.soldAtCents !== null
      ? ` Sold at ${shareCents(t.soldAtCents)}${t.proceedsCents !== null ? ` for ${dollars(t.proceedsCents)}` : ""}${later}.`
      : "";
  return {
    key: `k${i}-${t.ticker ?? ""}-${t.closedAt ?? ""}`,
    time:
      closed !== null
        ? timeOfDay(closed, false)
        : opened !== null
          ? timeOfDay(opened, false)
          : "",
    closedAt: closed,
    sentence: bought + ended,
    profitCents: t.profitCents,
  };
}

/** Today's trades and profit: Kalshi's figures when the backend sends them. */
export function todaySummary(snapshot: TradeSnapshot | null): TodaySummary {
  const today = snapshot?.market?.today;
  if (today && today.profitCents !== null) {
    const holds: number[] = [];
    for (const t of today.trades) {
      const opened = isoSecs(t.openedAt);
      const closed = isoSecs(t.closedAt);
      if (opened !== null && closed !== null) holds.push(closed - opened);
    }
    const trades = today.trades.map(kalshiTradeLine);
    holds.sort((a, b) => a - b);
    return {
      fromKalshi: true,
      profitCents: today.profitCents,
      wins: today.wins ?? trades.filter((t) => (t.profitCents ?? 0) > 0).length,
      losses:
        today.losses ?? trades.filter((t) => (t.profitCents ?? 0) < 0).length,
      trades,
      typicalHoldSecs: holds.length
        ? holds[Math.floor(holds.length / 2)]!
        : null,
    };
  }
  const closed = snapshot ? closedTrades(snapshot.log) : [];
  const coin = coinName(snapshot?.market?.coin);
  const trades = closed.map((t) => {
    const side = t.side === "up" ? "UP" : "DOWN";
    const bought =
      t.boughtCents !== null
        ? `Bet ${coin} goes ${side} at ${shareCents(t.boughtCents)} a share.`
        : `Sold ${side}.`;
    const sold = ` Sold ${t.contracts.toFixed(2).replace(/\.?0+$/, "")} shares at ${shareCents(t.soldCents)}${t.heldSecs !== null ? `, ${heldText(t.heldSecs)}` : ""}.`;
    return {
      key: `l${t.id}`,
      time: timeOfDay(t.time, false),
      closedAt: t.time,
      sentence: bought + sold,
      profitCents: t.resultCents,
    };
  });
  const known = trades.filter((t) => t.profitCents !== null);
  const holds = closed
    .flatMap((t) => (t.heldSecs !== null ? [t.heldSecs] : []))
    .sort((a, b) => a - b);
  return {
    fromKalshi: false,
    profitCents: known.length
      ? known.reduce((s, t) => s + (t.profitCents ?? 0), 0)
      : null,
    wins: known.filter((t) => (t.profitCents ?? 0) > 0).length,
    losses: known.filter((t) => (t.profitCents ?? 0) < 0).length,
    trades,
    typicalHoldSecs: holds.length ? holds[Math.floor(holds.length / 2)]! : null,
  };
}

/** "4 min", "53 s". */
export function shortHold(secs: number | null): string {
  if (secs === null) return "—";
  return secs < 60 ? `${Math.round(secs)} s` : `${Math.round(secs / 60)} min`;
}

/** The Today screen's sentence. */
export function todaySentence(summary: TodaySummary): string {
  const n = summary.wins + summary.losses;
  if (summary.profitCents === null || n === 0)
    return "No trades have finished yet today.";
  const verb = summary.profitCents >= 0 ? "made" : "lost";
  const fees = summary.fromKalshi ? ", after fees" : ", before fees";
  const record = `It won ${summary.wins} trade${summary.wins === 1 ? "" : "s"} and lost ${summary.losses}.`;
  return `Monemetrics ${verb} ${dollars(Math.abs(summary.profitCents))} today${fees}. ${record}`;
}

/** One coin card on the watching screen. */
export interface PlainCoin {
  key: string;
  name: string;
  sentence: string;
  tag: "bargain" | "almost" | "fair";
  tagText: string;
  /** Recent prices for the sparkline, oldest first, and the finish line. */
  spark: number[];
  target: number | null;
}

const TAG_TEXT = {
  bargain: "A bargain",
  almost: "Almost a bargain",
  fair: "Priced about right",
} as const;

function coinSentence(c: CoinCard): string {
  const name = coinName(c.coin);
  const side = winningSide(c.spot, c.target);
  if (side === null) return `${name}: no price yet.`;
  if (side === "even")
    return `${name} is right on its finish line: a coin toss.`;
  return `${name} is ${side === "up" ? "above" : "below"} its finish line, so ${side === "up" ? "UP" : "DOWN"} is winning.`;
}

/** The six coins, from the backend; else just the market on screen. */
export function coinCards(snapshot: TradeSnapshot | null): PlainCoin[] {
  if (!snapshot) return [];
  const sent = snapshot.market?.coins ?? [];
  const spotsFor = (coin: string | null) =>
    coin && coin === snapshot.market?.coin
      ? snapshot.spots.map((s) => s.v)
      : [];
  const cards: CoinCard[] =
    sent.length > 0
      ? sent
      : snapshot.market
        ? [
            {
              coin: snapshot.market.coin,
              ticker: snapshot.market.ticker,
              spot: livePrice(snapshot),
              target: snapshot.market.target,
              secondsLeft: snapshot.market.secondsLeft,
              upAsk: snapshot.market.upAsk,
              downAsk: snapshot.market.downAsk,
              fairUp: snapshot.market.fairUp,
              verdict: snapshot.market.verdict,
              sentence: null,
              tag: null,
            },
          ]
        : [];
  return cards.map((c, i) => {
    const tag = c.tag === "bargain" || c.tag === "almost" ? c.tag : "fair";
    return {
      key: c.ticker ?? `${c.coin ?? "coin"}${i}`,
      name: coinName(c.coin),
      sentence: c.sentence ?? coinSentence(c),
      tag,
      tagText: TAG_TEXT[tag],
      spark: spotsFor(c.coin),
      target: c.target,
    };
  });
}

/** "Market ends at 2:45 PM · 6:12 left". */
export function endsLine(
  closeTime: string | null | undefined,
  left: number | null,
): string {
  const close = isoSecs(closeTime ?? null);
  const at =
    close !== null ? `ends at ${timeOfDay(close, false)}` : "15-minute market";
  return left !== null ? `${at} · ${minutesLeft(left)} left` : at;
}

/** 372 → "6:12". */
export function minutesLeft(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The tag above the headline says where your money stands (worth now
 * against what was paid), not which side of the finish line the coin is
 * on: a bet can be on the winning side and still be worth less than it
 * cost. Without the money numbers, it falls back to the finish line.
 */
export function moneyBadge(
  diffCents: number | null,
  wins: boolean | null,
): string {
  if (diffCents !== null && Number.isFinite(diffCents)) {
    if (Math.abs(diffCents) < 0.5) return "Even right now";
    return diffCents > 0
      ? `You're up ${dollars(diffCents)} right now`
      : `You're down ${dollars(-diffCents)} right now`;
  }
  if (wins === null) return "Right at the line";
  return wins ? "On the winning side" : "On the losing side";
}

export function moneyTone(
  diffCents: number | null,
  wins: boolean | null,
): "win" | "lose" | "calm" {
  if (diffCents !== null && Number.isFinite(diffCents)) {
    if (Math.abs(diffCents) < 0.5) return "calm";
    return diffCents > 0 ? "win" : "lose";
  }
  return wins === null ? "calm" : wins ? "win" : "lose";
}

/** The history's time ranges, as the picker offers them. */
export const HISTORY_RANGES = [
  // Days is how far back to ask first; older setups ask again for more.
  { key: "setup", label: "This setup", days: 31 },
  { key: "yesterday", label: "Yesterday", days: 2 },
  { key: "week", label: "7 days", days: 7 },
  { key: "month", label: "30 days", days: 30 },
  { key: "all", label: "All", days: 365 },
] as const;
export type HistoryRangeKey = (typeof HISTORY_RANGES)[number]["key"];

/** "YYYY-MM-DD" of a moment in the Mac's own time zone. */
export function localDate(unix: number): string {
  const d = new Date(unix * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** "Wednesday, Nov 25" (or "Today" / "Yesterday") for a "YYYY-MM-DD". */
export function dayLabel(date: string, nowUnix: number): string {
  if (date === localDate(nowUnix)) return "Today";
  if (date === localDate(nowUnix - 86_400)) return "Yesterday";
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return date;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

/** The history's sentence: "Over the last 7 days Monemetrics lost $4.25 after fees: 7 wins, 12 losses." */
export function historySentence(
  rangeLabel: string,
  totals: { profitCents: number; wins: number; losses: number; trades: number },
): string {
  if (totals.trades === 0) return `No trades finished ${rangeLabel}.`;
  const verb = totals.profitCents >= 0 ? "made" : "lost";
  const wins = `${totals.wins} win${totals.wins === 1 ? "" : "s"}`;
  const losses = `${totals.losses} loss${totals.losses === 1 ? "" : "es"}`;
  const comma = rangeLabel.startsWith("since") ? "," : "";
  return `${rangeLabel.charAt(0).toUpperCase()}${rangeLabel.slice(1)}${comma} Monemetrics ${verb} ${dollars(Math.abs(totals.profitCents))} after fees: ${wins}, ${losses}.`;
}

/**
 * When the current setup (the trading rules now in force) began, from the
 * backend's `setup.since`; local midnight today when it doesn't say.
 */
export function setupSince(
  setup: { since?: string | null } | null | undefined,
  nowUnix: number,
): number {
  const sent = isoSecs(setup?.since ?? null);
  if (sent !== null && sent <= nowUnix) return sent;
  const d = new Date(nowUnix * 1000);
  d.setHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

/** "today at 4:27 AM", "yesterday at 9:05 PM" or "Nov 24 at 6:00 AM". */
export function sinceWords(unix: number, now: number): string {
  const time = new Date(unix * 1000).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  const date = localDate(unix);
  const day =
    date === localDate(now)
      ? "today"
      : date === localDate(now - 86_400)
        ? "yesterday"
        : new Date(unix * 1000).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          });
  return `${day} at ${time}`;
}

/** Days of history worked out from trades alone (for a range that starts mid-day). */
export function daysFromTrades(trades: TodayTrade[]): HistoryDay[] {
  const byDate = new Map<string, HistoryDay>();
  for (const t of trades) {
    const closed = isoSecs(t.closedAt);
    if (closed === null) continue;
    const date = localDate(closed);
    const day = byDate.get(date) ?? {
      date,
      profitCents: 0,
      feesCents: 0,
      trades: 0,
      wins: 0,
      losses: 0,
    };
    const p = t.profitCents ?? 0;
    day.profitCents += p;
    day.feesCents += t.feesCents ?? 0;
    day.trades += 1;
    if (p > 0) day.wins += 1;
    else if (p < 0) day.losses += 1;
    byDate.set(date, day);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** "3am–9am" in the Mac's own time zone for the morning no-buy rule (6am–12pm Eastern). */
export function morningPauseLocal(nowUnix: number): string {
  const hourIn = (tz: string) =>
    Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hour: "numeric",
        hourCycle: "h23",
      }).format(new Date(nowUnix * 1000)),
    ) % 24;
  const local = new Date(nowUnix * 1000).getHours();
  const offset = (local - hourIn("America/New_York") + 24) % 24;
  const fmt = (h: number) => {
    const hh = (h + 24) % 24;
    return `${hh % 12 === 0 ? 12 : hh % 12}${hh < 12 ? "am" : "pm"}`;
  };
  const zone =
    new Intl.DateTimeFormat("en-US", { timeZoneName: "short" })
      .formatToParts(new Date(nowUnix * 1000))
      .find((p) => p.type === "timeZoneName")?.value ?? "";
  return `${fmt(6 + offset)}–${fmt(12 + offset)}${zone ? ` ${zone}` : ""}`;
}
