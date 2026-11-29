import { describe, expect, it } from "vitest";

import {
  buckets,
  countTotal,
  midnight,
  scale,
  tierOf,
  tierTable,
  tierWords,
  todaysTrades,
  type TieredTrade,
} from "./dashboard";

/** Local time, so the tests hold in any time zone. */
const at = (h: number, m = 0, day = 29) =>
  Math.floor(new Date(2026, 10, day, h, m).getTime() / 1000);

const trade = (
  when: number,
  tier: TieredTrade["tier"],
  profitCents = 10,
): TieredTrade => ({
  coin: "BTC",
  ticker: "KXBTC15M-A",
  side: "up",
  contracts: 1,
  boughtAtCents: 40,
  soldAtCents: 50,
  costCents: 40,
  proceedsCents: 50,
  feesCents: 1,
  profitCents,
  openedAt: new Date(when * 1000).toISOString(),
  closedAt: new Date((when + 300) * 1000).toISOString(),
  how: "sold",
  tier,
});

const NOW = at(14, 35);

describe("tierOf", () => {
  it("reads the backend's words for the three tiers", () => {
    expect(tierOf(trade(NOW, "high"))).toBe("high");
    expect(tierOf(trade(NOW, "HIGH"))).toBe("high");
    expect(tierOf(trade(NOW, "Medium"))).toBe("medium");
    expect(tierOf(trade(NOW, "mid"))).toBe("medium");
    expect(tierOf(trade(NOW, "low"))).toBe("low");
    expect(tierOf(trade(NOW, 1))).toBe("high");
    expect(tierOf(trade(NOW, "tier_3"))).toBe("low");
    expect(tierOf(trade(NOW, "addon"))).toBe("addon");
    expect(tierOf(trade(NOW, "Add-on"))).toBe("addon");
  });

  it("calls a trade without a tier not marked", () => {
    expect(tierOf(trade(NOW, undefined))).toBe("none");
    expect(tierOf(trade(NOW, null))).toBe("none");
    expect(tierOf(trade(NOW, "something else"))).toBe("none");
  });
});

describe("tierTable", () => {
  it("counts trades, wins and profit per tier", () => {
    const t = tierTable([
      trade(NOW, "high", 30),
      trade(NOW, "high", -20),
      trade(NOW, "low", 5),
      trade(NOW, "addon", 40),
      trade(NOW, null, 0),
    ]);
    expect(t.addon).toEqual({ count: 1, wins: 1, profitCents: 40 });
    expect(t.high).toEqual({ count: 2, wins: 1, profitCents: 10 });
    expect(t.low).toEqual({ count: 1, wins: 1, profitCents: 5 });
    expect(t.medium.count).toBe(0);
    expect(t.none).toEqual({ count: 1, wins: 0, profitCents: 0 });
  });
});

describe("todaysTrades", () => {
  it("keeps trades since local midnight", () => {
    const list = [trade(at(23, 50, 28), "high"), trade(at(0, 5), "low"), trade(at(14, 0), "high")];
    expect(todaysTrades(list, NOW)).toHaveLength(2);
    expect(midnight(NOW)).toBe(at(0, 0));
  });
});

describe("buckets", () => {
  const list = [
    trade(at(14, 1), "high"),
    trade(at(14, 7), "medium"),
    trade(at(14, 20), "low"),
    trade(at(9, 10), "high"),
    trade(at(10, 0, 27), "medium"),
  ];

  it("splits today into 96 quarter hours, later ones still to come", () => {
    const b = buckets(list, "day", "15m", NOW);
    expect(b).toHaveLength(96);
    expect(b[56]!.counts.high).toBe(1); // 14:00–14:15
    expect(b[56]!.counts.medium).toBe(1);
    expect(b[57]!.counts.low).toBe(1); // 14:15–14:30
    expect(b[36]!.counts.high).toBe(1); // 09:00–09:15
    expect(b[59]!.future).toBe(true);
    expect(b[58]!.future).toBe(false);
    expect(b[56]!.tip).toBe("2:00 PM–2:15 PM · 2 trades (1 high, 1 medium, 0 low)");
    expect(b.reduce((s, x) => s + countTotal(x.counts), 0)).toBe(4);
  });

  it("labels in 12-hour time", () => {
    const b = buckets(list, "day", "15m", NOW);
    expect(b[0]!.label).toBe("12 AM");
    expect(b[48]!.label).toBe("12 PM");
    expect(buckets(list, "hour", "1m", NOW)[0]!.label).toBe("1:36 PM");
  });

  it("gives the last hour minute by minute", () => {
    const b = buckets(list, "hour", "1m", NOW);
    expect(b).toHaveLength(60);
    expect(b[b.length - 1]!.start).toBe(at(14, 35));
    expect(b.reduce((s, x) => s + countTotal(x.counts), 0)).toBe(3);
  });

  it("gives the last hour in fives", () => {
    const b = buckets(list, "hour", "5m", NOW);
    expect(b).toHaveLength(12);
  });

  it("counts the week by day and the month by week", () => {
    const week = buckets(list, "week", "1d", NOW);
    expect(week).toHaveLength(7);
    expect(countTotal(week[6]!.counts)).toBe(4);
    expect(countTotal(week[4]!.counts)).toBe(1);
    const sixes = buckets(list, "week", "6h", NOW);
    expect(sixes).toHaveLength(28);
    const month = buckets(list, "month", "1w", NOW);
    expect(month).toHaveLength(5);
    expect(month.reduce((s, x) => s + countTotal(x.counts), 0)).toBe(5);
    expect(buckets(list, "month", "1d", NOW)).toHaveLength(30);
  });
});

describe("tierWords and scale", () => {
  it("names unmarked trades only when there are some", () => {
    expect(tierWords({ high: 1, medium: 0, low: 2, addon: 0, none: 0 })).toBe("1 high, 0 medium, 2 low");
    expect(tierWords({ high: 0, medium: 0, low: 0, addon: 1, none: 3 })).toBe(
      "0 high, 0 medium, 0 low, 1 add-on, 3 not marked",
    );
  });

  it("rounds the chart's top", () => {
    expect(scale(0)).toEqual({ top: 3, ticks: [0, 1, 2, 3] });
    expect(scale(7).top).toBe(8);
    expect(scale(37)).toEqual({ top: 40, ticks: [0, 10, 20, 30, 40] });
  });
});
