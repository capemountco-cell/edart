import { useEffect, useMemo, useState } from "react";

import "../dashboard.css";
import { ADDON, TIERS, tierOf, tradeTime, UNMARKED, type TieredTrade } from "../lib/dashboard";
import { DEMO_HISTORY } from "../lib/demo";
import {
  loadHistory,
  type HistoryAnswer,
  type HistoryDay,
} from "../lib/native";
import {
  dayLabel,
  daysFromTrades,
  HISTORY_RANGES,
  historySentence,
  kalshiTradeLine,
  localDate,
  setupSince,
  signed,
  type HistoryRangeKey,
} from "../lib/plain";
import { dollars } from "../lib/trade";
import { errorText, type Edart } from "../lib/useEdart";

/** The Mac's own time zone, so days and times are the user's. */
const localZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles";

/**
 * History: every finished trade, day by day, from Kalshi's own records with
 * fees included. It opens on the trades since the current setup (the
 * trading rules now in force) began; Yesterday, 7 days, 30 days and All
 * reach further back. One sentence with the result, a bar per day (green
 * up, red down), and every trade as a sentence under its day, marked with
 * its confidence tier.
 */
export function History({ app }: { app: Edart }) {
  const [range, setRange] = useState<HistoryRangeKey>("setup");
  // How far back "This setup" asks; more when the setup is older.
  const [setupDays, setSetupDays] = useState(31);
  const [data, setData] = useState<HistoryAnswer | null>(
    app.demo ? DEMO_HISTORY : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const spec = HISTORY_RANGES.find((r) => r.key === range)!;
  const fetchDays = range === "setup" ? setupDays : spec.days;

  useEffect(() => {
    setPicked(null);
    if (app.demo) return;
    let live = true;
    setLoading(true);
    setError(null);
    loadHistory(fetchDays, localZone())
      .then((answer) => live && setData(answer))
      .catch((cause) => live && setError(errorText(cause)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [app.demo, fetchDays]);

  const now = app.now;
  const yesterday = localDate(now - 86_400);
  const since = setupSince(data?.setup, now);
  // A setup older than what was asked for: ask again, far enough back.
  useEffect(() => {
    if (range !== "setup" || !data) return;
    const need = Math.min(365, Math.ceil((now - since) / 86_400) + 1);
    if (need > setupDays) setSetupDays(need);
  }, [range, data, since, now, setupDays]);
  const setupTrades = useMemo(
    () =>
      (data?.trades ?? []).filter((t) => {
        const at = tradeTime(t);
        return at !== null && at >= since;
      }),
    [data, since],
  );
  // "Yesterday" asks for two days and keeps only yesterday's; "This
  // setup" works its days out from the trades since the setup began.
  const days: HistoryDay[] = useMemo(() => {
    if (range === "setup") return daysFromTrades(setupTrades);
    const all = data?.days ?? [];
    return range === "yesterday"
      ? all.filter((d) => d.date === yesterday)
      : all;
  }, [data, range, yesterday, setupTrades]);
  const shownDates = new Set(picked ? [picked] : days.map((d) => d.date));
  const trades = (range === "setup" ? setupTrades : (data?.trades ?? []))
    .map((t, i) => ({ t: t as TieredTrade, line: kalshiTradeLine(t, i) }))
    .filter(
      ({ line }) =>
        line.closedAt !== null && shownDates.has(localDate(line.closedAt)),
    );
  const totals = (picked ? days.filter((d) => d.date === picked) : days).reduce(
    (s, d) => ({
      profitCents: s.profitCents + d.profitCents,
      feesCents: s.feesCents + d.feesCents,
      trades: s.trades + d.trades,
      wins: s.wins + d.wins,
      losses: s.losses + d.losses,
    }),
    { profitCents: 0, feesCents: 0, trades: 0, wins: 0, losses: 0 },
  );
  const rangeWords = picked
    ? `on ${dayLabel(picked, now)}`
    : range === "setup"
      ? "since this setup started"
      : range === "yesterday"
      ? "yesterday"
      : range === "all"
        ? "over the last year"
        : `over the last ${spec.days} days`;

  // Trades grouped under their day, newest first.
  const groups = new Map<string, typeof trades>();
  for (const x of trades) {
    const d = localDate(x.line.closedAt!);
    groups.set(d, [...(groups.get(d) ?? []), x]);
  }
  const ordered = [...groups.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));

  return (
    <div className="mm-page">
      <section
        aria-label="Your history in one sentence"
        className="mm-card mm-lead"
      >
        <div className="mm-lead-top">
          <span>
            {range === "setup"
              ? `This setup${data?.setup?.name ? `: ${data.setup.name}` : ""} · since ${sinceWords(since, now)}`
              : "Every finished trade · checked against Kalshi's records, fees included"}
          </span>
        </div>
        <h1 className="mm-headline">
          {loading && !data
            ? "Loading your history…"
            : error && !data
              ? "The history couldn't be loaded."
              : historySentence(rangeWords, totals)}
        </h1>
        {error && <p className="mm-sub">{error}</p>}
        {data?.balanceCents !== null && data?.balanceCents !== undefined && (
          <p className="mm-sub">
            Your balance now is {dollars(data.balanceCents)}. Kalshi's fees{" "}
            {rangeWords}: {dollars(totals.feesCents)}.
          </p>
        )}
        <div className="mm-range" role="group" aria-label="Time range">
          {HISTORY_RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              className="mm-range-button"
              aria-pressed={r.key === range}
              onClick={() => setRange(r.key)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </section>

      <section
        aria-label="Profit or loss by day"
        className="mm-card mm-chart-card"
      >
        <div className="mm-price-row">
          <h2 className="mm-h2">Profit or loss by day</h2>
          {picked && (
            <button
              type="button"
              className="mm-strip-link"
              onClick={() => setPicked(null)}
            >
              Show every day
            </button>
          )}
        </div>
        <DayBars days={days} now={now} picked={picked} pick={setPicked} />
        <p className="mm-small">Tap a day to see only its trades.</p>
      </section>

      <section aria-label="Every trade" className="mm-card mm-trades">
        <h2 className="mm-h2">Every trade, newest first</h2>
        {ordered.length === 0 && (
          <p className="mm-sub">
            {loading ? "Loading…" : `No trades finished ${rangeWords}.`}
          </p>
        )}
        {ordered.map(([date, list]) => {
          const day = days.find((d) => d.date === date);
          return (
            <div key={date} className="mm-history-day">
              <h3 className="mm-history-day-title">
                {dayLabel(date, now)}
                {day && (
                  <span className={day.profitCents >= 0 ? "win" : "lose"}>
                    {" "}
                    {day.profitCents >= 0 ? "▲" : "▼"} {signed(day.profitCents)}{" "}
                    · {day.wins} won, {day.losses} lost
                  </span>
                )}
              </h3>
              {list.map(({ t, line }) => (
                <article key={line.key} className="mm-trade">
                  <span className="mm-muted">
                    {line.time}
                    <TierTag trade={t} />
                  </span>
                  <p>{line.sentence}</p>
                  <span
                    className={`mm-trade-result ${line.profitCents === null ? "" : line.profitCents >= 0 ? "win" : "lose"}`}
                  >
                    {line.profitCents !== null ? signed(line.profitCents) : "—"}
                  </span>
                </article>
              ))}
            </div>
          );
        })}
      </section>

      <p className="mm-small">
        Days and times are in your Mac's time zone (
        {localZone().replace(/_/g, " ")}). Every number comes from Kalshi's own
        fills and settlements, fees included, so the total matches your Kalshi
        balance.
      </p>
    </div>
  );
}

/** "today at 4:27 AM", "yesterday at 9:05 PM" or "Nov 24 at 6:00 AM". */
function sinceWords(unix: number, now: number): string {
  const time = new Date(unix * 1000).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  const date = localDate(unix);
  const day =
    date === localDate(now)
      ? "today"
      : date === localDate(now - 86_400)
        ? "yesterday"
        : new Date(unix * 1000).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          });
  return `${day} at ${time}`;
}

/** The trade's confidence tier, as a chip and a word. */
function TierTag({ trade }: { trade: TieredTrade }) {
  const tier = tierOf(trade);
  if (tier === "none") return null;
  const name = [...TIERS, ADDON, UNMARKED].find((x) => x.key === tier)?.short;
  return (
    <span className="db-tier-name mm-trade-tier">
      <span className={`db-chip ${tier}`} aria-hidden="true" />
      {name}
    </span>
  );
}

/** One bar per day, oldest on the left: green above the line for a profit, red below for a loss. */
function DayBars({
  days,
  now,
  picked,
  pick,
}: {
  days: HistoryDay[];
  now: number;
  picked: string | null;
  pick: (d: string) => void;
}) {
  if (days.length === 0)
    return <p className="mm-chart-empty">No finished trades in this range.</p>;
  const ordered = [...days].sort((a, b) => (a.date < b.date ? -1 : 1));
  const biggest = Math.max(1, ...ordered.map((d) => Math.abs(d.profitCents)));
  return (
    <div className="mm-bars" role="list">
      {ordered.map((d) => {
        const up = d.profitCents >= 0;
        const height = `${Math.max(4, (Math.abs(d.profitCents) / biggest) * 100)}%`;
        const label = `${dayLabel(d.date, now)}: ${up ? "made" : "lost"} ${dollars(Math.abs(d.profitCents))}, ${d.wins} won, ${d.losses} lost`;
        return (
          <button
            key={d.date}
            type="button"
            role="listitem"
            className={`mm-bar-day${picked === d.date ? " picked" : ""}`}
            aria-label={label}
            aria-pressed={picked === d.date}
            onClick={() => pick(d.date)}
          >
            <span className={`mm-bar-amount ${up ? "win" : "lose"}`}>
              {up ? "▲" : "▼"} {signed(d.profitCents)}
            </span>
            <span className="mm-bar-track">
              <span className="mm-bar-half up">
                {up && <span className={`mm-bar win`} style={{ height }} />}
              </span>
              <span className="mm-bar-half down">
                {!up && <span className={`mm-bar lose`} style={{ height }} />}
              </span>
            </span>
            <span className="mm-bar-date">
              {dayLabel(d.date, now).replace(/^(\w+), /, "")}
            </span>
          </button>
        );
      })}
    </div>
  );
}
