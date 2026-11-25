import { describe, expect, it } from "vitest";

import { demoTradeView } from "./demo";
import {
  cents,
  clock,
  closedTrades,
  dollars,
  duration,
  eventTitle,
  focusSide,
  livePrice,
  marketWindow,
  niceCeil,
  plain,
  quote,
  signedDollars,
  spotDomain,
  timeLeft,
  timeOfDay,
} from "./trade";

describe("money and time", () => {
  it("formats cents as dollars, with a real minus", () => {
    expect(dollars(1542)).toBe("$15.42");
    expect(dollars(98.4)).toBe("$0.98");
    expect(signedDollars(38)).toBe("+$0.38");
    expect(signedDollars(-21)).toBe("−$0.21");
    expect(signedDollars(0.2)).toBe("$0.00");
    expect(cents(41)).toBe("41¢");
    expect(cents(40.52)).toBe("40.5¢");
  });

  it("formats clocks and durations", () => {
    expect(clock(402)).toBe("6:42");
    expect(clock(9)).toBe("0:09");
    expect(clock(-3)).toBe("0:00");
    expect(timeOfDay(Date.UTC(2026, 10, 25, 12, 5, 9) / 1000)).toMatch(
      /^\d{1,2}:05:09 [AP]M$/,
    );
    expect(timeOfDay(0, false)).toMatch(/^\d{1,2}:00 [AP]M$/);
    expect(duration(160)).toBe("2m 40s");
    expect(duration(45)).toBe("45s");
  });
});

describe("chart axes", () => {
  it("widens the price axis only in steps, centred on the target", () => {
    expect(niceCeil(0.3)).toBeCloseTo(0.5);
    expect(niceCeil(1.2)).toBe(2);
    expect(niceCeil(7)).toBe(10);
    const [lo, hi] = spotDomain([729.4, 731.18], 730.02);
    expect((lo + hi) / 2).toBeCloseTo(730.02);
    expect(hi - 730.02).toBe(2);
    // A slightly bigger move doesn't change the axis.
    expect(spotDomain([729.4, 731.4], 730.02)).toEqual([lo, hi]);
  });

  it("spans the market's whole 15 minutes", () => {
    const view = demoTradeView();
    const [from, to] = marketWindow(view);
    expect(to - from).toBe(900);
    expect(to).toBe(Date.parse(view.market!.closeTime!) / 1000);
  });
});

describe("the log's words", () => {
  const view = demoTradeView();

  it("says bought and sold only for filled orders", () => {
    for (const event of view.log) {
      const executed = event.kind === "bought" || event.kind === "sold";
      expect(/BOUGHT|SOLD/.test(event.label)).toBe(executed);
      const title = eventTitle(event);
      // A fill gives its cost; anything else is only what was asked.
      expect(title.rest.includes("$")).toBe(executed);
    }
    expect(view.log.some((e) => e.kind === "skipped")).toBe(true);
    expect(view.log.some((e) => e.kind === "notFilled")).toBe(true);
  });

  it("lists the day's sells as closed trades", () => {
    const closed = closedTrades(view.log);
    expect(closed.length).toBe(view.summary.closed + view.summary.unknown);
    const total = closed.reduce((sum, t) => sum + (t.resultCents ?? 0), 0);
    expect(total).toBeCloseTo(view.summary.realizedCents);
  });

  it("counts the time left from the closing time, every second", () => {
    const close = Date.parse(view.market!.closeTime!) / 1000;
    expect(timeLeft(view, close - 322)).toBe(322);
    expect(timeLeft(view, close - 321)).toBe(321);
    expect(timeLeft(view, close + 5)).toBe(0);
    // Without a closing time, from the last step's count.
    const loose = {
      ...view,
      updated: 1000,
      market: { ...view.market!, closeTime: null, secondsLeft: 60 },
    };
    expect(timeLeft(loose, 1010)).toBe(50);
    expect(timeLeft({ ...view, market: null }, 0)).toBe(null);
  });

  it("shows the live feed's price when there is one", () => {
    expect(livePrice(view)).toBe(view.live!.v);
    expect(livePrice({ ...view, live: null })).toBe(view.market!.spot);
  });

  it("spells out the model's shorthand", () => {
    expect(plain("ask 41¢ ≤ 44¢ (fair 48.6%)")).toBe(
      "price 41¢ is at or under 44¢ (fair value 48.6%)",
    );
    expect(plain("HOLD: sell when the Up bid reaches 52¢ (now 47¢)")).toBe(
      "HOLD: sell when the Up selling price reaches 52¢ (now 47¢)",
    );
  });

  it("follows the held side", () => {
    expect(focusSide(view)).toBe("up");
    const q = quote(view.market, "down");
    expect(q.fair).toBeCloseTo((1 - view.market!.fairUp!) * 100);
  });
});
