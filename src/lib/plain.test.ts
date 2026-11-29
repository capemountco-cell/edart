import { describe, expect, it } from "vitest";

import { DEMO_TODAY } from "./demo";
import type { MarketState, TradeSnapshot } from "./native";
import {
  coinCards,
  coinName,
  headline,
  minutesLeft,
  positionMoney,
  shareCents,
  signed,
  thoughts,
  todaySentence,
  todaySummary,
  winningSide,
} from "./plain";

const market = (over: Partial<MarketState> = {}): MarketState => ({
  coin: "DOGE",
  ticker: "KXDOGE15M-A",
  closeTime: "2026-11-25T22:45:00Z",
  secondsLeft: 372,
  target: 0.055806,
  spot: 0.0557,
  upAsk: 43,
  upBid: 41,
  downAsk: 59,
  downBid: 58,
  fairUp: 0.34,
  sigmaPerMin: 0.001,
  verdict: "HOLD",
  buyUpMax: null,
  buyDownMax: null,
  sellAt: 66,
  position: { side: "down", contracts: 11.38, entryCents: 40 },
  dustIgnored: false,
  balanceCents: 2143,
  day: null,
  ...over,
});

const snap = (
  m: MarketState | null,
  over: Partial<TradeSnapshot> = {},
): TradeSnapshot => ({
  running: true,
  problem: null,
  day: "2026-11-25",
  market: m,
  ticker: m?.ticker ?? null,
  updated: 0,
  points: [],
  spots: [],
  live: m?.spot ? { t: 0, v: m.spot } : null,
  signal: {
    kind: "holding",
    side: "down",
    contracts: null,
    priceCents: null,
    note: "",
    since: 0,
  },
  log: [],
  balances: [],
  summary: {
    realizedCents: 0,
    closed: 0,
    won: 0,
    lost: 0,
    unknown: 0,
    avgHoldSecs: null,
    bought: 0,
  },
  ...over,
});

describe("plain words", () => {
  it("names coins and prices the way people say them", () => {
    expect(coinName("DOGE")).toBe("Dogecoin");
    expect(coinName("ETH")).toBe("Ethereum");
    expect(shareCents(29.5)).toBe("29.5¢");
    expect(shareCents(40)).toBe("40¢");
    expect(signed(205)).toBe("+$2.05");
    expect(signed(-187)).toBe("−$1.87");
    expect(minutesLeft(372)).toBe("6:12");
  });

  it("works out the money in a held position, preferring Kalshi's numbers", () => {
    const worked = positionMoney(market())!;
    expect(worked.paidCents).toBeCloseTo(455.2);
    expect(worked.worthCents).toBeCloseTo(660.04);
    expect(worked.ifWinCents).toBeCloseTo(1138);
    const sent = positionMoney(
      market({
        position: {
          side: "down",
          contracts: 11.38,
          entryCents: 40,
          costCents: 474,
          worthCents: 650,
          ifWinCents: 1138,
        },
      }),
    )!;
    expect(sent.paidCents).toBe(474);
    expect(sent.diffCents).toBe(176);
    expect(
      positionMoney(
        market({ position: { side: "none", contracts: 0, entryCents: null } }),
      ),
    ).toBeNull();
  });

  it("says in one sentence what is happening", () => {
    expect(headline(snap(market()))).toBe(
      "Monemetrics bet Dogecoin goes DOWN. If it sold now, you'd make $2.05.",
    );
    expect(headline(snap(market({ headline: "From the backend." })))).toBe(
      "From the backend.",
    );
    const flat = market({ position: null });
    expect(headline(snap(flat))).toMatch(/safe in cash/);
    expect(headline(snap(flat, { running: false }))).toMatch(/paused/);
  });

  it("tells which side is winning", () => {
    expect(winningSide(0.0557, 0.055806)).toBe("down");
    expect(winningSide(731.2, 730)).toBe("up");
    expect(winningSide(730, 730)).toBe("even");
    expect(winningSide(null, 730)).toBeNull();
  });

  it("reads today from Kalshi's records, with fees, newest first", () => {
    const today = todaySummary(snap(market({ today: DEMO_TODAY })));
    expect(today.fromKalshi).toBe(true);
    expect(today.profitCents).toBe(594);
    expect(today.trades[0]!.sentence).toBe(
      "Bet Ethereum goes DOWN for $4.52 at 32¢ a share. Sold at 49¢ for $6.92, 9 minutes later.",
    );
    expect(today.trades[4]!.sentence).toContain("53 seconds later");
    expect(todaySentence(today)).toBe(
      "Monemetrics made $5.94 today, after fees. It won 4 trades and lost 1.",
    );
  });

  it("falls back to the app's log, saying it's before fees", () => {
    const empty = todaySummary(snap(market()));
    expect(empty.fromKalshi).toBe(false);
    expect(todaySentence(empty)).toBe("No trades have finished yet today.");
  });

  it("uses the backend's thinking and coins, else the market on screen", () => {
    expect(
      thoughts(snap(market({ thinking: ["Holding.", "Bought."] }))).map(
        (t) => t.text,
      ),
    ).toEqual(["Holding.", "Bought."]);
    const cards = coinCards(snap(market()));
    expect(cards).toHaveLength(1);
    expect(cards[0]!.sentence).toBe(
      "Dogecoin is below its finish line, so DOWN is winning.",
    );
    expect(cards[0]!.tag).toBe("fair");
  });
});

