import type { Side, TradeEvent, TradeSnapshot } from "../lib/native";
import {
  cents,
  focusSide,
  heldSide,
  marketEvents,
  marketWindow,
  quote,
  sideArrow,
  sideWord,
  spotDomain,
  timeOfDay,
} from "../lib/trade";
import { useGlide } from "./motion";
import {
  Chart,
  ChartPanel,
  LegendKey,
  type ChartMarker,
  type LabelPart,
} from "./Chart";

/** Words along the bottom: when the market opened, its middle, its close. */
function timeLabels([from, to]: [number, number]) {
  return [from, (from + to) / 2, to].map((t) => ({
    t,
    text: timeOfDay(t, false),
  }));
}

const sidePart = (side: Side): LabelPart => ({
  text: `${sideArrow(side)} ${sideWord(side)}`,
  tone: side,
});

/** The value of the line nearest in time to `t`. */
function nearest(points: { t: number; v: number }[], t: number): number | null {
  let best: { t: number; v: number } | null = null;
  for (const point of points) {
    if (!best || Math.abs(point.t - t) < Math.abs(best.t - t)) best = point;
  }
  return best?.v ?? null;
}

/**
 * A dot for each line of the log in this market. Filled orders are solid
 * and labelled in the past tense; everything else is a hollow dot, with
 * its word only in the tooltip, except the signal that is open right now.
 */
function markers(
  snapshot: TradeSnapshot,
  which: "trades" | "all",
  valueOf: (event: TradeEvent) => number | null,
): ChartMarker[] {
  const open = ["buy", "waitingOk", "sell"].includes(snapshot.signal.kind);
  const out: ChartMarker[] = [];
  marketEvents(snapshot).forEach((event, index) => {
    const executed = event.kind === "bought" || event.kind === "sold";
    const current =
      open &&
      index === 0 &&
      (event.kind === "signal" || event.kind === "waiting");
    if (which === "trades" && !executed && !current) return;
    const v = valueOf(event);
    if (v === null) return;
    const words = `${event.label} ${sideWord(event.side)} ${cents(event.priceCents)}`;
    out.push({
      id: String(event.id),
      t: event.time,
      v,
      filled: executed,
      current,
      below: event.buy,
      label:
        executed || current
          ? [
              { text: `${event.label} `, tone: current ? "signal" : undefined },
              sidePart(event.side),
              { text: ` ${cents(event.priceCents)}` },
            ]
          : undefined,
      title: `${timeOfDay(event.time)} ${words}${event.note ? `: ${event.note}` : ""}`,
    });
  });
  return out;
}

/** The coin's price against the market's target. */
export function PriceChart({
  snapshot,
  height,
}: {
  snapshot: TradeSnapshot;
  height: number;
}) {
  const { market, points, spots } = snapshot;
  // The trading steps' readings and the live feed's, about one a second.
  const line = spots;
  const drawn = useGlide(line);
  const target = market?.target ?? points[points.length - 1]?.target ?? null;
  const dots = markers(
    snapshot,
    "trades",
    (event) => event.spot ?? nearest(line, event.time),
  );
  const y = spotDomain(
    [...line.map((p) => p.v), ...dots.map((d) => d.v)],
    target,
  );
  const half = (y[1] - y[0]) / 2;
  const mid = (y[0] + y[1]) / 2;
  const coin = market?.coin ?? "ZEC";
  const now = line[line.length - 1];
  return (
    <ChartPanel
      title={`${coin} price against the target, this market`}
      legend={
        <>
          <LegendKey kind="lead">{coin} price</LegendKey>
          <LegendKey kind="quiet">Target price</LegendKey>
          <LegendKey kind="filled">Filled order</LegendKey>
        </>
      }
    >
      <Chart
        label={
          now && target !== null
            ? `${coin} price over this 15 minute market, now ${now.v.toFixed(2)}, ${
                now.v >= target ? "above" : "below"
              } the target of ${target.toFixed(2)}. ${dots.filter((d) => d.filled).length} filled orders marked.`
            : `${coin} price over this 15 minute market: no data yet.`
        }
        height={height}
        x={marketWindow(snapshot)}
        y={y}
        series={[{ id: "spot", points: drawn, tone: "lead" }]}
        now={drawn[drawn.length - 1] ?? null}
        lines={
          target === null
            ? []
            : [
                {
                  v: target,
                  label: `TARGET PRICE $${target.toFixed(2)}`,
                  at: "right",
                },
              ]
        }
        markers={dots}
        yTicks={[mid - half, mid - half / 2, mid, mid + half / 2, mid + half]}
        formatY={(v) => v.toFixed(2)}
        xLabels={timeLabels(marketWindow(snapshot))}
        empty="The price appears here once an API trading run is watching a market."
      />
    </ChartPanel>
  );
}

