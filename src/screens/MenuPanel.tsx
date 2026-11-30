import { useEffect, useMemo, useState } from "react";

import "../dashboard.css";
import "../panel.css";
import {
  ADDON,
  buckets,
  countTotal,
  scale,
  TIERS,
  tierOf,
  tierTable,
  todaysTrades,
  tradeTime,
  UNMARKED,
  type TieredTrade,
} from "../lib/dashboard";
import { demoDashboardTrades, isDemo } from "../lib/demo";
import {
  getAwake,
  loadHistory,
  nativeAvailable,
  panelHide,
  panelOpenApp,
  panelQuit,
  setAwake,
  setStartAtLogin,
  type AwakeMode,
} from "../lib/native";
import { coinName, setupSince, signed } from "../lib/plain";
import { errorText } from "../lib/useEdart";

const localZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles";

const AWAKE: { mode: AwakeMode; label: string }[] = [
  { mode: "off", label: "Off" },
  { mode: "system", label: "System" },
  { mode: "systemDisplay", label: "Display" },
  { mode: "lidClosed", label: "Lid closed" },
];

const CHART_H = 56;

const clock = (unix: number) =>
  new Date(unix * 1000).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

/**
 * The menu bar panel: today at a glance, so the app needn't be opened.
 * Today's profit after fees, trades by confidence tier, trades each hour,
 * the last trade, then keep-awake, Start at login, Open and Quit. It shows;
 * it never trades.
 */
