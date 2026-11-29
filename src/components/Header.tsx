import { useEffect, useState, type ReactNode } from "react";

import type { Route } from "../App";
import { getAwake, nativeAvailable, type AwakeMode } from "../lib/native";
import type { Edart } from "../lib/useEdart";

/** The screens a trader uses, in the order they are used. */
const PRIMARY: { route: Route; label: string }[] = [
  { route: "dashboard", label: "Dashboard" },
  { route: "now", label: "Now" },
  { route: "history", label: "History" },
];

/** Behind the "···" button: settings first, then the iPhone tools. */
const MORE: { route: Route; label: string }[] = [
  { route: "preferences", label: "Settings" },
  { route: "trading", label: "Limits" },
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
 * Monemetrics is watching. The Mac never trades: the trading service
 * does, on its own. The money lives on the screens themselves.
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
  const awake = useAwakeMode(app.demo);
  // The Mac never trades: the trading service does, on its own.
  const status = "Watching · the server trades";
  const awakeText =
    awake === null || awake === "off"
      ? null
      : awake === "lidClosed"
        ? "Mac kept awake, even with the lid shut"
        : "Mac kept awake";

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
              aria-current={route === item.route ? "page" : undefined}
              onClick={() => go(item.route)}
            >
              {item.label}
            </button>
          ))}
          <MoreMenu route={route} go={go} />
        </nav>
        <span className="mm-header-gap" aria-hidden="true" />
        <span
          className="mm-status"
          role="status"
        >
          <span className="mm-dot on" aria-hidden="true" />
          <span>
            <strong>{status}</strong>
            {awakeText ? ` · ${awakeText}` : ""}
          </span>
        </span>
      </header>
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

/**
 * The "···" button: Settings and Limits, then the iPhone tools, in a menu
 * that closes on a pick, a click elsewhere or Escape.
 */
function MoreMenu({ route, go }: { route: Route; go: (route: Route) => void }) {
  const [open, setOpen] = useState(false);
  const here = [...MORE, ...IPHONE_TOOLS].some((item) => item.route === route);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (
        event instanceof MouseEvent &&
        (event.target as Element | null)?.closest?.(".mm-more")
      )
        return;
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const pick = (to: Route) => {
    setOpen(false);
    go(to);
  };
  return (
    <div className="mm-more">
      <button
        type="button"
        className="mm-nav-link mm-more-button"
        aria-label="More: Settings and iPhone tools"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-current={here ? "page" : undefined}
        onClick={() => setOpen((was) => !was)}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="4" cy="10" r="1.8" fill="currentColor" />
          <circle cx="10" cy="10" r="1.8" fill="currentColor" />
          <circle cx="16" cy="10" r="1.8" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="mm-more-menu" role="menu">
          {MORE.map((item) => (
            <button
              key={item.route}
              type="button"
              role="menuitem"
              className="mm-more-item strong"
              aria-current={route === item.route ? "page" : undefined}
              onClick={() => pick(item.route)}
            >
              {item.label}
            </button>
          ))}
          <div className="mm-more-rule" aria-hidden="true" />
          <span className="mm-more-heading">iPhone tools</span>
          {IPHONE_TOOLS.map((item) => (
            <button
              key={item.route}
              type="button"
              role="menuitem"
              className="mm-more-item"
              aria-current={route === item.route ? "page" : undefined}
              onClick={() => pick(item.route)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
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
