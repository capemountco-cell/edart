import { PriceChart, SideChart } from "../components/MarketCharts";
import { Num } from "../components/motion";
import {
  RecentActivity,
  Result,
  SideTag,
  SignalSlot,
  Standing,
  Stat,
} from "../components/trade";
import {
  cents,
  clock,
  contracts,
  dollars,
  focusSide,
  heldSide,
  livePrice,
  price,
  quote,
  sideWord,
  timeLeft,
  timeOfDay,
} from "../lib/trade";
import { usePriceFeed, type Edart } from "../lib/useEdart";
import type { Route } from "../App";

/**
 * The market Edart is trading, as it is now. Read from the top: which
 * side is winning, the price, and the current signal. The rest is grey on
 * near-black. The price and the time left move every second, numbers
 * slide to their new values, and every box keeps its size as they do.
 */
export function Live({ app, go }: { app: Edart; go: (route: Route) => void }) {
  usePriceFeed();
  const trade = app.trade;
  if (!trade) {
    return <p className="t-loading">Reading the trading data…</p>;
  }
  const { market, signal } = trade;
  const coin = market?.coin ?? "ZEC";
  const spot = livePrice(trade);
  const side = focusSide(trade);
  const word = sideWord(side);
  const now = quote(market, side);
  const close = market?.closeTime ? Date.parse(market.closeTime) / 1000 : NaN;
  const left = timeLeft(trade, app.now);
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
        <Standing coin={coin} price={spot} target={market?.target ?? null} />

        <header className="focal">
          <div className="focal-main">
            <span className="focal-kicker">{coin} price now</span>
            <div className="focal-line">
              <span className="focal-price">
                <Num value={spot} format={price} flash empty="$—" />
              </span>
              <span className="focal-gap">
                {market && Number.isFinite(close) ? (
                  <>
                    Market ends at {timeOfDay(close, false)} ·{" "}
                    <span className="time-left">
                      {left === null ? "—" : clock(left)}
                    </span>{" "}
                    left
                  </>
                ) : trade.running ? (
                  "No market is open right now"
                ) : (
                  "Edart is not watching a market"
                )}
              </span>
            </div>
          </div>
          <Stat label="Target price">
            {market?.target != null ? price(market.target) : "—"}
          </Stat>
          <Stat label="Time left">
            <span className="time-left">
              {left === null ? "—" : clock(left)}
            </span>
          </Stat>
          <Stat label="▲ UP costs">
            <Num value={market?.upAsk} format={cents} />
          </Stat>
          <Stat label="▼ DOWN costs">
            <Num value={market?.downAsk} format={cents} />
          </Stat>
        </header>

        <SignalSlot signal={signal} market={market} compact />

        <PriceChart snapshot={trade} height={208} />
        <SideChart snapshot={trade} height={156} which="trades" />

        <div className="stat-row">
          <Stat label={`Fair value of ${word}`}>
            <Num value={now.fair} format={(v) => `${v.toFixed(1)}%`} />
          </Stat>
          <Stat label={`${word} costs less than it’s worth by`}>
            <Num value={edge} format={(v) => (v > 0 ? cents(v) : "nothing")} />
          </Stat>
          <Stat label={`Edart buys ${word} at`}>
            {now.buyMax === null ? "—" : `${cents(now.buyMax)} or less`}
          </Stat>
          <Stat label={`Typical ${coin} move per minute`}>
            {market?.sigmaPerMin != null
              ? `±${(market.sigmaPerMin * 100).toFixed(2)}%`
              : "—"}
          </Stat>
        </div>
      </section>

      <aside className="t-col side" aria-label="Position and activity">
        <section className="t-panel position" aria-label="Your position">
          <div className="panel-head">
            <span className="stat-label">Your position</span>
            {held && <SideTag side={held} />}
          </div>
          {position && held ? (
            <>
              <div className="position-line">
                <span className="position-result">
                  <Result cents={unrealized} />
                </span>
                <span className="position-sub">
                  profit or loss if sold now, before fees
                </span>
              </div>
              <span className="position-detail">
                {contracts(position.contracts)} contracts · paid{" "}
                {entry === null ? "—" : cents(entry)} each · sells now for{" "}
                {bid === null ? "—" : cents(bid)}
              </span>
              <div
                className="position-bar"
                role="img"
                aria-label={
                  sellAt === null
                    ? "No sell price yet"
                    : `The selling price is ${Math.round(progress * 100)} percent of the way from the buy price to the price Edart sells at`
                }
              >
                <span style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
              <span className="position-foot">
                {sellAt === null
                  ? "Edart sells when the price reaches fair value, or with a minute left."
                  : `Edart sells when it can get ${cents(sellAt)}, or with a minute left.`}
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
                You hold nothing in this market. Edart buys a side only when it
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
          <Stat label="Each buy spends">
            {limits ? dollars(limits.stakeCents) : "—"}
          </Stat>
          <Stat
            label="Buys today"
            note={limits ? `of ${limits.maxTradesPerDay} allowed` : undefined}
          >
            {day ? day.buys : "—"}
          </Stat>
          <Stat
            label="Spent today"
            note={
              limits
                ? `of ${dollars(limits.maxLossCentsPerDay)} allowed`
                : undefined
            }
          >
            {day ? dollars(day.spentCents) : "—"}
          </Stat>
        </section>
      </aside>
    </div>
  );
}
