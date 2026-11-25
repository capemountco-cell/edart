import { PriceChart, SideChart } from "../components/MarketCharts";
import {
  RecentActivity,
  Result,
  SideTag,
  SignalSlot,
  Stat,
} from "../components/trade";
import {
  cents,
  clock,
  contracts,
  dollars,
  focusSide,
  heldSide,
  price,
  quote,
  timeOfDay,
} from "../lib/trade";
import type { Edart } from "../lib/useEdart";
import type { Route } from "../App";

/**
 * The market Edart is trading, as it is now. One thing is large (the
 * price) and one thing can be yellow (the current signal); the rest is
 * grey on near-black, and every box keeps its size as the numbers change.
 */
export function Live({ app, go }: { app: Edart; go: (route: Route) => void }) {
  const trade = app.trade;
  if (!trade) {
    return <p className="t-loading">Reading the trading data…</p>;
  }
  const { market, signal } = trade;
  const coin = market?.coin ?? "ZEC";
  const side = focusSide(trade);
  const now = quote(market, side);
  const gap =
    market?.spot != null && market.target != null
      ? market.spot - market.target
      : null;
  const close = market?.closeTime ? Date.parse(market.closeTime) / 1000 : NaN;
  const edge =
    now.fair !== null && now.ask !== null ? now.fair - now.ask : null;
  const held = heldSide(market);
  const position = held ? market?.position : null;
  const bid = held ? quote(market, held).bid : null;
  const entry = position?.entryCents ?? null;
  const unrealized =
    position && bid !== null && entry !== null
      ? position.contracts * (bid - entry)
      : null;
  const sellAt = market?.sellAt ?? null;
  const progress =
    bid !== null && entry !== null && sellAt !== null && sellAt > entry
      ? Math.min(1, Math.max(0, (bid - entry) / (sellAt - entry)))
      : 0;
  const limits = app.trading;
  const day = market?.day ?? null;

  return (
    <div className="t-screen">
      <section className="t-col wide" aria-label={`${coin} market`}>
        <header className={`focal ${trade.running ? "" : "stale"}`}>
          <div className="focal-main">
            <span className="focal-kicker">
              {market
                ? `${coin} up in the next 15 min?${
                    Number.isFinite(close)
                      ? ` · closes ${timeOfDay(close, false)}`
                      : ""
                  }${
                    trade.running || trade.updated === null
                      ? ""
                      : ` · last seen ${timeOfDay(trade.updated)}`
                  }`
                : trade.running
                  ? "No market is open right now"
                  : "Not watching a market"}
            </span>
            <div className="focal-line">
              <span className="focal-price">
                {market?.spot != null ? price(market.spot) : "$—"}
              </span>
              <span className="focal-gap">
                {gap === null
                  ? " "
                  : `${gap >= 0 ? "▲" : "▼"} ${price(Math.abs(gap))} ${
                      gap >= 0 ? "above" : "below"
                    } target`}
              </span>
            </div>
          </div>
          <Stat label="Target">
            {market?.target != null ? price(market.target) : "—"}
          </Stat>
          <Stat label="Time left">
            {market?.secondsLeft != null ? clock(market.secondsLeft) : "—"}
          </Stat>
          <Stat label="▲ UP costs">
            {market?.upAsk != null ? cents(market.upAsk) : "—"}
          </Stat>
          <Stat label="▼ DOWN costs">
            {market?.downAsk != null ? cents(market.downAsk) : "—"}
          </Stat>
        </header>

        <SignalSlot signal={signal} market={market} compact />

        <PriceChart snapshot={trade} height={256} />
        <SideChart snapshot={trade} height={190} which="trades" />

        <div className="stat-row">
          <Stat label={`Fair value, ${side === "up" ? "UP" : "DOWN"}`}>
            {now.fair === null ? "—" : `${now.fair.toFixed(1)}%`}
          </Stat>
          <Stat label="Edge">
            {edge === null
              ? "—"
              : `${edge >= 0 ? "+" : "−"}${Math.abs(edge).toFixed(1)} pts`}
          </Stat>
          <Stat label="Buys at">
            {now.buyMax === null ? "—" : `${cents(now.buyMax)} or less`}
          </Stat>
          <Stat label="Volatility">
            {market?.sigmaPerMin != null
              ? `${(market.sigmaPerMin * 100).toFixed(2)}%/min`
              : "—"}
          </Stat>
        </div>
      </section>

      <aside className="t-col side" aria-label="Position and activity">
        <section className="t-panel position" aria-label="Open position">
          <div className="panel-head">
            <span className="stat-label">Position</span>
            {held && <SideTag side={held} />}
          </div>
          {position && held ? (
            <>
              <div className="position-line">
                <span className="position-result">
                  <Result cents={unrealized} />
                </span>
                <span className="position-sub">if sold now, before fees</span>
              </div>
              <span className="position-detail">
                {contracts(position.contracts)} contracts ·{" "}
                {entry === null ? "—" : cents(entry)} → bid{" "}
                {bid === null ? "—" : cents(bid)}
              </span>
              <div
                className="position-bar"
                role="img"
                aria-label={
                  sellAt === null
                    ? "No sell price yet"
                    : `The bid is ${Math.round(progress * 100)} percent of the way from the buy price to the sell price`
                }
              >
                <span style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
              <span className="position-foot">
                {sellAt === null
                  ? "Sells when the price reaches fair value, or with a minute left."
                  : `Sells when the bid reaches ${cents(sellAt)}, or with a minute left.`}
              </span>
            </>
          ) : (
            <>
              <div className="position-line">
                <span className="position-result">
                  <span className="result flat">None</span>
                </span>
              </div>
              <span className="position-foot">
                Nothing is held in this market. Edart buys a side only when it
                costs less than the model says it is worth after fees.
              </span>
            </>
          )}
        </section>

        <section className="t-panel" aria-label="Recent activity">
          <div className="panel-head">
            <span className="stat-label">Recent activity</span>
            <button
              type="button"
              className="t-link"
              onClick={() => go("signals")}
            >
              All signals
            </button>
          </div>
          <RecentActivity events={trade.log} rows={5} />
        </section>

        <section className="t-panel limits-today" aria-label="Limits today">
          <Stat label="Per buy">
            {limits ? dollars(limits.stakeCents) : "—"}
          </Stat>
          <Stat
            label="Buys today"
            note={limits ? `of ${limits.maxTradesPerDay}` : undefined}
          >
            {day ? day.buys : "—"}
          </Stat>
          <Stat
            label="Spent today"
            note={
              limits ? `of ${dollars(limits.maxLossCentsPerDay)}` : undefined
            }
          >
            {day ? dollars(day.spentCents) : "—"}
          </Stat>
        </section>
      </aside>
    </div>
  );
}
