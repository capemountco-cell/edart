import { BalanceChart } from "../components/plainCharts";
import { shortHold, signed, todaySentence, todaySummary } from "../lib/plain";
import { dollars, timeOfDay } from "../lib/trade";
import type { Route } from "../App";
import type { Edart } from "../lib/useEdart";

/**
 * Today: one sentence with the profit, the balance through the day like a
 * stock chart, and every trade as a sentence. Kalshi's own numbers when
 * the backend sends them, so it always matches the Kalshi balance.
 */
export function Today({
  app,
  go,
}: {
  app: Edart;
  go?: (route: Route) => void;
}) {
  const snap = app.trade;
  const summary = todaySummary(snap);
  const cash =
    snap?.market?.balanceCents ??
    snap?.balances[snap.balances.length - 1]?.cents ??
    null;
  const profit = summary.profitCents;

  // The balance after each finished trade, oldest first.
  const closed = [...summary.trades]
    .filter((t) => t.closedAt !== null)
    .reverse();
  let steps: { t: number; cents: number; result?: number | null }[] = [];
  if (
    summary.fromKalshi &&
    cash !== null &&
    profit !== null &&
    closed.length > 0
  ) {
    let running = cash - profit;
    steps = [{ t: closed[0]!.closedAt! - 300, cents: running }];
    for (const t of closed) {
      running += t.profitCents ?? 0;
      steps.push({ t: t.closedAt!, cents: running, result: t.profitCents });
    }
  } else if (snap && snap.balances.length > 0) {
    steps = snap.balances.map((b) => {
      const trade = closed.find((t) => t.closedAt === b.t);
      return { t: b.t, cents: b.cents, result: trade?.profitCents ?? null };
    });
  }
  const start = steps.length ? steps[0]!.t : app.now - 3600;
  const end = Math.max(
    app.now,
    steps.length ? steps[steps.length - 1]!.t + 60 : app.now,
  );
  const startCents = steps[0]?.cents ?? null;
  const shareGain = profit !== null && startCents ? profit / startCents : null;
  const n = summary.wins + summary.losses;
  const day = new Date(app.now * 1000).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  return (
    <div className="mm-page">
      <section
        aria-label="Today in one sentence"
        className="mm-card mm-lead mm-today-lead"
      >
        <div className="mm-today-words">
          <span className="mm-lead-top">
            {day} ·{" "}
            {summary.fromKalshi
              ? "checked against Kalshi's records"
              : "from this Mac's trade log, before fees"}
          </span>
          <h1 className="mm-headline">{todaySentence(summary)}</h1>
          {cash !== null && startCents !== null && (
            <p className="mm-sub">
              You started the day's trading at {dollars(startCents)} and have{" "}
              {dollars(cash)} now.
            </p>
          )}
        </div>
        <div className="mm-three">
          <div className="mm-figure">
            <span className="mm-figure-label">Profit</span>
            <span
              className={`mm-figure-value ${profit !== null && profit < 0 ? "lose" : "win"}`}
            >
              {profit !== null ? signed(profit) : "—"}
            </span>
            <span
              className={`mm-figure-note ${profit !== null && profit < 0 ? "lose" : "win"}`}
            >
              {shareGain !== null
                ? `${shareGain >= 0 ? "▲" : "▼"} ${Math.abs(shareGain * 100).toFixed(1)}%`
                : ""}
            </span>
          </div>
          <div className="mm-figure">
            <span className="mm-figure-label">Won</span>
            <span className="mm-figure-value">
              {n > 0 ? `${summary.wins} of ${n}` : "—"}
            </span>
            <span className="mm-figure-note">trades</span>
          </div>
          <div className="mm-figure">
            <span className="mm-figure-label">Typical hold</span>
            <span className="mm-figure-value">
              {shortHold(summary.typicalHoldSecs)}
            </span>
            <span className="mm-figure-note">buy to sell</span>
          </div>
        </div>
      </section>

      <section
        aria-label="Your balance through the day"
        className="mm-card mm-chart-card"
      >
        <div className="mm-price-row">
          <h2 className="mm-h2">Your balance today</h2>
          <span className="mm-price">
            {cash !== null ? dollars(cash) : "—"}
          </span>
          {profit !== null && (
            <span className={`mm-gap ${profit >= 0 ? "win" : "lose"}`}>
              {profit >= 0 ? "▲" : "▼"} {dollars(Math.abs(profit))} since the
              first trade
            </span>
          )}
        </div>
        <BalanceChart
          steps={steps}
          start={start}
          end={end}
          label={
            steps.length
              ? `Balance through the day: ${steps.map((s) => `${dollars(s.cents)} at ${timeOfDay(s.t, false)}`).join(", ")}.`
              : "No trades yet today."
          }
        />
        <div className="mm-axis" aria-hidden="true">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <span key={f}>{timeOfDay(start + (end - start) * f, false)}</span>
          ))}
        </div>
        <div className="mm-legend">
          <span>
            <span className="mm-key dot-win" aria-hidden="true" /> A winning
            trade closed
          </span>
          <span>
            <span className="mm-key dot-loss" aria-hidden="true" /> A losing
            trade closed
          </span>
          <span>
            <strong>- - -</strong> Where the day's trading started
          </span>
        </div>
      </section>

      <section aria-label="Every trade today" className="mm-card mm-trades">
        <div className="mm-price-row">
          <h2 className="mm-h2">Every trade today, newest first</h2>
          {go && (
            <button
              type="button"
              className="mm-strip-link"
              onClick={() => go("history")}
            >
              See earlier days
            </button>
          )}
        </div>
        {summary.trades.length === 0 && (
          <p className="mm-sub">No trades have finished yet today.</p>
        )}
        {summary.trades.map((t) => (
          <article key={t.key} className="mm-trade">
            <span className="mm-muted">{t.time}</span>
            <p>{t.sentence}</p>
            <span
              className={`mm-trade-result ${t.profitCents === null ? "" : t.profitCents >= 0 ? "win" : "lose"}`}
            >
              {t.profitCents !== null ? signed(t.profitCents) : "—"}
            </span>
          </article>
        ))}
      </section>

      <p className="mm-small">
        {summary.fromKalshi
          ? "Every number here comes straight from Kalshi's own records, fees included, so it always matches your Kalshi balance."
          : "These numbers come from this Mac's trade log and leave out Kalshi's fees. A newer backend sends Kalshi's own figures."}
      </p>
    </div>
  );
}
