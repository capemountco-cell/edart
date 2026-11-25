import { SideChart } from "../components/MarketCharts";
import {
  Result,
  SideTag,
  SignalSlot,
  Stat,
  TradeLog,
} from "../components/trade";
import { cents, contracts, dollars, heldSide, quote } from "../lib/trade";
import type { Edart } from "../lib/useEdart";

/**
 * Signals on their own: one slot that says what Edart wants to do now, a
 * chart with a dot for every signal and every filled order, and the log.
 * Nothing here changes size or place when new data arrives.
 */
export function Signals({ app }: { app: Edart }) {
  const trade = app.trade;
  if (!trade) {
    return <p className="t-loading">Reading the trading data…</p>;
  }
  const { market, summary } = trade;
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
        <SignalSlot signal={trade.signal} market={market} />
        <SideChart snapshot={trade} height={420} which="all" />
        <section className="stat-row" aria-label="Position">
          <Stat label="Holding">
            {held ? (
              <SideTag side={held} />
            ) : (
              <span className="result flat">Nothing</span>
            )}
          </Stat>
          <Stat label="Contracts">
            {position
              ? `${contracts(position.contracts)} at ${entry === null ? "—" : cents(entry)}`
              : "—"}
          </Stat>
          <Stat label="Worth now">{worth === null ? "—" : dollars(worth)}</Stat>
          <Stat label="Result so far" note="if sold now, before fees">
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
            Today, {summary.closed} closed{" "}
            {summary.closed === 1 ? "trade" : "trades"}, before fees
          </span>
          <span className="tl-foot-value">
            <Result cents={summary.closed > 0 ? summary.realizedCents : null} />
          </span>
        </div>
      </aside>
    </div>
  );
}