export function MenuPanel() {
  const demo = isDemo();
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const trades = usePanelTrades(demo, now);
  const awake = useAwake(demo);

  useEffect(() => {
    const timer = window.setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      30_000,
    );
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!nativeAvailable()) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") void panelHide();
      else if (event.metaKey && event.key.toLowerCase() === "o")
        void panelOpenApp();
      else if (event.metaKey && event.key.toLowerCase() === "q")
        void panelQuit();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const today = useMemo(() => todaysTrades(trades.list, now), [trades.list, now]);
  const table = tierTable(today);
  const total = today.length;
  const wins = today.filter((t) => (t.profitCents ?? 0) > 0).length;
  const losses = today.filter((t) => (t.profitCents ?? 0) < 0).length;
  const profit = today.reduce((s, t) => s + (t.profitCents ?? 0), 0);
  const anyAddon = today.some((t) => tierOf(t) === "addon");
  const tiers = [
    ...TIERS,
    ...(anyAddon ? [ADDON] : []),
    ...(table.none.count ? [UNMARKED] : []),
  ];
  const hours = useMemo(
    () => buckets(trades.list, "day", "1h", now),
    // The hour changes slowly; a new minute is enough.
    [trades.list, Math.floor(now / 60)],
  );
  const { top } = scale(Math.max(0, ...hours.map((h) => countTotal(h.counts))));
  const last = [...today]
    .map((t) => ({ t, at: tradeTime(t) }))
    .filter((x): x is { t: TieredTrade; at: number } => x.at !== null)
    .sort((a, b) => b.at - a.at)[0];

  return (
    <div className="mp">
      <div className="mp-top">
        <div className="mp-head">
          <span className="mp-wordmark">MONEMETRICS</span>
          <span className="mp-pill">
            <span className="mp-dot" aria-hidden="true" />
            Watching · the server trades
          </span>
        </div>

        <div className="mp-today">
          <div className="mp-col">
            <span className="mp-label">Today, after fees</span>
            <span className={`mp-big ${profit < 0 ? "lose" : "win"}`}>
              {total ? `${profit < 0 ? "▼" : "▲"} ${signed(profit)}` : "$0.00"}
            </span>
          </div>
          <div className="mp-col right">
            <span className="mp-count">
              {total} {total === 1 ? "trade" : "trades"}
            </span>
            <span className="mp-label">
              won {wins} · lost {losses}
            </span>
          </div>
        </div>

        {total > 0 && (
          <div className="mp-tiers">
            <div className="mp-split" aria-hidden="true">
              {tiers.map((t) =>
                table[t.key].count ? (
                  <span
                    key={t.key}
                    className={`db-seg ${t.key}`}
                    style={{ flexGrow: table[t.key].count }}
                  />
                ) : null,
              )}
            </div>
            <div className="mp-legend">
              {tiers.map((t) => (
                <span key={t.key}>
                  <span className={`db-chip ${t.key}`} aria-hidden="true" />
                  {t.short} <strong>{table[t.key].count}</strong>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="mp-chart">
          <span className="mp-label small">Trades each hour today</span>
          <div className="mp-bars">
            {hours.map((h) => (
              <div key={h.start} className="mp-bar" title={h.tip} aria-label={h.tip} role="img">
                {h.future ? (
                  <span className="db-seg-v future" />
                ) : (
                  (["none", "low", "addon", "medium", "high"] as const).map((k) =>
                    h.counts[k] ? (
                      <span
                        key={k}
                        className={`db-seg-v ${k}`}
                        style={{ height: Math.max(2, (h.counts[k] / top) * CHART_H - 1) }}
                      />
                    ) : null,
                  )
                )}
              </div>
            ))}
          </div>
          <div className="mp-axis" aria-hidden="true">
            <span>12 AM</span>
            <span>6 AM</span>
            <span>12 PM</span>
            <span>6 PM</span>
            <span>12 AM</span>
          </div>
        </div>

        {last ? (
          <div className="mp-last">
            <span>
              Last trade {clock(last.at)} · {coinName(last.t.coin ?? "")}{" "}
              {last.t.side === "down" ? "Down" : "Up"}
              {tierOf(last.t) !== "none" && (
                <span className="db-tier-name mp-last-tier">
                  <span className={`db-chip ${tierOf(last.t)}`} aria-hidden="true" />
                  {[...TIERS, ADDON].find((x) => x.key === tierOf(last.t))?.short}
                </span>
              )}
            </span>
            <span className={(last.t.profitCents ?? 0) >= 0 ? "win" : "lose"}>
              {(last.t.profitCents ?? 0) >= 0 ? "▲" : "▼"} {signed(last.t.profitCents ?? 0)}
            </span>
          </div>
        ) : (
          <p className="mp-label">{trades.error ?? (trades.loaded ? "No trades yet today." : "Loading…")}</p>
        )}
      </div>

      <div className="mp-rule" />

      <div className="mp-controls">
        <span className="mp-label">Keep the Mac awake</span>
        <div className="mp-seg" role="radiogroup" aria-label="Keep the Mac awake">
          {AWAKE.map((a) => (
            <button
              key={a.mode}
              type="button"
              role="radio"
              aria-checked={awake.mode === a.mode}
              disabled={awake.busy}
              onClick={() => void awake.set(a.mode)}
            >
              {a.label}
            </button>
          ))}
        </div>
        {awake.error && (
          <p className="mp-label lose" role="alert">
            {awake.error}
          </p>
        )}
        <label className="mp-check">
          <span>Start at login</span>
          <input
            type="checkbox"
            checked={awake.login}
            onChange={(e) => void awake.setLogin(e.target.checked)}
          />
        </label>
      </div>

      <div className="mp-rule" />

      <div className="mp-menu">
        <button type="button" onClick={() => void (nativeAvailable() && panelOpenApp())}>
          <span>Open Monemetrics</span>
          <span className="mp-key">⌘O</span>
        </button>
        <button type="button" onClick={() => void (nativeAvailable() && panelQuit())}>
          <span>Quit Monemetrics</span>
          <span className="mp-key">⌘Q</span>
        </button>
      </div>
    </div>
  );
}

/** Today's closed trades since the current setup began, asked for again every minute. */
function usePanelTrades(demo: boolean, now: number) {
  const [list, setList] = useState<TieredTrade[]>(() =>
    demo ? demoDashboardTrades(now) : [],
  );
  const [setup, setSetup] = useState<{ since: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(demo);
  const minute = Math.floor(now / 60);
  useEffect(() => {
    if (demo || !nativeAvailable()) return;
    let live = true;
    loadHistory(2, localZone())
      .then((answer) => {
        if (!live) return;
        setList((answer.trades ?? []) as TieredTrade[]);
        setSetup(answer.setup ?? null);
        setError(null);
      })
      .catch((cause) => live && setError(errorText(cause)))
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [demo, minute]);
  // Only the current setup counts (local midnight when not sent).
  const since = setupSince(setup, now);
  const current = useMemo(
    () =>
      list.filter((t) => {
        const at = tradeTime(t);
        return at !== null && at >= since;
      }),
    [list, since],
  );
  return { list: current, error, loaded };
}

/** Keep-awake and Start at login, read from the Mac and set on it. */
function useAwake(demo: boolean) {
  const [mode, setMode] = useState<AwakeMode>(demo ? "lidClosed" : "off");
  const [login, setLogin] = useState(demo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (demo || !nativeAvailable()) return;
    void getAwake()
      .then((v) => {
        setMode(v.mode);
        setLogin(v.startAtLogin);
      })
      .catch(() => {});
  }, [demo]);
  const set = async (next: AwakeMode) => {
    if (demo || !nativeAvailable()) return setMode(next);
    setBusy(true);
    setError(null);
    try {
      const v = await setAwake(next);
      setMode(v.mode);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };
  const changeLogin = async (on: boolean) => {
    if (demo || !nativeAvailable()) return setLogin(on);
    try {
      const v = await setStartAtLogin(on);
      setLogin(v.startAtLogin);
    } catch (cause) {
      setError(errorText(cause));
    }
  };
  return { mode, login, busy, error, set, setLogin: changeLogin };
}
