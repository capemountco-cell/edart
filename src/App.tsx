import { useState } from "react";

import { ConfirmBuy } from "./components/ConfirmBuy";
import { Header, isIphoneTool } from "./components/Header";
import { demoParam } from "./lib/demo";
import { nativeAvailable } from "./lib/native";
import { useEdart, useNarrow } from "./lib/useEdart";
import { Connectors } from "./screens/Connectors";
import { Dashboard } from "./screens/Dashboard";
import { Control, StatusPill } from "./screens/Control";
import { Now } from "./screens/Now";
import { History } from "./screens/History";
import { Phones } from "./screens/Phones";
import { Preferences } from "./screens/Preferences";
import { Setup } from "./screens/Setup";
import { Today } from "./screens/Today";
import { Trading } from "./screens/Trading";

/**
 * The screens. "dashboard" is home: what the bot did, by confidence tier.
 * The next five are trading ("history" is the old
 * table, now every trade by day from Kalshi; "trading" is Limits, reached from Settings,
 * "preferences" is Settings); the rest are the iPhone tools.
 */
export type Route =
  | "dashboard"
  | "now"
  | "today"
  | "history"
  | "trading"
  | "preferences"
  | "control"
  | "phones"
  | "setup"
  | "connectors"
  | "rails";

const ROUTES: Route[] = [
  "dashboard",
  "now",
  "today",
  "history",
  "trading",
  "preferences",
  "control",
  "phones",
  "setup",
  "connectors",
  "rails",
];

const isRoute = (value: string | null): value is Route =>
  ROUTES.includes(value as Route);

/** At or below this width the iPhone's Control screen gets its compact layout. */
const NARROW_PX = 700;

export function App() {
  const app = useEdart();
  const narrow = useNarrow(NARROW_PX);
  const [route, setRoute] = useState<Route>(() => {
    const asked = app.demo ? demoParam("screen") : null;
    // Older demo names still work.
    const named =
      asked === "watching" || asked === "live" || asked === "signals"
        ? "now"
        : asked === "performance"
          ? "history"
          : asked;
    return isRoute(named) ? named : "dashboard";
  });

  return (
    <div className="app">
      <Header
        app={app}
        route={route}
        go={setRoute}
        toolsStatus={narrow ? <StatusPill app={app} name /> : null}
      />

      <main
        className={`main ${isIphoneTool(route) ? "" : route === "dashboard" || route === "now" || route === "today" ? "mm-main" : "t-main"}`}
      >
        {!nativeAvailable() && !app.demo && (
          <p className="banner" role="status">
            This is the app’s page in a browser, so nothing is connected. Open
            the Monemetrics app, or add ?demo to the address to see sample data.
          </p>
        )}
        {app.loadError && (
          <p className="banner error" role="alert">
            {app.loadError}
          </p>
        )}
        {route === "dashboard" && <Dashboard app={app} />}
        {route === "now" && <Now app={app} go={setRoute} />}
        {route === "today" && <Today app={app} go={setRoute} />}
        {route === "history" && <History app={app} />}
        {route === "trading" && (
          <Trading app={app} go={setRoute} part="limits" />
        )}
        {route === "preferences" && <Preferences app={app} go={setRoute} />}
        {route === "control" && (
          <Control app={app} narrow={narrow} go={setRoute} />
        )}
        {route === "phones" && <Phones app={app} go={setRoute} />}
        {route === "setup" && <Setup app={app} go={setRoute} />}
        {route === "connectors" && <Connectors />}
        {route === "rails" && <Trading app={app} go={setRoute} part="rails" />}
      </main>

      {app.trading?.pending && (
        <ConfirmBuy
          pending={app.trading.pending}
          onAnswer={(approve) => void app.answerBuy(approve)}
        />
      )}
    </div>
  );
}
