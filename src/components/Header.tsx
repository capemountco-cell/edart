import { useState, type ReactNode } from "react";

import type { Route } from "../App";
import { dollars } from "../lib/trade";
import { errorText, type Edart } from "../lib/useEdart";
import { Num } from "./motion";
import { Result } from "./trade";

/** The screens a trader uses, in the order they are used. */
const PRIMARY: { route: Route; label: string }[] = [
  { route: "live", label: "Live" },
  { route: "signals", label: "Signals" },
  { route: "performance", label: "Performance" },
  { route: "trading", label: "Limits" },
  { route: "preferences", label: "Settings" },
];

/** The older iPhone screens, kept behind one entry. */
export const IPHONE_TOOLS: { route: Route; label: string }[] = [
  { route: "control", label: "Control" },
  { route: "phones", label: "Phones" },
  { route: "setup", label: "Permissions" },
  { route: "connectors", label: "Connectors" },
  { route: "rails", label: "Trading rails" },
];

export const isIphoneTool = (route: Route) =>
  IPHONE_TOOLS.some((item) => item.route === route);

/**
 * The bar across the top of every screen: where you are, what the account
 * is worth, how today went, whether Edart is trading, and the one button
 * that starts or stops it. Its numbers keep their width as they change.
 */
export function Header({
  app,
  route,
  go,
  toolsStatus,
}: {
  app: Edart;
  route: Route;
  go: (route: Route) => void;
  /** Shown at the end of the iPhone tools' row. */
  toolsStatus?: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const trade = app.trade;
  const apiRunning = trade?.running ?? false;
  const running = apiRunning || app.agent.running;
  const stopping = app.agent.stopping;

  const status = stopping
    ? "Stopping…"
    : apiRunning
      ? trade?.problem
        ? "Reconnecting…"
        : "Trading · Kalshi API"
      : app.agent.running
        ? "iPhone agent running"
        : "Stopped";

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      if (running) await app.stop();
      else await app.startApi();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const balance = trade?.market?.balanceCents ?? lastBalance(trade?.balances);
  const tools = isIphoneTool(route);

  return (
    <>
      <header className="t-header">
        <span className="wordmark small">EDART</span>
        <nav aria-label="Main" className="t-nav">
          {PRIMARY.map((item) => (
            <button
              key={item.route}
              type="button"
              className="t-nav-link"
              aria-current={route === item.route ? "page" : undefined}
              onClick={() => go(item.route)}
            >
              {item.label}
            </button>
          ))}
          <span className="t-nav-gap" aria-hidden="true" />
          <button
            type="button"
            className="t-nav-link minor"
            aria-current={tools ? "page" : undefined}
            onClick={() => go("control")}
          >
            iPhone tools
          </button>
        </nav>
        <div className="t-header-right">
          <div className="t-figure">
            <span className="stat-label">Cash balance</span>
            <span className="t-figure-value">
              <Num value={balance} format={dollars} />
            </span>
          </div>
          <div
            className="t-figure"
            title="Closed trades today: what was sold minus what it cost, before fees"
          >
            <span className="stat-label">Profit today</span>
            <span className="t-figure-value">
              <Result
                cents={
                  trade && trade.summary.closed > 0
                    ? trade.summary.realizedCents
                    : null
                }
              />
            </span>
          </div>
          <span
            className={`t-status ${running ? "on" : ""}`}
            role="status"
            title={trade?.problem ?? undefined}
          >
            <span className="t-status-dot" aria-hidden="true" />
            {status}
          </span>
          <button
            type="button"
            className={`t-run ${running ? "stop" : "start"}`}
            disabled={busy || stopping}
            onClick={() => void toggle()}
          >
            {running ? "Stop" : "Start API trading"}
          </button>
        </div>
      </header>
      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}
      {tools && (
        <nav aria-label="iPhone tools" className="t-subnav">
          {IPHONE_TOOLS.map((item) => (
            <button
              key={item.route}
              type="button"
              className="t-nav-link"
              aria-current={route === item.route ? "page" : undefined}
              onClick={() => go(item.route)}
            >
              {item.label}
            </button>
          ))}
          {toolsStatus && <span className="t-subnav-end">{toolsStatus}</span>}
        </nav>
      )}
    </>
  );
}

function lastBalance(balances: { cents: number }[] | undefined): number | null {
  return balances && balances.length > 0
    ? balances[balances.length - 1]!.cents
    : null;
}
