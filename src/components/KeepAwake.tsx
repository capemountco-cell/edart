import { useEffect, useState } from "react";

import { Switch } from "./Switch";
import {
  getAwake,
  nativeAvailable,
  setAwake,
  setStartAtLogin,
  type AwakeMode,
  type AwakeView,
} from "../lib/native";
import { errorText } from "../lib/useEdart";

const MODES: { mode: AwakeMode; label: string; note: string }[] = [
  {
    mode: "system",
    label: "Keep System Awake",
    note: "The Mac stays awake; the screen may turn off.",
  },
  {
    mode: "systemDisplay",
    label: "Keep System + Display Awake",
    note: "The Mac and the screen stay on.",
  },
  {
    mode: "lidClosed",
    label: "Keep Awake with Lid Closed",
    note: "Trades with the lid shut. Asks for your Mac’s password to turn on and off.",
  },
  {
    mode: "off",
    label: "Turn Off - Allow Sleep",
    note: "Normal sleep. Trading stops while the Mac sleeps.",
  },
];

/** Keep the Mac awake so trading never stops, and open Monemetrics at login. */
export function KeepAwake({ demo }: { demo: boolean }) {
  const [view, setView] = useState<AwakeView | null>(
    demo
      ? {
          mode: "system",
          status: "Status: On - Keep System Awake",
          startAtLogin: true,
        }
      : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (demo || !nativeAvailable()) return;
    getAwake()
      .then(setView)
      .catch((cause) => setError(errorText(cause)));
  }, [demo]);

  const choose = async (mode: AwakeMode) => {
    setBusy(true);
    setError(null);
    try {
      if (demo) setView((v) => (v ? { ...v, mode } : v));
      else setView(await setAwake(mode));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const login = async (on: boolean) => {
    setError(null);
    try {
      if (demo) setView((v) => (v ? { ...v, startAtLogin: on } : v));
      else setView(await setStartAtLogin(on));
    } catch (cause) {
      setError(errorText(cause));
    }
  };

  return (
    <section className="group" aria-labelledby="awake-title">
      <h2 id="awake-title" className="eyebrow">
        Keep your Mac awake
      </h2>
      <div className="card list">
        <div className="list-row wrap">
          <div className="row-text">
            <strong>{view?.status ?? "Status: —"}</strong>
            <span>
              Monemetrics trades only while the Mac is awake. The same choices
              are in Monemetrics’s menu bar item, next to today’s profit.
            </span>
          </div>
        </div>
        {MODES.map((m) => (
          <div className="list-row wrap" key={m.mode}>
            <div className="row-text">
              <strong>{m.label}</strong>
              <span>{m.note}</span>
            </div>
            <div className="row-controls end">
              <button
                type="button"
                className={
                  view?.mode === m.mode ? "primary small" : "secondary small"
                }
                aria-pressed={view?.mode === m.mode}
                disabled={busy || view === null}
                onClick={() => void choose(m.mode)}
              >
                {view?.mode === m.mode ? "On" : "Use"}
              </button>
            </div>
          </div>
        ))}
        <div className="list-row wrap">
          <div className="row-text">
            <strong>Start at Login</strong>
            <span>
              Open Monemetrics when you log in, so trading starts by itself.
            </span>
          </div>
          <Switch
            on={view?.startAtLogin ?? false}
            label="Start at Login"
            disabled={view === null}
            onChange={(on) => void login(on)}
          />
        </div>
      </div>
      {error && (
        <p className="fine error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
