import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { windowLabel } from "./lib/native";
import { MenuPanel } from "./screens/MenuPanel";
import "./styles.css";
import "./trader.css";
import "./mm.css";

const root = document.getElementById("root");
if (!root) throw new Error("No #root element in index.html.");

createRoot(root).render(
  <StrictMode>
    {/* The menu bar panel's window draws the panel instead of the app. */}
    {windowLabel() === "panel" ? <MenuPanel /> : <App />}
  </StrictMode>,
);
