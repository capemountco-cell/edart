import { useEffect, useMemo, useState } from "react";

import "../dashboard.css";

import {
  ADDON,
  ALL_TIERS,
  buckets,
  countTotal,
  midnight,
  percent,
  RANGES,
  scale,
  tierOf,
  tierTable,
  tierWords,
  TIERS,
  todaysTrades,
  tradeTime,
  UNMARKED,
  zero,
  type RangeKey,
  type Tier,
  type TieredTrade,
} from "../lib/dashboard";
import { demoDashboardTrades } from "../lib/demo";
import { loadHistory } from "../lib/native";
import { positionMoney, setupSince, signed, sinceWords } from "../lib/plain";
import { dollars } from "../lib/trade";
import { errorText, type Edart } from "../lib/useEdart";

/** The Mac's own time zone, so days and times are the user's. */
const localZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles";

/** How often the trades are asked for again. */
const REFRESH_MS = 60_000;
/** The chart's height in px. */
const CHART_H = 240;

/**
 * Dashboard: trading runs on its own, so this screen only shows what it
 * did. Trades today by confidence tier, a chart of trades by tier over an
 * hour, day, week or month, each tier's results, and the latest trades.
 * Nothing here trades: the trading service does, on its own.
 */
export function Dashboard({ app }: { app: Edart }) {
  const [range, setRange] = useState<RangeKey>("day");
  const [sizeKey, setSizeKey] = useState("15m");
  const spec = RANGES.find((r) => r.key === range)!;
  const { trades, since, error, loading } = useTrades(app, spec.fetchDays);
  const now = app.now;

  const today = useMemo(() => todaysTrades(trades, now), [trades, now]);
  const todayTable = tierTable(today);
  const todayTotal = today.length;
  const todayWins = today.filter((t) => (t.profitCents ?? 0) > 0).length;
  const todayProfit = today.reduce((s, t) => s + (t.profitCents ?? 0), 0);
  const anyMarked = trades.some((t) => tierOf(t) !== "none");
  // Add-on test trades get their own colour, only when there are some.
  const anyAddon = trades.some((t) => tierOf(t) === "addon");
  const lastAt = trades.reduce<number | null>((m, t) => {
    const at = tradeTime(t);
    return at !== null && (m === null || at > m) ? at : m;
  }, null);

  const bars = useMemo(
    () => buckets(trades, range, sizeKey, now),
    // A new minute is enough to move the bars along.
    [trades, range, sizeKey, Math.floor(now / 60)],
  );
  const inRange = bars.reduce(
    (s, b) => {
      for (const k of ALL_TIERS) s[k] += b.counts[k];
      return s;
    },
    zero(),
  );
  const rangeTrades = useMemo(() => {
    const first = bars[0];
    const last = bars[bars.length - 1];
    if (!first || !last) return [];
    const from = first.start;
    const to = last.end;
    return trades.filter((t) => {
      const at = tradeTime(t);
      return at !== null && at >= from && at < to;
    });
  }, [trades, bars]);
  const rangeTable = tierTable(rangeTrades);
  const rangeTotal = countTotal(inRange);
  const { top, ticks } = scale(Math.max(0, ...bars.map((b) => countTotal(b.counts))));
  const tiersShown = anyMarked ? (anyAddon ? [...TIERS, ADDON] : TIERS) : [];
  const showUnmarked = inRange.none > 0 || todayTable.none.count > 0;

  const pickRange = (key: RangeKey) => {
    setRange(key);
    setSizeKey(RANGES.find((r) => r.key === key)?.sizes[0]?.key ?? "");
  };

  return (
    <div className="mm-page db-page">
      <SellAll app={app} />

      <section aria-label="Today" className="mm-card db-today">
        <div className="db-today-top">
          <div className="db-today-count">
            <span className="db-label">Trades today</span>
            <span className="db-big">{todayTotal}</span>
            <span className="db-note">
              {since > midnight(now) ? `since this setup started at ${clock(since)}` : "since midnight"}
              {todayTotal > 0 ? ` · won ${todayWins} of ${todayTotal}` : ""}
            </span>
          </div>
          <div
            className="db-tiers"
            style={{ "--db-n": (anyMarked ? tiersShown : [UNMARKED]).length } as React.CSSProperties}
          >
            {(anyMarked ? tiersShown : [UNMARKED]).map((t) => {
              const row = todayTable[t.key];
              return (
                <div key={t.key} className="db-tier-box">
                  <span className="db-tier-name" title={t.name}>
                    <span className={`db-chip ${t.key}`} aria-hidden="true" />
                    {t.short}
                  </span>
                  <span className="db-mid">{row.count}</span>
                  <span className="db-note">
                    {percent(row.count, todayTotal)} of today
                    <br />
                    won {percent(row.wins, row.count)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        <div
          className="db-split"
          role="img"
          aria-label={`Trades today: ${tierWords({
            high: todayTable.high.count,
            medium: todayTable.medium.count,
            low: todayTable.low.count,
            addon: todayTable.addon.count,
            none: todayTable.none.count,
          })}`}
        >
          {[...tiersShown, ...(showUnmarked || !anyMarked ? [UNMARKED] : [])].map((t) =>
            todayTable[t.key].count > 0 ? (
              <span
                key={t.key}
                className={`db-seg ${t.key}`}
                style={{ flexGrow: todayTable[t.key].count }}
              />
            ) : null,
          )}
        </div>
        <div className="db-today-foot">
          <span>
            Net today{" "}
            <strong className={todayProfit >= 0 ? "db-win" : "db-lose"}>
              {todayTotal ? signed(todayProfit) : "$0.00"}
            </strong>{" "}
            after fees
          </span>
          <span>
            {lastAt !== null ? `Last trade ${clock(lastAt)}` : "No trades yet"}
          </span>
        </div>
        {!anyMarked && trades.length > 0 && (
          <p className="db-note">
            The confidence tiers show here once the trading service marks each
            trade with one.
          </p>
        )}
      </section>

      <section aria-label="Trend" className="mm-card db-trend">
        <div className="db-trend-top">
          <div>
            <h2 className="db-h2">Trades by confidence</h2>
            <span className="db-note">
              {spec.caption} · {rangeTotal} {rangeTotal === 1 ? "trade" : "trades"}
              {loading ? " · updating…" : ""}
              <br />
              Counting from when this setup started, {sinceWords(since, now)}
            </span>
          </div>
          <div className="db-controls">
            <div role="tablist" aria-label="Time range" className="db-tabs">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  role="tab"
                  aria-selected={r.key === range}
                  className="db-tab"
                  onClick={() => pickRange(r.key)}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <div aria-label="Bar size" className="db-sizes">
              {spec.sizes.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={s.key === sizeKey}
                  className="db-size"
                  onClick={() => setSizeKey(s.key)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="db-legend">
          {tiersShown.map((t) => (
            <span key={t.key}>
              <span className={`db-chip ${t.key}`} aria-hidden="true" />
              {t.short} <strong>{inRange[t.key]}</strong>
            </span>
          ))}
          {(showUnmarked || !anyMarked) && (
            <span>
              <span className="db-chip none" aria-hidden="true" />
              {UNMARKED.short} <strong>{inRange.none}</strong>
            </span>
          )}
        </div>

        {error && (
          <p className="banner error" role="alert">
            {error}
          </p>
        )}

        <div className="db-chart">
          <div className="db-axis" aria-hidden="true">
            {ticks.map((v) => (
              <span key={v} style={{ bottom: (v / top) * CHART_H - 8 }}>
                {v}
              </span>
            ))}
          </div>
          <div className="db-plot">
            <div className="db-area" style={{ height: CHART_H }}>
              {ticks.map((v) => (
                <div
                  key={v}
                  className={`db-grid ${v === 0 ? "base" : ""}`}
                  style={{ bottom: (v / top) * CHART_H }}
                />
              ))}
              <div className="db-bars" style={{ gap: barGap(bars.length) }}>
                {bars.map((b) => (
                  <div
                    key={b.start}
                    className="db-bar"
                    title={b.tip}
                    aria-label={b.tip}
                    role="img"
                  >
                    {b.future ? (
                      <span className="db-seg-v future" />
                    ) : (
                      (["none", "low", "addon", "medium", "high"] as Tier[])
                        .filter((k) => k !== "none" || b.counts.none > 0)
                        .map((k) =>
                          b.counts[k] > 0 ? (
                            <span
                              key={k}
                              className={`db-seg-v ${k}`}
                              style={{
                                height: Math.max(2, (b.counts[k] / top) * CHART_H - 1),
                              }}
                            />
                          ) : null,
                        )
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="db-labels" style={{ gap: barGap(bars.length) }} aria-hidden="true">
              {bars.map((b) => (
                <div key={b.start}>
                  <span>{b.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <span className="db-note small">
          Hover a bar for its exact counts. The faint marks at the end are still to come.
        </span>
      </section>

      {anyMarked && (
        <section
          aria-label="By confidence"
          className="db-cards"
          style={{ "--db-n": tiersShown.length } as React.CSSProperties}
        >
          {tiersShown.map((t) => {
            const row = rangeTable[t.key];
            return (
              <div key={t.key} className="mm-card db-card">
                <div className="db-card-top">
                  <span className="db-tier-name strong">
                    <span className={`db-chip ${t.key}`} aria-hidden="true" />
                    {t.name}
                  </span>
                  <span className="db-note small">
                    {percent(row.count, rangeTotal)} of {spec.caption.toLowerCase()}
                  </span>
                </div>
                <div className="db-card-figs">
                  <Fig label="Trades" value={String(row.count)} />
                  <Fig label="Won" value={percent(row.wins, row.count)} />
                  <Fig
                    label="Net"
                    value={signed(row.profitCents)}
                    tone={row.profitCents >= 0 ? "db-win" : "db-lose"}
                  />
                </div>
                <div className="db-winbar" aria-hidden="true">
                  <span
                    className={t.key}
                    style={{ width: `${row.count ? (row.wins / row.count) * 100 : 0}%` }}
                  />
                </div>
                <span className="db-note small">
                  Won {row.wins} of {row.count}
                </span>
              </div>
            );
          })}
        </section>
      )}

      <Latest trades={trades} />
    </div>
  );
}

const clock = (unix: number) =>
  new Date(unix * 1000).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

/** Thinner gaps when there are many bars. */
const barGap = (n: number) => (n > 60 ? 1 : n > 30 ? 2 : n > 12 ? 4 : 10);

function Fig({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="db-fig">
      <span className="db-note small">{label}</span>
      <span className={`db-fig-value ${tone ?? ""}`}>{value}</span>
    </div>
  );
}

/** The last five trades, newest first. */
function Latest({ trades }: { trades: TieredTrade[] }) {
  const rows = [...trades]
    .map((t) => ({ t, at: tradeTime(t) }))
    .filter((r): r is { t: TieredTrade; at: number } => r.at !== null)
    .sort((a, b) => b.at - a.at)
    .slice(0, 5);
  if (rows.length === 0) return null;
  return (
    <section aria-label="Latest trades" className="mm-card db-latest">
      <h2 className="db-h2">Latest trades</h2>
      <div className="db-table-wrap">
        <table className="db-table">
          <tbody>
            {rows.map(({ t, at }, i) => {
              const tier = tierOf(t);
              const name = [...TIERS, ADDON, UNMARKED].find((x) => x.key === tier)?.short ?? "";
              const p = t.profitCents ?? 0;
              return (
                <tr key={`${t.ticker}-${at}-${i}`}>
                  <td className="db-muted">{clock(at)}</td>
                  <td className="db-coin">{t.coin ?? "—"}</td>
                  <td>{t.side === "down" ? "Down" : "Up"}</td>
                  <td>
                    <span className="db-tier-name">
                      <span className={`db-chip ${tier}`} aria-hidden="true" />
                      {name}
                    </span>
                  </td>
                  <td className={`db-result ${p > 0 ? "db-win" : p < 0 ? "db-lose" : ""}`}>
                    {p > 0 ? `▲ ${signed(p)} won` : p < 0 ? `▼ ${signed(p)} lost` : "Even"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** What is held now, while the app knows (no Sell: the Mac never trades). */
function SellAll({ app }: { app: Edart }) {
  const money = positionMoney(app.trade?.market ?? null);
  if (!money) return null;
  return (
    <section aria-label="Holding now" className="mm-card db-holding">
      <span>
        Holding <strong>{money.coin}</strong> {money.side === "up" ? "Up" : "Down"}
        {money.worthCents !== null ? ` · worth ${dollars(money.worthCents)} now` : ""}
      </span>
      <span className="db-note">The trading service decides when to sell.</span>
    </section>
  );
}

/**
 * The backend's closed trades since the current setup began (at most
 * `days` days back), asked for again every minute and whenever today's
 * trade count moves. Sample trades with ?demo.
 */
function useTrades(app: Edart, days: number) {
  const [all, setAll] = useState<TieredTrade[]>([]);
  const [setup, setSetup] = useState<{ since: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const todayCount = app.trade?.market?.today?.trades?.length ?? null;
  // Sample trades up to the demo's own clock, made once.
  const [demoStart] = useState(app.now);
  const demoTrades = useMemo(
    () => (app.demo ? demoDashboardTrades(demoStart) : null),
    [app.demo, demoStart],
  );

  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (demoTrades) {
      setAll(demoTrades);
      return;
    }
    let live = true;
    setLoading(true);
    loadHistory(days, localZone())
      .then((answer) => {
        if (!live) return;
        setAll((answer.trades ?? []) as TieredTrade[]);
        setSetup(answer.setup ?? null);
        setError(null);
      })
      .catch((cause) => live && setError(errorText(cause)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [demoTrades, days, tick, todayCount]);

  // Only the current setup counts: trades from before it would skew
  // every figure (local midnight when the backend doesn't say).
  const since = setupSince(setup, app.now);
  const trades = useMemo(
    () =>
      all.filter((t) => {
        const at = tradeTime(t);
        return at !== null && at >= since;
      }),
    [all, since],
  );
  return { trades, since, error, loading };
}
