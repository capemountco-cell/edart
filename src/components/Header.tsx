import { useEffect, useState, type ReactNode } from "react";

import type { Route } from "../App";
import { getAwake, nativeAvailable, type AwakeMode } from "../lib/native";
import { errorText, type Edart } from "../lib/useEdart";

/** The screens a trader uses, in the order they are used. */
const PRIMARY: { route: Route; label: string }[] = [
  { route: "dashboard", label: "Dashboard" },
  { route: "now", label: "Now" },
  { route: "history", label: "History" },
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
 * The bar across the top of every screen: the name, where you are, whether
 * Monemetrics is trading on its own, and the one button that pauses or
 * starts it. The money lives on the screens themselves.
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
  const awake = useAwakeMode(app.demo);
  const trade = app.trade;
  const apiRunning = trade?.running ?? false;
  const running = apiRunning || app.agent.running;
  const stopping = app.agent.stopping;

  const status = stopping
    ? "Pausing…"
    : apiRunning
      ? trade?.problem
        ? "Reconnecting…"
        : "Trading on its own"
      : app.agent.running
        ? "iPhone agent running"
        : "Paused";
  const awakeText =
    awake === null || awake === "off"
      ? null
      : awake === "lidClosed"
        ? "Mac kept awake, even with the lid shut"
        : "Mac kept awake";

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

  const tools = isIphoneTool(route);

  return (
    <>
      <header className="mm-header">
        <span className="mm-wordmark">MONEMETRICS</span>
        <nav aria-label="Main" className="mm-nav">
          {PRIMARY.map((item) => (
            <button
              key={item.route}
              type="button"
              className="mm-nav-link"
              aria-current={
                route === item.route ||
                (item.route === "preferences" && route === "trading")
                  ? "page"
                  : undefined
              }
              onClick={() => go(item.route)}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            className="mm-nav-link minor"
            aria-current={tools ? "page" : undefined}
            onClick={() => go("control")}
          >
            iPhone tools
          </button>
        </nav>
        <span className="mm-header-gap" aria-hidden="true" />
        <span
          className="mm-status"
          role="status"
          title={trade?.problem ?? undefined}
        >
          <span
            className={`mm-dot ${apiRunning ? (trade?.problem ? "trouble" : "on") : ""}`}
            aria-hidden="true"
          />
          <span>
            <strong>{status}</strong>
            {awakeText ? ` · ${awakeText}` : ""}
          </span>
        </span>
        <button
          type="button"
          className={`mm-run ${running ? "stop" : "start"}`}
          disabled={busy || stopping}
          onClick={() => void toggle()}
        >
          {running ? "Pause" : "Start"}
        </button>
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

/** The keep-awake mode, looked at every 15 seconds. */
function useAwakeMode(demo: boolean): AwakeMode | null {
  const [mode, setMode] = useState<AwakeMode | null>(demo ? "system" : null);
  useEffect(() => {
    if (demo || !nativeAvailable()) return;
    let live = true;
    const read = () =>
      void getAwake()
        .then((v) => live && setMode(v.mode))
        .catch(() => {});
    read();
    const timer = window.setInterval(read, 15000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [demo]);
  return mode;
}
