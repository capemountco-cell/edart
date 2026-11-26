import type { Route } from "../App";
import { todaySummary, signed } from "../lib/plain";
import { dollars } from "../lib/trade";
import type { Edart } from "../lib/useEdart";

/** The dark strip at the foot of Now: today in one line, and the cash. */
export function BalanceStrip({
  app,
  go,
  extra,
}: {
  app: Edart;
  go: (route: Route) => void;
  /** E.g. "$4.55 in this trade". */
  extra: string | null;
}) {
  const snap = app.trade;
  const today = todaySummary(snap);
  const cash =
    snap?.market?.balanceCents ??
    snap?.balances[snap.balances.length - 1]?.cents ??
    null;
  const profit = today.profitCents;
  return (
    <section aria-label="Today so far" className="mm-strip">
      <span>
        <strong className={profit !== null && profit < 0 ? "lose" : "win"}>
          {profit !== null ? signed(profit) : "$0.00"}
        </strong>{" "}
        {profit !== null && profit < 0 ? "lost today" : "made today"}
      </span>
      <span>
        {today.wins} win{today.wins === 1 ? "" : "s"}, {today.losses} loss
        {today.losses === 1 ? "" : "es"}
      </span>
      {cash !== null && (
        <span>
          Cash {dollars(cash)}
          {extra ? `, plus ${extra}` : ""}
        </span>
      )}
      <button
        type="button"
        className="mm-strip-link"
        onClick={() => go("today")}
      >
        See today’s trades
      </button>
    </section>
  );
}
