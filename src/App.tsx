import { useState } from "react";

import { ConfirmBuy } from "./components/ConfirmBuy";
import { Header, isIphoneTool } from "./components/Header";
import { demoParam } from "./lib/demo";
import { nativeAvailable } from "./lib/native";
import { useEdart, useNarrow } from "./lib/useEdart";
import { Connectors } from "./screens/Connectors";
import { Control, StatusPill } from "./screens/Control";
import { Live } from "./screens/Live";
import { Performance } from "./screens/Performance";
import { Phones } from "./screens/Phones";
import { Preferences } from "./screens/Preferences";
import { Setup } from "./screens/Setup";
import { Signals } from "./screens/Signals";
import { Trading } from "./screens/Trading";

/**
 * The screens. The first five are the trading terminal ("trading" is
 * Limits, "preferences" is Settings); the rest are the iPhone tools.
 */
export type Route =
  | "live"
  | "signals"
  | "performance"
  | "trading"
  | "preferences"
  | "control"
  | "phones"
  | "setup"
  | "connectors"
  | "rails";

const ROUTES: Route[] = [
  "live",
  "signals",
  "performance",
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
    return isRoute(asked) ? asked : "live";
  });

  return (
    <div className="app">
      <Header
        app={app}
        route={route}
        go={setRoute}
        toolsStatus={narrow ? <StatusPill app={app} name /> : null}
      />

      <main className={`main ${isIphoneTool(route) ? "" : "t-main"}`}>
        {!nativeAvailable() && !app.demo && (
          <p className="banner" role="status">
            This is the app’s page in a browser, so nothing is connected. Open
            the Edart app, or add ?demo to the address to see sample data.
          </p>
        )}
        {app.loadError && (
          <p className="banner error" role="alert">
            {app.loadError}
          </p>
        )}
        {route === "live" && <Live app={app} go={setRoute} />}
        {route === "signals" && <Signals app={app} />}
        {route === "performance" && <Performance app={app} />}
        {route === "trading" && (
          <Trading app={app} go={setRoute} part="limits" />
        )}
        {route === "preferences" && <Preferences app={app} />}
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
