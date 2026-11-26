import { useState, type FormEvent } from "react";

import { CheckIcon } from "../components/icons";
import type { Route } from "../App";
import { KeepAwake } from "../components/KeepAwake";
import { Switch } from "../components/Switch";
import {
  setSettings,
  testSettings,
  type ConnectionTest,
  type SettingsChange,
} from "../lib/native";
import { errorText, type Edart } from "../lib/useEdart";

/** The AI token and, for testing, the address of the AI service. */
export function Preferences({
  app,
  go,
}: {
  app: Edart;
  go?: (route: Route) => void;
}) {
  const settings = app.settings;
  const [token, setToken] = useState("");
  const [address, setAddress] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<string | null>(null);
  const [busy, setBusy] = useState<
    "token" | "address" | "test" | "agent" | null
  >(null);
  const [saved, setSaved] = useState<"token" | "address" | "agent" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<ConnectionTest | null>(null);

  const save = async (
    what: "token" | "address" | "agent",
    change: SettingsChange,
  ) => {
    setBusy(what);
    setError(null);
    setSaved(null);
    setTest(null);
    try {
      if (!app.demo) app.setSettings(await setSettings(change));
      else if (settings) {
        app.setSettings({
          ...settings,
          tokenSet:
            change.token === undefined
              ? settings.tokenSet
              : change.token !== "",
          instructions: change.instructions?.trim() ?? settings.instructions,
          allowTyping: change.allowTyping ?? settings.allowTyping,
        });
      }
      setSaved(what);
      if (what === "token") setToken("");
      else if (what === "address") setAddress(null);
      else if (change.instructions !== undefined) setInstructions(null);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(null);
    }
  };

  const runTest = async () => {
    setBusy("test");
    setError(null);
    setTest(null);
    try {
      setTest(
        app.demo
          ? {
              reachable: true,
              token: "accepted",
              message: "Connected. The token works.",
            }
          : await testSettings(),
      );
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(null);
    }
  };

  const submitToken = (event: FormEvent) => {
    event.preventDefault();
    if (token.trim() !== "") void save("token", { token });
  };
  const submitInstructions = (event: FormEvent) => {
    event.preventDefault();
    if (instructions !== null) void save("agent", { instructions });
  };
  const submitAddress = (event: FormEvent) => {
    event.preventDefault();
    if (address !== null) void save("address", { apiBase: address });
  };

  const tokenSet = settings?.tokenSet ?? false;
  const testGood = test?.reachable && test.token === "accepted";

  return (
    <div className="page">
      <header className="page-head">
        <span className="eyebrow">Settings</span>
        <h1>
          Settings<span className="dim">.</span>
        </h1>
        <p className="lede">
          The agent thinks with an AI service. It needs your token to use it.
        </p>
      </header>

      {go && (
        <section className="group" aria-labelledby="limits-title">
          <h2 id="limits-title" className="eyebrow">
            Trading limits
          </h2>
          <div className="card list">
            <div className="list-row wrap">
              <div className="row-text">
                <strong>Limits</strong>
                <span>
                  How much Monemetrics may bet on one trade and spend in a day.
                </span>
              </div>
              <div className="row-controls end">
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => go("trading")}
                >
                  Open
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      <KeepAwake demo={app.demo} />

      <section className="group" aria-labelledby="ai-title">
        <h2 id="ai-title" className="eyebrow">
          AI service
        </h2>
        <div className="card list">
          <form className="list-row wrap" onSubmit={submitToken}>
            <div className="row-text">
              <label htmlFor="token">
                <strong>AI token</strong>
              </label>
              <span>
                {tokenSet
                  ? "A token is saved. Paste a new one to replace it."
                  : "Paste the token you chose for the Monemetrics AI service."}
              </span>
            </div>
            <div className="row-controls">
              <input
                id="token"
                className="field"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={
                  tokenSet ? "•••••••••••• saved" : "Paste your token"
                }
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                  setSaved(null);
                }}
              />
              <button
                type="submit"
                className="primary small"
                disabled={busy !== null || token.trim() === ""}
              >
                {busy === "token" ? "Saving…" : "Save"}
              </button>
            </div>
            {(saved === "token" || (tokenSet && token === "")) && (
              <p className="row-note good">
                <CheckIcon size={16} />
                {saved === "token" ? "Saved" : "Token saved"}
              </p>
            )}
          </form>

          <div className="list-row wrap">
            <div className="row-text">
              <strong>Check the connection</strong>
              <span>
                Asks the service whether it is up and whether it accepts the
                saved token. Nothing from your iPhone is sent.
              </span>
            </div>
            <div className="row-controls end">
              {tokenSet && (
                <button
                  type="button"
                  className="secondary small"
                  disabled={busy !== null}
                  onClick={() => void save("token", { token: "" })}
                >
                  Remove token
                </button>
              )}
              <button
                type="button"
                className="secondary small"
                disabled={busy !== null}
                onClick={() => void runTest()}
              >
                {busy === "test" ? "Testing…" : "Test"}
              </button>
            </div>
            {test && (
              <p
                className={`row-note ${testGood ? "good" : "bad"}`}
                role="status"
              >
                {testGood && <CheckIcon size={16} />}
                {test.message}
              </p>
            )}
          </div>
        </div>
        {error && (
          <p className="fine error" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="group" aria-labelledby="agent-title">
        <h2 id="agent-title" className="eyebrow">
          Agent
        </h2>
        <div className="card list">
          <form className="list-row wrap stack" onSubmit={submitInstructions}>
            <label htmlFor="instructions" className="row-text">
              <strong>Standing instructions</strong>
              <span>
                Told to the agent with every step, whatever you ask it: how you
                like things done, what it must never do. Up to 8,000 characters.
              </span>
            </label>
            <textarea
              id="instructions"
              className="textarea"
              rows={5}
              placeholder="For example: Never send a message without showing me first."
              value={instructions ?? settings?.instructions ?? ""}
              onChange={(e) => {
                setInstructions(e.target.value);
                setSaved(null);
              }}
            />
            <div className="row-controls end">
              {saved === "agent" && instructions === null && (
                <p className="row-note good inline">
                  <CheckIcon size={16} />
                  Saved
                </p>
              )}
              <button
                type="submit"
                className="secondary small"
                disabled={
                  busy !== null ||
                  instructions === null ||
                  instructions.trim() === (settings?.instructions ?? "")
                }
              >
                {busy === "agent" ? "Saving…" : "Save instructions"}
              </button>
            </div>
          </form>

          <div className="list-row wrap">
            <div className="row-text">
              <strong>Allow the agent to type</strong>
              <span>
                Off, the agent types only text you wrote in your request or in
                the instructions above, and nothing of its own. Turn it on to
                let it write replies and searches itself.
              </span>
            </div>
            <Switch
              on={settings?.allowTyping ?? false}
              label="Allow the agent to type"
              disabled={busy !== null || settings === null}
              onChange={(allowTyping) => void save("agent", { allowTyping })}
            />
          </div>
        </div>
      </section>

      <section className="group" aria-labelledby="advanced-title">
        <h2 id="advanced-title" className="eyebrow">
          Advanced
        </h2>
        <div className="card list">
          <form className="list-row wrap" onSubmit={submitAddress}>
            <div className="row-text">
              <label htmlFor="address">
                <strong>Service address</strong>
              </label>
              <span>
                Change this only to test against another server. It must start
                with https://.
              </span>
            </div>
            <div className="row-controls">
              <input
                id="address"
                className="field mono"
                type="url"
                autoComplete="off"
                spellCheck={false}
                value={address ?? settings?.apiBase ?? ""}
                onChange={(e) => {
                  setAddress(e.target.value);
                  setSaved(null);
                }}
              />
              <button
                type="submit"
                className="secondary small"
                disabled={busy !== null || address === null}
              >
                {busy === "address" ? "Saving…" : "Save"}
              </button>
              {settings && !settings.apiBaseIsDefault && (
                <button
                  type="button"
                  className="secondary small"
                  disabled={busy !== null}
                  onClick={() => void save("address", { apiBase: "" })}
                >
                  Reset
                </button>
              )}
            </div>
            {saved === "address" && (
              <p className="row-note good">
                <CheckIcon size={16} />
                Saved
              </p>
            )}
          </form>
        </div>
      </section>

      <section className="group" aria-labelledby="privacy-title">
        <h2 id="privacy-title" className="eyebrow">
          What leaves this Mac
        </h2>
        <div className="card prose">
          <p>
            While the agent works, each step sends your request, your standing
            instructions, a screenshot of the iPhone, the text read from that
            screenshot and the steps so far to the service address above.
            Controlling the iPhone yourself sends nothing anywhere.
          </p>
          <p>
            The token is kept in a file only your user account on this Mac can
            read, and is sent only to that address:
          </p>
          {settings && <code className="path">{settings.path}</code>}
        </div>
      </section>
    </div>
  );
}