/** Round outwards to quarters of a dollar, at least half a dollar apart. */
function centsDomain(values: number[]): [number, number] {
  const seen = values.filter(Number.isFinite);
  if (seen.length === 0) return [25, 75];
  let lo = Math.floor(Math.min(...seen) / 25) * 25;
  let hi = Math.ceil(Math.max(...seen) / 25) * 25;
  if (hi - lo < 50) {
    if (lo >= 50) lo = hi - 50;
    else hi = lo + 50;
  }
  return [Math.max(0, lo), Math.min(100, hi)];
}

/**
 * What the market charges for one side against what the model says it is
 * worth, with the range the model buys in and the price it sells at.
 */
export function SideChart({
  snapshot,
  height,
  which,
}: {
  snapshot: TradeSnapshot;
  height: number;
  /** Mark filled orders only, or every signal too. */
  which: "trades" | "all";
}) {
  const { market, points, updated } = snapshot;
  const side = focusSide(snapshot);
  const up = side === "up";
  const ask = points.flatMap((p) => {
    const v = up ? p.upAsk : p.downAsk;
    return v === null ? [] : [{ t: p.t, v }];
  });
  const fair = points.flatMap((p) =>
    p.fairUp === null
      ? []
      : [{ t: p.t, v: (up ? p.fairUp : 1 - p.fairUp) * 100 }],
  );
  const now = quote(market, side);
  const last = ask[ask.length - 1];
  // The market's price holds between trading steps: the line runs on to
  // the present, beside the price chart's.
  const present = Math.max(updated ?? 0, snapshot.live?.t ?? 0);
  if (now.ask !== null && (!last || present > last.t)) {
    ask.push({ t: present, v: now.ask });
    if (now.fair !== null) fair.push({ t: present, v: now.fair });
  }
  const askDrawn = useGlide(ask);
  const fairDrawn = useGlide(fair);
  const holding = heldSide(market) === side;
  const sellAt = holding ? (market?.sellAt ?? null) : null;
  const buyMax = holding ? null : now.buyMax;
  const dots = markers(snapshot, which, (event) =>
    // An order on the other side sits on this side's line at its time.
    event.side === side ? event.priceCents : nearest(ask, event.time),
  );
  // The sell signal has no line in the log until it is filled.
  if (snapshot.signal.kind === "sell" && last && !dots.some((d) => d.current)) {
    const at = ask[ask.length - 1]!;
    const bid = now.bid ?? at.v;
    dots.push({
      id: "sell-signal",
      t: at.t,
      v: bid,
      filled: false,
      current: true,
      label: [
        { text: "SELL SIGNAL ", tone: "signal" },
        sidePart(side),
        { text: ` ${cents(bid)}` },
      ],
      title: `Sell signal: ${snapshot.signal.note}`,
    });
  }
  const y = centsDomain([
    ...ask.map((p) => p.v),
    ...fair.map((p) => p.v),
    ...dots.map((d) => d.v),
    ...(sellAt === null ? [] : [sellAt]),
    ...(buyMax === null ? [] : [buyMax]),
  ]);
  const ticks = [];
  for (let v = y[0]; v <= y[1]; v += 25) ticks.push(v);
  const word = sideWord(side);
  return (
    <ChartPanel
      title={
        <>
          <span className={`side-tag ${side}`}>
            {sideArrow(side)} {word}
          </span>{" "}
          {which === "all"
            ? "price (what it costs to buy), with every signal and filled order"
            : "price (what it costs to buy) against what Edart’s model says it is worth"}
        </>
      }
      legend={
        <>
          <LegendKey kind="lead">Price to buy</LegendKey>
          <LegendKey kind="quiet">Worth, by the model</LegendKey>
          <LegendKey kind="filled">Filled order</LegendKey>
          {which === "all" && (
            <LegendKey kind="hollow">Signal, not filled</LegendKey>
          )}
        </>
      }
    >
      <Chart
        label={
          now.ask !== null
            ? `Price of ${word} over this market, now ${cents(now.ask)}${
                now.fair === null
                  ? ""
                  : `, fair value ${now.fair.toFixed(1)} percent`
              }. ${dots.filter((d) => d.filled).length} filled orders and ${
                dots.filter((d) => !d.filled).length
              } other signals marked.`
            : `Price of ${word} over this market: no data yet.`
        }
        height={height}
        x={marketWindow(snapshot)}
        y={y}
        series={[
          { id: "fair", points: fairDrawn, tone: "quiet" },
          { id: "ask", points: askDrawn, tone: "lead" },
        ]}
        now={askDrawn[askDrawn.length - 1] ?? null}
        bands={
          buyMax === null
            ? []
            : [
                {
                  from: y[0],
                  to: buyMax,
                  label: `EDART BUYS AT ${cents(buyMax)} OR LESS`,
                },
              ]
        }
        lines={
          sellAt === null
            ? []
            : [
                {
                  v: sellAt,
                  label: `EDART SELLS AT ${cents(sellAt)}`,
                  at: "right",
                },
              ]
        }
        markers={dots}
        yTicks={ticks}
        formatY={cents}
        xLabels={timeLabels(marketWindow(snapshot))}
        empty="Prices appear here once an API trading run is watching a market."
      />
    </ChartPanel>
  );
}