describe("the tag above the headline", () => {
  it("follows the money, not the finish line", async () => {
    const { moneyBadge, moneyTone } = await import("./plain");
    // The Ethereum screenshot: paid $0.92, worth $0.77, coin on the winning side.
    expect(moneyBadge(-15, true)).toBe("You're down $0.15 right now");
    expect(moneyTone(-15, true)).toBe("lose");
    expect(moneyBadge(205, false)).toBe("You're up $2.05 right now");
    expect(moneyTone(0, true)).toBe("calm");
    expect(moneyBadge(null, true)).toBe("On the winning side");
    expect(moneyBadge(null, null)).toBe("Right at the line");
  });
});

describe("the history screen's words", () => {
  it("says the result of a range in one sentence", async () => {
    const { historySentence } = await import("./plain");
    expect(
      historySentence("over the last 7 days", {
        profitCents: -425,
        wins: 7,
        losses: 12,
        trades: 19,
      }),
    ).toBe(
      "Over the last 7 days Monemetrics lost $4.25 after fees: 7 wins, 12 losses.",
    );
    expect(
      historySentence("yesterday", {
        profitCents: 206,
        wins: 1,
        losses: 0,
        trades: 1,
      }),
    ).toBe("Yesterday Monemetrics made $2.06 after fees: 1 win, 0 losses.");
    expect(
      historySentence("yesterday", {
        profitCents: 0,
        wins: 0,
        losses: 0,
        trades: 0,
      }),
    ).toBe("No trades finished yesterday.");
  });

  it("names days plainly and tells a trade held to the end from a sale", async () => {
    const { dayLabel, kalshiTradeLine, localDate } = await import("./plain");
    const now = Date.parse("2026-11-26T20:00:00") / 1000;
    expect(dayLabel(localDate(now), now)).toBe("Today");
    expect(dayLabel(localDate(now - 86_400), now)).toBe("Yesterday");
    expect(dayLabel("2026-11-20", now)).toMatch(/Friday, Nov 20/);
    const base = {
      coin: "XRP",
      ticker: "KXXRP15M-26NOV251815-15",
      side: "up",
      contracts: 12.83,
      boughtAtCents: 12,
      costCents: 163,
      feesCents: 9,
      openedAt: "2026-11-25T23:04:43Z",
      closedAt: "2026-11-25T23:15:04Z",
    };
    const lost = kalshiTradeLine(
      {
        ...base,
        soldAtCents: 0,
        proceedsCents: 0,
        profitCents: -163,
        how: "settled-lost",
      },
      0,
    );
    expect(lost.sentence).toBe(
      "Bet XRP goes UP for $1.63 at 12¢ a share. Held to the end; the market finished on the other side.",
    );
    const won = kalshiTradeLine(
      {
        ...base,
        soldAtCents: 100,
        proceedsCents: 1283,
        profitCents: 1111,
        how: "settled-won",
      },
      1,
    );
    expect(won.sentence).toMatch(/Held to the end and won \$12\.83\.$/);
  });

  it("puts the morning pause in the Mac's own time", async () => {
    const { morningPauseLocal } = await import("./plain");
    // The test machine's zone decides the words; Eastern itself gives 6am–12pm.
    expect(
      morningPauseLocal(Date.parse("2026-11-26T15:00:00Z") / 1000),
    ).toMatch(/^\d+(am|pm)–\d+(am|pm)/);
  });
});

describe("this setup", () => {
  it("starts at the backend's setup time, else local midnight", async () => {
    const { setupSince } = await import("./plain");
    const now = Math.floor(new Date(2026, 10, 29, 14, 0).getTime() / 1000);
    expect(setupSince({ since: "2026-11-29T11:27:00Z" }, now)).toBe(
      Date.parse("2026-11-29T11:27:00Z") / 1000,
    );
    const midnight = Math.floor(new Date(2026, 10, 29).getTime() / 1000);
    expect(setupSince(null, now)).toBe(midnight);
    expect(setupSince({ since: null }, now)).toBe(midnight);
    expect(setupSince({ since: "not a date" }, now)).toBe(midnight);
  });

  it("works days out from trades", async () => {
    const { daysFromTrades } = await import("./plain");
    const t = (closed: Date, profitCents: number) => ({
      coin: "BTC",
      ticker: "T",
      side: "up",
      contracts: 1,
      boughtAtCents: 40,
      soldAtCents: 50,
      costCents: 40,
      proceedsCents: 50,
      feesCents: 2,
      profitCents,
      openedAt: closed.toISOString(),
      closedAt: closed.toISOString(),
      how: "sold",
    });
    const days = daysFromTrades([
      t(new Date(2026, 10, 29, 9), 30),
      t(new Date(2026, 10, 29, 10), -10),
      t(new Date(2026, 10, 28, 20), 5),
    ]);
    expect(days).toHaveLength(2);
    expect(days[0]).toEqual({
      date: "2026-11-29",
      profitCents: 20,
      feesCents: 4,
      trades: 2,
      wins: 1,
      losses: 1,
    });
    expect(days[1]!.date).toBe("2026-11-28");
  });

  it("puts a comma after 'since…'", async () => {
    const { historySentence } = await import("./plain");
    expect(
      historySentence("since this setup started", { profitCents: -224, wins: 11, losses: 16, trades: 27 }),
    ).toBe("Since this setup started, Monemetrics lost $2.24 after fees: 11 wins, 16 losses.");
  });
});
