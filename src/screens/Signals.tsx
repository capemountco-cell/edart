import { SideChart } from "../components/MarketCharts";
import { Num } from "../components/motion";
import {
  Result,
  SideTag,
  SignalSlot,
  Standing,
  Stat,
  TradeLog,
} from "../components/trade";
import {
  cents,
  clock,
  contracts,
  dollars,
  heldSide,
  livePrice,
  price,
  quote,
  timeLeft,
  timeOfDay,
} from "../lib/trade";
import { usePriceFeed, type Edart } from "../lib/useEdart";

/**
 * Signals on their own: one slot that says what Edart wants to do now, a
 * chart with a dot for every signal and every filled order, and the log.
 * Nothing here changes size or place when new data arrives.
 */
export function Signals({ app }: { app: Edart }) {
  usePriceFeed();
  const trade = app.trade;
  if (!trade) {
    return <p className="t-loading">Reading the trading data…</p>;
  }
  const { market, summary } = trade;
  const coin = market?.coin ?? "ZEC";
  const close = market?.closeTime ? Date.parse(market.closeTime) / 1000 : NaN;
  const left = timeLeft(trade, app.now);
  const held = heldSide(market);
  const position = held ? market?.position : null;
  const bid = held ? quote(market, held).bid : null;
  const entry = position?.entryCents ?? null;
  const worth = position && bid !== null ? position.contracts * bid : null;
  const unrealized =
    position && bid !== null && entry !== null
      ? position.contracts * (bid - entry)
      : null;

  return (
    <div className="t-screen stretch">
      <section className="t-col wide" aria-label="Current signal and chart">
        <Standing
          coin={coin}
          price={livePrice(trade)}
          target={market?.target ?? null}
        />
        <p className="market-line">
          <span>
            {coin} price now{" "}
            <strong>
              <Num value={livePrice(trade)} format={price} flash empty="$—" />
            </strong>
          </span>
          <span>
            Target price{" "}
            <strong>
              {market?.target != null ? price(market.target) : "—"}
            </strong>
          </span>
          <span>
            {market && Number.isFinite(close) ? (
              <>
                Market ends at {timeOfDay(close, false)} ·{" "}
                <strong className="time-left">
                  {left === null ? "—" : clock(left)}
                </strong>{" "}
                left
              </>
            ) : (
              "No market is open right now"
            )}
          </span>
        </p>
        <SignalSlot signal={trade.signal} market={market} />
        <SideChart snapshot={trade} height={360} which="all" />
        <section className="stat-row" aria-label="Position">
          <Stat label="You hold">
            {held ? (
              <SideTag side={held} />
            ) : (
              <span className="result flat">Nothing</span>
            )}
          </Stat>
          <Stat label="Contracts, and what you paid">
            {position
              ? `${contracts(position.contracts)} at ${entry === null ? "—" : cents(entry)} each`
              : "—"}
          </Stat>
          <Stat label="Worth if sold now">
            <Num value={worth} format={dollars} />
          </Stat>
          <Stat label="Profit or loss so far" note="if sold now, before fees">
            <Result cents={unrealized} />
          </Stat>
        </section>
      </section>

      <aside className="t-col side tl-panel t-panel" aria-label="Signal log">
        <div className="panel-head">
          <h2 className="panel-title">Signal log</h2>
        </div>
        <div className="tl-box">
          <TradeLog events={trade.log} />
        </div>
        <div className="tl-foot">
          <span>
            Profit today ({summary.closed} finished{" "}
            {summary.closed === 1 ? "trade" : "trades"}, before fees)
          </span>
          <span className="tl-foot-value">
            <Result cents={summary.closed > 0 ? summary.realizedCents : null} />
          </span>
        </div>
      </aside>
    </div>
  );
}
