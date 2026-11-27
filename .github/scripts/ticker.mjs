// The server timer: drives Monemetrics' trading step on the backend every
// few seconds, so trading doesn't stop when the Mac sleeps or the app is
// closed. Runs inside the "Server timer" GitHub Actions workflow. The Mac
// app may drive it at the same time: the backend gives the orders that must
// not be doubled a per-market, per-few-seconds id, so Kalshi takes only one.
//
// Needs EDART_RUNNER_TOKEN (the same value as the backend's secret of that
// name). Never prints it. Runs for RUN_MINUTES, then exits; the workflow
// starts the next run.

const API = process.env.EDART_API ?? "https://edart-api.lovable.app";
const TOKEN = process.env.EDART_RUNNER_TOKEN ?? "";
const RUN_MINUTES = Number(process.env.RUN_MINUTES ?? 340);
const TIME_ZONE = "America/Los_Angeles"; // the user's day: today's buys and losses count from its midnight

if (TOKEN.length < 32) {
  console.log("EDART_RUNNER_TOKEN isn't set (or is too short); nothing to do.");
  process.exit(0);
}

/** Unix seconds of the last midnight in TIME_ZONE. */
export function dayStartSec(nowMs = Date.now(), timeZone = TIME_ZONE) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(nowMs))
      .map((p) => [p.type, p.value]),
  );
  const sinceMidnight = (Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) * 1000;
  return Math.floor((nowMs - sinceMidnight) / 1000);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = Date.now() + RUN_MINUTES * 60_000;
let steps = 0;
let failures = 0;
let lastLog = 0;
let last = "";

while (Date.now() < until) {
  let waitMs = 3000;
  try {
    const res = await fetch(`${API}/api/kalshi/tick`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-edart-token": TOKEN },
      body: JSON.stringify({
        // The app's own daily buy and spending caps don't apply to this
        // setup on the backend; the rules' daily loss limit is the guard.
        stakeCents: 1000,
        maxTradesPerDay: 1000,
        maxSpentCentsPerDay: 1_000_000,
        daySinceSec: dayStartSec(),
        mode: "trade",
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = await res.json().catch(() => ({}));
    steps++;
    if (!res.ok) {
      failures++;
      last = `HTTP ${res.status}: ${body.error ?? "no detail"}`;
      waitMs = res.status === 401 ? 60_000 : 5000;
    } else {
      last = body.line ?? body.state?.verdict ?? "ok";
      if (body.placed) console.log(new Date().toISOString(), "order:", body.order?.text ?? "", JSON.stringify(body.placed));
      waitMs = Math.min(5000, Math.max(1000, Number(body.nextLookMs) || 3000));
    }
  } catch (e) {
    failures++;
    last = `request failed: ${e instanceof Error ? e.message : e}`;
    waitMs = 5000;
  }
  if (Date.now() - lastLog > 60_000) {
    lastLog = Date.now();
    console.log(new Date().toISOString(), `steps ${steps}, failures ${failures}; latest: ${String(last).slice(0, 160)}`);
  }
  await sleep(waitMs);
}
console.log(`Done: ${steps} steps, ${failures} failures.`);
