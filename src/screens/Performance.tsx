import { Chart, ChartPanel } from "../components/Chart";
import { Result, SideTag, Stat } from "../components/trade";
import {
  cents,
  closedTrades,
  contracts,
  dollars,
  duration,
  plain,
  timeOfDay,
} from "../lib/trade";
import type { Edart } from "../lib/useEdart";

/**
 * How today went: the result of the trades that were closed, the balance
 * through the day, and each closed trade. Results are what was sold minus
 * what it cost; Kalshi's fees aren't known here, so they say "before fees".
 */
export function Performance({ app }: { app: Edart }) {
  const trade = app.trade;
  if (!trade) {
    return <p className="t-loading">Reading the trading data…</p>;
  }
  const { summary, balances } = trade;
  const closed = closedTrades(trade.log);
  const first = balances[0] ?? null;
  const last = balances[balances.length - 1] ?? null;
  const end = Math.max(last?.t ?? 0, trade.updated ?? 0);
  const line = balances.map((b) => ({ t: b.t, v: b.cents }));
  if (last && end > last.t) line.push({ t: end, v: last.cents });
  const values = balances.map((b) => b.cents);
  const lo = values.length
    ? Math.floor((Math.min(...values) - 10) / 50) * 50
    : 0;
  const hi = values.length
    ? Math.ceil((Math.max(...values) + 10) / 50) * 50
    : 100;
  const from = first?.t ?? 0;
  const to = Math.max(end, from + 60);

  return (
    <div className="t-screen column">
      <div className="stat-row four">
        <Stat label="Profit or loss today" note="closed trades, before fees">
          <Result cents={summary.closed > 0 ? summary.realizedCents : null} />
        </Stat>
        <Stat
          label="Trades finished"
          note={
            summary.closed + summary.unknown === 0
              ? "none yet"
              : `${summary.won} won · ${summary.lost} lost${
                  summary.unknown > 0
                    ? ` · ${summary.unknown} without a known cost`
                    : ""
                }`
          }
        >
          {summary.closed + summary.unknown}
        </Stat>
        <Stat label="Average time held" note="from the buy to the sell">
          {summary.avgHoldSecs === null ? "—" : duration(summary.avgHoldSecs)}
        </Stat>
        <Stat
          label="Cash balance"
          note={
            first && last
              ? `it was ${dollars(first.cents)} at ${timeOfDay(first.t, false)}`
              : "not read yet"
          }
        >
          {last ? dollars(last.cents) : "—"}
        </Stat>
      </div>

      <ChartPanel
        title="Cash balance through the day (money in an open position is out of it)"
        legend={
          first && last
            ? `${dollars(first.cents)} → ${dollars(last.cents)}`
            : undefined
        }
      >
        <Chart
          label={
            first && last
              ? `Cash balance today, from ${dollars(first.cents)} at ${timeOfDay(
                  first.t,
                  false,
                )} to ${dollars(last.cents)} now, in ${balances.length} readings.`
              : "Cash balance today: not read yet."
          }
          height={220}
          x={[from, to]}
          y={[lo, hi]}
          series={[{ id: "balance", points: line, tone: "lead", step: true }]}
          yTicks={[lo, (lo + hi) / 2, hi]}
          formatY={dollars}
          xLabels={
            first
              ? [
                  { t: from, text: timeOfDay(from, false) },
                  { t: to, text: timeOfDay(to, false) },
                ]
              : []
          }
          empty="The balance appears here once an API trading run has read it."
        />
      </ChartPanel>

      <section className="t-panel table-panel" aria-label="Closed trades">
        <table className="t-table">
          <thead>
            <tr>
              <th scope="col">Time sold</th>
              <th scope="col">Side</th>
              <th scope="col" className="n">
                Contracts
              </th>
              <th scope="col" className="n">
                Bought at
              </th>
              <th scope="col" className="n">
                Sold at
              </th>
              <th scope="col" className="n">
                Held for
              </th>
              <th scope="col">Why it sold</th>
              <th scope="col" className="n">
                Profit or loss
              </th>
            </tr>
          </thead>
          <tbody>
            {closed.map((row) => (
              <tr key={row.id}>
                <td className="mono">{timeOfDay(row.time)}</td>
                <td>
                  <SideTag side={row.side} />
                </td>
                <td className="n">{contracts(row.contracts)}</td>
                <td className="n">
                  {row.boughtCents === null ? "—" : cents(row.boughtCents)}
                </td>
                <td className="n">{cents(row.soldCents)}</td>
                <td className="n">
                  {row.heldSecs === null ? "—" : duration(row.heldSecs)}
                </td>
                <td className="why">{plain(row.why)}</td>
                <td className="n">
                  <Result cents={row.resultCents} />
                </td>
              </tr>
            ))}
            {closed.length === 0 && (
              <tr>
                <td colSpan={8} className="table-empty">
                  No trade has been closed today. A trade is listed here when
                  Kalshi has filled its sell.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="table-foot">
          Only orders Kalshi filled are counted. A position left to the market’s
          close isn’t listed: its result shows in the balance.
        </p>
      </section>
    </div>
  );
}
