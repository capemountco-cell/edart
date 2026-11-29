/**
 * Sample data for `?demo`: every screen renders in a plain browser tab,
 * for screenshots and design work. Nothing here runs in the app.
 *
 * `?demo&screen=phones` picks a screen; `&chat=run` or `&chat=done` fills
 * the agent chat; `&mirror=off` shows the Control screen without a
 * mirror; `&sheet=agent` opens the agent sheet in a narrow window;
 * `&screen=trading` shows the Trading screen, `&trading=off` with the
 * rails off, and `&confirm=buy` with a buy waiting for approval.
 *
 * `&screen=live` (the default), `signals` and `performance` show the
 * trading screens with a sample run; `&signal=buy`, `wait`, `sell`,
 * `watch` or `idle` picks what the signal slot says (holding otherwise);
 * `&tick` runs the sample market's clock: the price moves and the time
 * left counts down every second, with a new log line every few seconds.
 */
import type {
  AgentStatus,
  BluetoothStatus,
  HistoryAnswer,
  LedgerEvent,
  MirrorStatus,
  SettingsView,
  Side,
  TradeEvent,
  TradeEventKind,
  TradePoint,
  TodayTrade,
  TradeSnapshot,
  TradingView,
  UsbStatus,
} from "./native";

const params = () =>
  typeof window === "undefined"
    ? new URLSearchParams()
    : new URLSearchParams(window.location.search);

export const isDemo = () => params().has("demo");
export const demoParam = (name: string) => params().get(name);

export const DEMO_BLUETOOTH: BluetoothStatus = {
  phase: "connected",
  supported: true,
  state: "poweredOn",
  published: true,
  advertising: true,
  subscribed: true,
  phoneSeen: true,
  paused: false,
  refreshing: false,
  macName: "Cape’s MacBook",
  failedServices: [],
  events: [
    "    0.0s  started",
    "    0.1s  Bluetooth poweredOn",
    "    0.2s  service added 00001812-0000-1000-8000-00805F9B34FB",
    "    0.3s  advertising",
    "   14.2s  subscribe 2A4D by 6F1C2A90",
  ],
  error: null,
};

export const DEMO_USB: UsbStatus = {
  phase: "developerModeOff",
  deviceName: "Cape’s iPhone",
  iosVersion: "27.3",
  developerMode: false,
  coreDeviceVersion: null,
  error: null,
  events: [
    "    0.0s  watching for an iPhone on USB",
    "    0.4s  iPhone plugged in (00008140)",
    "    0.6s  Cape’s iPhone · iOS 27.3 · Connected · Developer Mode off",
  ],
};

export const DEMO_MIRROR: MirrorStatus = {
  phase: "live",
  access: "allowed",
  deviceName: "Cape’s iPhone",
  width: 736,
  height: 1600,
  orientation: "portrait",
  seq: 1,
  error: null,
  events: [
    "    0.0s  mirror started",
    "    0.0s  camera access: Allowed",
    "    0.1s  asked macOS to list plugged-in iPhones as screens",
    "    1.1s  found Cape’s iPhone (iOS Device)",
    "    1.6s  first frame: 1206x2622 portrait, kept at 736x1600",
  ],
};

export const DEMO_MIRROR_OFF: MirrorStatus = {
  ...DEMO_MIRROR,
  phase: "noDevice",
  deviceName: null,
  width: null,
  height: null,
  orientation: null,
  events: DEMO_MIRROR.events.slice(0, 3),
};

export const DEMO_SETTINGS: SettingsView = {
  tokenSet: true,
  apiBase: "https://edart-api.lovable.app",
  apiBaseIsDefault: true,
  path: "/Users/cape/Library/Application Support/com.capemountco.edart/settings.json",
  instructions: "",
  allowTyping: false,
};

export const DEMO_AGENT_IDLE: AgentStatus = {
  running: false,
  stopping: false,
  step: 0,
  maxSteps: 25,
  entries: [],
};

const DEMO_STEPS: AgentStatus["entries"] = [
  { kind: "goal", text: "Open Settings and turn on Dark Mode" },
  {
    kind: "step",
    n: 1,
    thought: "Start from the Home Screen.",
    action: "Go Home",
  },
  {
    kind: "step",
    n: 2,
    thought: "Settings is in the second row.",
    action: "Tap (284, 512)",
  },
  {
    kind: "step",
    n: 3,
    thought: "Scroll to Display & Brightness.",
    action: "Swipe (370, 1200) → (370, 500)",
  },
  { kind: "step", n: 4, thought: "", action: "Tap (300, 880)" },
];

export const DEMO_AGENT_RUNNING: AgentStatus = {
  running: true,
  stopping: false,
  step: 4,
  maxSteps: 25,
  entries: DEMO_STEPS,
};

export const DEMO_AGENT_DONE: AgentStatus = {
  running: false,
  stopping: false,
  step: 5,
  maxSteps: 25,
  entries: [
    ...DEMO_STEPS,
    { kind: "step", n: 5, thought: "Choose Dark.", action: "Tap (520, 640)" },
    {
      kind: "finished",
      success: true,
      text: "Dark Mode is on. I opened Settings › Display & Brightness and chose Dark.",
    },
  ],
};

/** A trading run with signals, an answer and a note (`?demo&chat=trade`). */
export const DEMO_AGENT_TRADING: AgentStatus = {
  running: true,
  stopping: false,
  step: 14,
  maxSteps: 300,
  entries: [
    { kind: "goal", text: "Trading run: follow the playbook" },
    {
      kind: "step",
      n: 12,
      thought:
        "Up 31%, Down 71%, 8:14 left; holding nothing.\n📊 ZEC 736.21 / target 735.08 · 494s · Up 31¢ Down 71¢ · fair Up 42.6% · buy Up ≤ 34¢ · → BUY UP: ask 31¢ ≤ 34¢ (fair 42.6%) · next look 0.5s",
      action: "Wait 0.5s",
    },
    {
      kind: "step",
      n: 13,
      thought:
        "🟡 TRADE: BUY 🟢 UP $1.00 now. Pay at most 34¢ (now 31¢, fair 42.6%, expected +29% after fees).\nUp still 31¢ with the edge in place.\n📊 ZEC 736.24 / target 735.08 · 489s · Up 31¢ Down 71¢ · bal $15.23 · start $15.23 · run +$0.00",
      action: "Wait 0.5s",
    },
    { kind: "note", text: "Was that Up or Down?" },
    {
      kind: "step",
      n: 14,
      thought:
        "💬 Up: buy the 🟢 UP side, at 34¢ or less.\n📊 ZEC 736.30 / target 735.08 · 484s · Up 32¢ Down 70¢ · bal $15.23 · start $15.23 · run +$0.00",
      action: "Wait 1.0s",
    },
  ],
};

export function demoAgent(): AgentStatus {
  const chat = demoParam("chat");
  if (chat === "run") return DEMO_AGENT_RUNNING;
  if (chat === "trade") return DEMO_AGENT_TRADING;
  if (chat === "done") return DEMO_AGENT_DONE;
  return DEMO_AGENT_IDLE;
}

/** The built-in playbook, shortened: the real one comes from Rust. */
const DEMO_PLAYBOOK = `You are trading on this iPhone in the Kalshi app only. Monemetrics enforces hard limits and stops you if you break one, so follow them exactly:
- Use only the Kalshi app. Never open another app, a link, a notification or Settings.
- Trade only the "ZEC 15 min" up/down market.
- Every buy is exactly $1.00. On the order sheet tap the keypad keys 1 . 0 0, check that the amount reads $1.00, and only then slide "Slide to buy".
How to trade:
1. Open the ZEC 15 min market and read the target price, the current price, the time left and the Up and Down prices.
2. Consider buying a side only when its price is under 30% and the chart and recent momentum suggest it is likely to rise. If that is not clearly the case, wait.
3. After a buy, watch the position: wait up to 30 seconds at a time and check again.
4. When the position is up 50% to 100%, sell it to cash out. If it falls, let it expire.`;

const DEMO_TRADING_ON: TradingView = {
  enabled: true,
  stakeCents: 100,
  maxTradesPerDay: 30,
  maxLossCentsPerDay: 1500,
  confirmEachBuy: false,
  maxSteps: 120,
  app: "Kalshi",
  market: "ZEC 15 min",
  worstCaseCents: 1500,
  summary: "Kalshi only · $1.00 · 3/30 buys · $3.00/$15.00",
  playbook: DEMO_PLAYBOOK,
  playbookIsDefault: true,
  today: { day: "2026-11-19", trades: 3, spentCents: 300 },
  tradesLeft: 27,
  ledgerError: null,
  pending: null,
};

export function demoTrading(): TradingView {
  if (demoParam("trading") === "off") {
    return {
      ...DEMO_TRADING_ON,
      enabled: false,
      today: { day: "2026-11-19", trades: 0, spentCents: 0 },
      tradesLeft: 30,
      summary: "Kalshi only · $1.00 · 0/30 buys · $0.00/$15.00",
    };
  }
  // The sample run's buy, waiting for its yes (`&signal=wait`).
  if (demoParam("signal") === "wait") {
    return {
      ...DEMO_TRADING_ON,
      pending: {
        summary: "BUY 🟢 UP 2.04 contracts at 49¢ ($1.00)",
        buy: { side: "up", stakeCents: 100, market: "ZEC 15 min (Kalshi API)" },
        secondsLeft: 52,
      },
    };
  }
  if (demoParam("confirm") === "buy") {
    return {
      ...DEMO_TRADING_ON,
      confirmEachBuy: true,
      pending: {
        summary: "Up, $1.00, ZEC 15 min",
        buy: { side: "up", stakeCents: 100, market: "ZEC 15 min" },
        secondsLeft: 48,
      },
    };
  }
  return DEMO_TRADING_ON;
}

/** 2026-11-19, 8:14 pm local, in seconds. */
const DEMO_NOW = Date.UTC(2026, 10, 19, 20, 14) / 1000;

export const DEMO_LEDGER: LedgerEvent[] =
  demoParam("trading") === "off"
    ? []
    : [
        {
          time: DEMO_NOW,
          day: "2026-11-19",
          kind: "blocked",
          stakeCents: 0,
          reason: "The order amount is $10.00, and a buy must be exactly $1.00",
        },
        {
          time: DEMO_NOW - 9 * 60,
          day: "2026-11-19",
          kind: "buy",
          side: "down",
          stakeCents: 100,
          market: "ZEC 15 min",
        },
        {
          time: DEMO_NOW - 21 * 60,
          day: "2026-11-19",
          kind: "sell",
          stakeCents: 0,
          market: "ZEC 15 min",
        },
        {
          time: DEMO_NOW - 29 * 60,
          day: "2026-11-19",
          kind: "buy",
          side: "up",
          stakeCents: 100,
          market: "ZEC 15 min",
        },
        {
          time: DEMO_NOW - 47 * 60,
          day: "2026-11-19",
          kind: "blocked",
          stakeCents: 0,
          reason:
            "Left Kalshi: this screen isn’t Kalshi, so only Home is allowed",
        },
        {
          time: DEMO_NOW - 52 * 60,
          day: "2026-11-19",
          kind: "buy",
          side: "up",
          stakeCents: 100,
          market: "ZEC 15 min",
        },
      ];

/* ---- The trading screens' sample run ---------------------------------- */

/** The sample market closes at 23:15 UTC; "now" is 6:42 before that. */
const DEMO_CLOSE = Date.UTC(2026, 10, 25, 23, 15) / 1000;
const DEMO_TRADE_NOW = DEMO_CLOSE - 402;
const DEMO_TICKER = "KXZEC15M-26NOV252315";
const DEMO_TARGET = 730.02;

/** The same "random" numbers every time, so screenshots don't change. */
function noise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296 - 0.5;
  };
}

const LABELS: Record<TradeEventKind, string> = {
  signal: "SIGNAL",
  waiting: "WAITING FOR YOUR OK",
  bought: "BOUGHT",
  sold: "SOLD",
  notFilled: "NOT FILLED",
  skipped: "SKIPPED",
  failed: "ORDER FAILED",
};

function demoEvent(
  id: number,
  minutesAgo: number,
  kind: TradeEventKind,
  buy: boolean,
  side: Side,
  count: number,
  priceCents: number,
  note: string,
  more: Partial<TradeEvent> = {},
): TradeEvent {
  return {
    id,
    time: Math.round(DEMO_TRADE_NOW - minutesAgo * 60),
    ticker: minutesAgo < 8 ? DEMO_TICKER : "KXZEC15M-26NOV25-EARLIER",
    kind,
    label: LABELS[kind],
    buy,
    side,
    contracts: count,
    priceCents,
    valueCents: count * priceCents,
    note,
    ...more,
  };
}

/** A sold line, with the result worked out as the app does. */
const demoSold = (
  id: number,
  minutesAgo: number,
  side: Side,
  count: number,
  priceCents: number,
  entryCents: number,
  heldSecs: number,
  note: string,
) =>
  demoEvent(id, minutesAgo, "sold", false, side, count, priceCents, note, {
    entryCents,
    resultCents: count * (priceCents - entryCents),
    heldSecs,
  });

function demoLog(): TradeEvent[] {
  return [
    demoEvent(
      12,
      2.3,
      "bought",
      true,
      "up",
      2.43,
      41,
      "ask 41¢ ≤ 44¢ (fair 48.6%)",
      { spot: 730.71 },
    ),
    demoEvent(
      11,
      4.6,
      "skipped",
      true,
      "up",
      2.94,
      34,
      "You said no; not placed.",
      { spot: 729.86 },
    ),
    demoSold(
      10,
      9.5,
      "down",
      1.85,
      70,
      54,
      164,
      "bid 70¢ ≥ 69¢, the edge is used up",
    ),
    demoEvent(
      9,
      12.2,
      "bought",
      true,
      "down",
      1.85,
      54,
      "ask 54¢ ≤ 57¢ (fair 62.4%)",
    ),
    demoEvent(
      8,
      27.1,
      "notFilled",
      true,
      "up",
      2.5,
      40,
      "The price moved; nothing was bought.",
    ),
    demoSold(7, 36, "up", 2.27, 37, 44, 155, "under a minute left"),
    demoEvent(
      6,
      38.6,
      "bought",
      true,
      "up",
      2.27,
      44,
      "ask 44¢ ≤ 46¢ (fair 51.2%)",
    ),
    demoEvent(
      5,
      51.3,
      "failed",
      true,
      "down",
      2.08,
      48,
      "Kalshi answered 503: the exchange is busy.",
    ),
    demoSold(
      4,
      53.8,
      "down",
      2.13,
      55,
      47,
      198,
      "bid 55¢ ≥ 54¢, the edge is used up",
    ),
    demoEvent(
      3,
      57.1,
      "bought",
      true,
      "down",
      2.13,
      47,
      "ask 47¢ ≤ 50¢ (fair 55.8%)",
    ),
    demoSold(
      2,
      84,
      "up",
      3.45,
      33,
      29,
      135,
      "bid 33¢ ≥ 33¢, the edge is used up",
    ),
    demoEvent(
      1,
      86.2,
      "bought",
      true,
      "up",
      3.45,
      29,
      "ask 29¢ ≤ 31¢ (fair 36.0%)",
    ),
  ];
}

/** Where the sample market was at a few moments: [seconds in, price, fair Up]. */
const DEMO_PATH: [number, number, number][] = [
  [0, 730.0, 0.5],
  [90, 729.52, 0.41],
  [150, 729.2, 0.36],
  [222, 729.86, 0.41],
  [300, 730.25, 0.455],
  [360, 730.71, 0.486],
  [430, 730.9, 0.52],
  [498, 731.18, 0.552],
];

function demoPoints(): TradePoint[] {
  const random = noise(7);
  const points: TradePoint[] = [];
  const open = DEMO_CLOSE - 900;
  let wobble = 0;
  for (let t = open; t <= DEMO_TRADE_NOW; t += 2) {
    const at = t - open;
    const next = DEMO_PATH.findIndex(([when]) => when >= at);
    const [t1, spot1, fair1] = DEMO_PATH[Math.max(1, next)]!;
    const [t0, spot0, fair0] = DEMO_PATH[Math.max(1, next) - 1]!;
    const part = (at - t0) / (t1 - t0);
    // A little noise that eases back, so the lines look like a market.
    wobble = wobble * 0.85 + random() * 0.6;
    const settled = t >= DEMO_TRADE_NOW - 4 ? 0 : wobble;
    const fairUp = fair0 + (fair1 - fair0) * part + settled * 0.012;
    // The market's price trails the fair value: that gap is the edge.
    const upAsk = Math.round(fairUp * 100 - 6.6 + random() * 1.2);
    points.push({
      t,
      spot:
        Math.round((spot0 + (spot1 - spot0) * part + settled * 0.09) * 100) /
        100,
      target: DEMO_TARGET,
      upAsk,
      downAsk: 102 - upAsk,
      fairUp: Math.round(fairUp * 1000) / 1000,
      secondsLeft: DEMO_CLOSE - t,
    });
  }
  // End on the numbers the screens quote.
  const last = points[points.length - 1]!;
  Object.assign(last, { spot: 731.18, upAsk: 49, downAsk: 53, fairUp: 0.552 });
  return points;
}

function demoSummary(log: TradeEvent[]): TradeSnapshot["summary"] {
  const sold = log.filter((e) => e.kind === "sold");
  const known = sold.filter((e) => e.resultCents !== undefined);
  const held = known.reduce((sum, e) => sum + (e.heldSecs ?? 0), 0);
  return {
    realizedCents: known.reduce((sum, e) => sum + (e.resultCents ?? 0), 0),
    closed: known.length,
    won: known.filter((e) => (e.resultCents ?? 0) >= 0.5).length,
    lost: known.filter((e) => (e.resultCents ?? 0) <= -0.5).length,
    unknown: sold.length - known.length,
    avgHoldSecs: known.length ? held / known.length : null,
    bought: log.filter((e) => e.kind === "bought").length,
  };
}

/** The balance after each fill, starting from $15.04. */
function demoBalances(log: TradeEvent[]): TradeSnapshot["balances"] {
  let cents = 1504;
  const balances = [{ t: DEMO_TRADE_NOW - 95 * 60, cents }];
  for (const event of [...log].reverse()) {
    if (event.kind === "bought") cents -= event.valueCents;
    else if (event.kind === "sold") cents += event.valueCents;
    else continue;
    balances.push({ t: event.time, cents: Math.round(cents) });
  }
  return balances;
}

/**
 * The day's real trades (Kalshi's records, Nov 25 2026), as the backend's
 * `today` sends them: the sample for the Today screen.
 */
export const DEMO_TODAY = {
  profitCents: 594,
  wins: 4,
  losses: 1,
  trades: [
    {
      coin: "ETH",
      ticker: "KXETH15M-26NOV251800-00",
      side: "down",
      contracts: 14.13,
      boughtAtCents: 32,
      soldAtCents: 49,
      costCents: 452,
      proceedsCents: 692,
      feesCents: 60,
      profitCents: 180,
      openedAt: "2026-11-25T22:47:50Z",
      closedAt: "2026-11-25T22:56:22Z",
      how: "sold",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV251800-00",
      side: "down",
      contracts: 15.45,
      boughtAtCents: 37,
      soldAtCents: 28,
      costCents: 572,
      proceedsCents: 433,
      feesCents: 48,
      profitCents: -187,
      openedAt: "2026-11-25T22:46:05Z",
      closedAt: "2026-11-25T22:47:24Z",
      how: "cut",
    },
    {
      coin: "XRP",
      ticker: "KXXRP15M-26NOV251800-00",
      side: "up",
      contracts: 12.04,
      boughtAtCents: 42,
      soldAtCents: 56,
      costCents: 506,
      proceedsCents: 674,
      feesCents: 42,
      profitCents: 127,
      openedAt: "2026-11-25T22:45:56Z",
      closedAt: "2026-11-25T22:46:03Z",
      how: "sold",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV251745-45",
      side: "down",
      contracts: 11.38,
      boughtAtCents: 40,
      soldAtCents: 65.5,
      costCents: 455,
      proceedsCents: 745,
      feesCents: 40,
      profitCents: 250,
      openedAt: "2026-11-25T22:32:37Z",
      closedAt: "2026-11-25T22:42:12Z",
      how: "sold",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV251730-30",
      side: "down",
      contracts: 13.5,
      boughtAtCents: 29.5,
      soldAtCents: 48,
      costCents: 398,
      proceedsCents: 648,
      feesCents: 44,
      profitCents: 206,
      openedAt: "2026-11-25T22:24:33Z",
      closedAt: "2026-11-25T22:25:26Z",
      how: "sold",
    },
  ],
};

const DEMO_COINS = [
  {
    coin: "ZEC",
    ticker: DEMO_TICKER,
    spot: 731.18,
    target: DEMO_TARGET,
    secondsLeft: 402,
    upAsk: 49,
    downAsk: 53,
    fairUp: 0.552,
    verdict: null,
    sentence:
      "ZEC is $1.16 above its finish line, so UP is winning. UP costs 49¢; Monemetrics would buy at 45¢.",
    tag: "almost",
  },
  {
    coin: "BTC",
    ticker: "KXBTC15M-DEMO",
    spot: 60202,
    target: 60148.14,
    secondsLeft: 402,
    upAsk: 74,
    downAsk: 27,
    fairUp: 0.73,
    verdict: null,
    sentence:
      "Bitcoin is $54 above its finish line, so UP is winning. No discount on either side.",
    tag: "fair",
  },
  {
    coin: "ETH",
    ticker: "KXETH15M-DEMO",
    spot: 1686.2,
    target: 1685.16,
    secondsLeft: 402,
    upAsk: 62,
    downAsk: 40,
    fairUp: 0.6,
    verdict: null,
    sentence:
      "Ethereum is just above its finish line, so UP is winning. Both sides cost about what they're worth.",
    tag: "fair",
  },
  {
    coin: "SOL",
    ticker: "KXSOL15M-DEMO",
    spot: 70.56,
    target: 70.39,
    secondsLeft: 402,
    upAsk: 79,
    downAsk: 22,
    fairUp: 0.8,
    verdict: null,
    sentence:
      "Solana is $0.17 above its finish line, so UP is winning. DOWN is a long shot at 22¢.",
    tag: "fair",
  },
  {
    coin: "XRP",
    ticker: "KXXRP15M-DEMO",
    spot: 0.9367,
    target: 0.9367,
    secondsLeft: 402,
    upAsk: 49,
    downAsk: 52,
    fairUp: 0.5,
    verdict: null,
    sentence: "XRP is right on its finish line: a coin toss. UP 49¢, DOWN 52¢.",
    tag: "fair",
  },
  {
    coin: "DOGE",
    ticker: "KXDOGE15M-DEMO",
    spot: 0.05582,
    target: 0.055783,
    secondsLeft: 402,
    upAsk: 84,
    downAsk: 17,
    fairUp: 0.82,
    verdict: null,
    sentence:
      "Dogecoin is a hair above its finish line, so UP is winning. UP at 84¢ is too pricey to gain much.",
    tag: "fair",
  },
];

export function demoTradeView(): TradeSnapshot {
  const signal = demoParam("signal");
  const watching = demoParam("screen") === "watching";
  const holding = !watching && (signal === null || signal === "sell");
  let log = demoLog();
  // Without the open position, the last buy never happened.
  if (!holding) log = log.filter((event) => event.id !== 12);
  const proposal: TradeEvent | null =
    signal === "buy" || signal === "wait"
      ? demoEvent(
          13,
          0.07,
          signal === "wait" ? "waiting" : "signal",
          true,
          "up",
          2.04,
          49,
          "ask 49¢ ≤ 51¢ (fair 55.2%)",
          { spot: 731.18 },
        )
      : null;
  if (proposal) log = [proposal, ...log];
  const balances = demoBalances(log);
  const verdict = proposal
    ? "BUY UP: ask 49¢ ≤ 51¢ (fair 55.2%)"
    : signal === "sell"
      ? "SELL NOW: bid 52¢ ≥ 52¢, the edge is used up"
      : holding
        ? "HOLD: sell when the Up bid reaches 52¢ (now 47¢)"
        : "NO BUY: no side is cheap enough for a 15% expected return after fees";
  const upBid = signal === "sell" ? 52 : 47;
  return {
    running: signal !== "idle",
    problem: null,
    day: "2026-11-25",
    ticker: DEMO_TICKER,
    updated: DEMO_TRADE_NOW,
    market: {
      coin: "ZEC",
      ticker: DEMO_TICKER,
      closeTime: new Date(DEMO_CLOSE * 1000).toISOString(),
      secondsLeft: 402,
      target: DEMO_TARGET,
      spot: 731.18,
      upAsk: 49,
      upBid,
      downAsk: 53,
      downBid: 51,
      fairUp: 0.552,
      sigmaPerMin: 0.0007,
      verdict,
      buyUpMax: 51,
      buyDownMax: 41,
      sellAt: holding ? 52 : null,
      position: holding
        ? {
            side: "up",
            contracts: 2.43,
            entryCents: 41,
            costCents: 102,
            worthCents: Math.round(2.43 * upBid),
            ifWinCents: 243,
            coin: "ZEC",
            ticker: DEMO_TICKER,
          }
        : { side: "none", contracts: 0, entryCents: null },
      today: DEMO_TODAY,
      thinking: holding
        ? [
            "Holding. A share sells for 47¢ but is worth about 52¢, so selling now would leave money behind.",
            "ZEC moved above its finish line. The bet is now winning.",
            "Bought UP for $1.02. Shares cost 41¢ but were worth about 49¢: a discount worth taking.",
          ]
        : [],
      coins: DEMO_COINS,
      dustIgnored: false,
      // Matches the real day in DEMO_TODAY ($30.05), less the sample position.
      balanceCents: holding ? 3005 - 102 : 3005,
      day: {
        buys: log.filter((e) => e.kind === "bought").length,
        spentCents: Math.round(
          log
            .filter((e) => e.kind === "bought")
            .reduce((sum, e) => sum + e.valueCents, 0),
        ),
      },
    },
    points: demoPoints(),
    spots: demoPoints().flatMap((p) =>
      p.spot === null ? [] : [{ t: p.t, v: p.spot }],
    ),
    live: { t: DEMO_TRADE_NOW, v: 731.18 },
    signal: {
      kind:
        signal === "idle"
          ? "idle"
          : signal === "buy"
            ? "buy"
            : signal === "wait"
              ? "waitingOk"
              : signal === "sell"
                ? "sell"
                : holding
                  ? "holding"
                  : "watching",
      side: proposal || holding ? "up" : null,
      contracts: proposal ? 2.04 : holding ? 2.43 : null,
      priceCents: proposal ? 49 : signal === "sell" ? 52 : holding ? 41 : null,
      note: signal === "idle" ? "" : verdict,
      since: proposal ? proposal.time : DEMO_TRADE_NOW - (holding ? 138 : 31),
    },
    log,
    balances,
    summary: demoSummary(log),
  };
}

/** The sample run's clock: 6:42 before its market ends. */
export const DEMO_TRADE_START = DEMO_TRADE_NOW;

/**
 * The sample run `n` seconds on (`?demo&tick`): the live price moves every
 * second, a trading step answers every third, and every few seconds a new
 * line joins the log, to see that nothing on screen shifts when it does.
 */
export function demoTradeTick(view: TradeSnapshot, n: number): TradeSnapshot {
  const market = view.market;
  const last = view.points[view.points.length - 1];
  if (!market || !last) return view;
  const random = noise(n + 99);
  const t = DEMO_TRADE_NOW + n;
  const before = view.live?.v ?? market.spot ?? 731;
  // It wanders around the target, so both sides get their turn.
  const spot =
    Math.round(
      (before + random() * 0.16 + (DEMO_TARGET - 0.2 - before) * 0.03) * 100,
    ) / 100;
  const live = { t, v: spot };
  const spots = [...view.spots, live];
  if (n % 3 !== 0) return { ...view, live, spots };
  // A trading step: the market's prices and the model's numbers move too.
  const upAsk = Math.min(
    97,
    Math.max(3, (last.upAsk ?? 49) + Math.round(random() * 2.4)),
  );
  const fairUp = Math.min(0.97, Math.max(0.03, (upAsk + 6) / 100));
  const secondsLeft = Math.max(0, DEMO_CLOSE - t);
  const log =
    n % 6 === 0
      ? [
          demoEvent(
            100 + n,
            0,
            "signal",
            true,
            "down",
            1.9,
            102 - upAsk,
            "sample line from ?tick",
            { time: t, spot },
          ),
          ...view.log,
        ]
      : view.log;
  return {
    ...view,
    live,
    spots,
    updated: t,
    market: {
      ...market,
      spot,
      upAsk,
      upBid: upAsk - 2,
      downAsk: 102 - upAsk,
      downBid: 100 - upAsk,
      fairUp,
      secondsLeft,
    },
    points: [
      ...view.points,
      { ...last, t, spot, upAsk, downAsk: 102 - upAsk, fairUp, secondsLeft },
    ],
    log,
  };
}

/**
 * The real trade history (Kalshi's records, Nov 24-25 2026, Pacific days),
 * as the backend's /api/kalshi/history sends it: the sample for History.
 */
const DEMO_HISTORY_KALSHI: HistoryAnswer = {
  trades: [
    {
      coin: "SOL",
      ticker: "KXSOL15M-26NOV252130-30",
      side: "down",
      contracts: 4.58,
      boughtAtCents: 9.5,
      soldAtCents: 12,
      costCents: 46.27,
      proceedsCents: 54.96,
      feesCents: 2.76,
      profitCents: 8.69,
      openedAt: "2026-11-26T02:23:33.996192Z",
      closedAt: "2026-11-26T02:25:00.45148Z",
      how: "sold",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV252130-30",
      side: "down",
      contracts: 1,
      boughtAtCents: 39,
      soldAtCents: 34,
      costCents: 40.67,
      proceedsCents: 34,
      feesCents: 3.25,
      profitCents: -8.25,
      openedAt: "2026-11-26T02:17:16.732589Z",
      closedAt: "2026-11-26T02:19:06.360034Z",
      how: "sold",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV252115-15",
      side: "down",
      contracts: 0.01,
      boughtAtCents: 28,
      soldAtCents: 0,
      costCents: 0.3,
      proceedsCents: 0,
      feesCents: 0.02,
      profitCents: -0.3,
      openedAt: "2026-11-26T02:06:53.297706Z",
      closedAt: "2026-11-26T02:15:04.131339Z",
      how: "settled-lost",
    },
    {
      coin: "ETH",
      ticker: "KXETH15M-26NOV252100-00",
      side: "down",
      contracts: 4.07,
      boughtAtCents: 14,
      soldAtCents: 13,
      costCents: 60.42,
      proceedsCents: 52.91,
      feesCents: 3.44,
      profitCents: -7.51,
      openedAt: "2026-11-26T01:54:50.133037Z",
      closedAt: "2026-11-26T01:55:47.041102Z",
      how: "sold",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV252045-45",
      side: "down",
      contracts: 0.61,
      boughtAtCents: 27,
      soldAtCents: 21,
      costCents: 17.32,
      proceedsCents: 12.81,
      feesCents: 0.85,
      profitCents: -4.51,
      openedAt: "2026-11-26T01:38:08.629692Z",
      closedAt: "2026-11-26T01:38:48.713889Z",
      how: "sold",
    },
    {
      coin: "ZEC",
      ticker: "KXZEC15M-26NOV252030-30",
      side: "down",
      contracts: 6.63,
      boughtAtCents: 10,
      soldAtCents: 5,
      costCents: 70.48,
      proceedsCents: 33.15,
      feesCents: 4.18,
      profitCents: -37.33,
      openedAt: "2026-11-26T01:23:21.165728Z",
      closedAt: "2026-11-26T01:27:01.488876Z",
      how: "sold",
    },
    {
      coin: "XRP",
      ticker: "KXXRP15M-26NOV252015-15",
      side: "down",
      contracts: 5.53,
      boughtAtCents: 30,
      soldAtCents: 0,
      costCents: 174.03,
      proceedsCents: 0,
      feesCents: 8.13,
      profitCents: -174.03,
      openedAt: "2026-11-26T01:07:14.465886Z",
      closedAt: "2026-11-26T01:15:04.129935Z",
      how: "settled-lost",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV252015-15",
      side: "down",
      contracts: 5.05,
      boughtAtCents: 35,
      soldAtCents: 45,
      costCents: 184.8,
      proceedsCents: 227.25,
      feesCents: 8.05,
      profitCents: 42.45,
      openedAt: "2026-11-26T01:06:19.43035Z",
      closedAt: "2026-11-26T01:06:43.312751Z",
      how: "sold",
    },
    {
      coin: "ETH",
      ticker: "KXETH15M-26NOV252015-15",
      side: "down",
      contracts: 4.83,
      boughtAtCents: 18,
      soldAtCents: 35,
      costCents: 91.94,
      proceedsCents: 169.05,
      feesCents: 5,
      profitCents: 77.11,
      openedAt: "2026-11-26T01:02:54.768585Z",
      closedAt: "2026-11-26T01:05:49.282022Z",
      how: "sold",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV252015-15",
      side: "down",
      contracts: 5.62,
      boughtAtCents: 34,
      soldAtCents: 20,
      costCents: 199.91,
      proceedsCents: 112.4,
      feesCents: 8.83,
      profitCents: -87.51,
      openedAt: "2026-11-26T01:02:12.877496Z",
      closedAt: "2026-11-26T01:02:53.411984Z",
      how: "sold",
    },
    {
      coin: "XRP",
      ticker: "KXXRP15M-26NOV251845-45",
      side: "down",
      contracts: 9.13,
      boughtAtCents: 22,
      soldAtCents: 0,
      costCents: 211.83,
      proceedsCents: 0,
      feesCents: 10.97,
      profitCents: -211.83,
      openedAt: "2026-11-25T23:33:55.568254Z",
      closedAt: "2026-11-25T23:45:04.191317Z",
      how: "settled-lost",
    },
    {
      coin: "ETH",
      ticker: "KXETH15M-26NOV251830-30",
      side: "down",
      contracts: 12.25,
      boughtAtCents: 22,
      soldAtCents: 0,
      costCents: 284.22,
      proceedsCents: 0,
      feesCents: 14.72,
      profitCents: -284.22,
      openedAt: "2026-11-25T23:18:04.349249Z",
      closedAt: "2026-11-25T23:30:04.18995Z",
      how: "settled-lost",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV251830-30",
      side: "down",
      contracts: 12.53,
      boughtAtCents: 44,
      soldAtCents: 33.88,
      costCents: 572.94,
      proceedsCents: 424.49,
      feesCents: 41.25,
      profitCents: -168.08,
      openedAt: "2026-11-25T23:17:45.101721Z",
      closedAt: "2026-11-25T23:17:59.786602Z",
      how: "sold",
    },
    {
      coin: "XRP",
      ticker: "KXXRP15M-26NOV251815-15",
      side: "up",
      contracts: 12.83,
      boughtAtCents: 12,
      soldAtCents: 0,
      costCents: 163.45,
      proceedsCents: 0,
      feesCents: 9.49,
      profitCents: -163.45,
      openedAt: "2026-11-25T23:04:43.796916Z",
      closedAt: "2026-11-25T23:15:04.124476Z",
      how: "settled-lost",
    },
    {
      coin: "ETH",
      ticker: "KXETH15M-26NOV251800-00",
      side: "down",
      contracts: 14.13,
      boughtAtCents: 32,
      soldAtCents: 49,
      costCents: 473.69,
      proceedsCents: 692.37,
      feesCents: 46.25,
      profitCents: 193.96,
      openedAt: "2026-11-25T22:47:50.39643Z",
      closedAt: "2026-11-25T22:56:22.852217Z",
      how: "sold",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV251800-00",
      side: "down",
      contracts: 15.45,
      boughtAtCents: 37,
      soldAtCents: 28,
      costCents: 596.86,
      proceedsCents: 432.6,
      feesCents: 47.02,
      profitCents: -186.07,
      openedAt: "2026-11-25T22:46:05.101803Z",
      closedAt: "2026-11-25T22:47:24.706622Z",
      how: "sold",
    },
    {
      coin: "XRP",
      ticker: "KXXRP15M-26NOV251800-00",
      side: "up",
      contracts: 12.04,
      boughtAtCents: 42,
      soldAtCents: 56,
      costCents: 526.22,
      proceedsCents: 674.2,
      feesCents: 41.31,
      profitCents: 127.21,
      openedAt: "2026-11-25T22:45:56.63346Z",
      closedAt: "2026-11-25T22:46:03.589238Z",
      how: "sold",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV251745-45",
      side: "down",
      contracts: 11.38,
      boughtAtCents: 40,
      soldAtCents: 65.46,
      costCents: 474.32,
      proceedsCents: 744.92,
      feesCents: 37.12,
      profitCents: 252.6,
      openedAt: "2026-11-25T22:32:37.696928Z",
      closedAt: "2026-11-25T22:42:12.362456Z",
      how: "sold",
    },
    {
      coin: "DOGE",
      ticker: "KXDOGE15M-26NOV251730-30",
      side: "down",
      contracts: 13.5,
      boughtAtCents: 29.48,
      soldAtCents: 48,
      costCents: 417.67,
      proceedsCents: 648,
      feesCents: 43.24,
      profitCents: 206.74,
      openedAt: "2026-11-25T22:24:33.419804Z",
      closedAt: "2026-11-25T22:25:26.602534Z",
      how: "sold",
    },
    {
      coin: "ZEC",
      ticker: "KXZEC15M-26NOV242315-15",
      side: "down",
      contracts: 6.66,
      boughtAtCents: 13,
      soldAtCents: 0.6,
      costCents: 91.86,
      proceedsCents: 4,
      feesCents: 5.57,
      profitCents: -88.15,
      openedAt: "2026-11-25T04:11:40.380729Z",
      closedAt: "2026-11-25T04:13:55.033265Z",
      how: "sold",
    },
    {
      coin: "ZEC",
      ticker: "KXZEC15M-26NOV242245-45",
      side: "down",
      contracts: 0.01,
      boughtAtCents: 19,
      soldAtCents: 0,
      costCents: 0.21,
      proceedsCents: 0,
      feesCents: 0.02,
      profitCents: -0.21,
      openedAt: "2026-11-25T03:40:35.041992Z",
      closedAt: "2026-11-25T03:45:04.168753Z",
      how: "settled-lost",
    },
    {
      coin: "ZEC",
      ticker: "KXZEC15M-26NOV242245-45",
      side: "up",
      contracts: 1.63,
      boughtAtCents: 58.45,
      soldAtCents: 64,
      costCents: 98.05,
      proceedsCents: 104.32,
      feesCents: 5.41,
      profitCents: 3.64,
      openedAt: "2026-11-25T03:37:45.948322Z",
      closedAt: "2026-11-25T03:37:51.314931Z",
      how: "sold",
    },
    {
      coin: "ZEC",
      ticker: "KXZEC15M-26NOV242115-15",
      side: "up",
      contracts: 0.72,
      boughtAtCents: 13,
      soldAtCents: 0,
      costCents: 9.94,
      proceedsCents: 0,
      feesCents: 0.58,
      profitCents: -9.94,
      openedAt: "2026-11-25T02:08:04.864884Z",
      closedAt: "2026-11-25T02:15:04.170963Z",
      how: "settled-lost",
    },
    {
      coin: "ZEC",
      ticker: "KXZEC15M-26NOV242000-00",
      side: "down",
      contracts: 1.7,
      boughtAtCents: 57,
      soldAtCents: 24,
      costCents: 99.82,
      proceedsCents: 40.8,
      feesCents: 5.1,
      profitCents: -61.2,
      openedAt: "2026-11-25T00:47:06.428339Z",
      closedAt: "2026-11-25T00:51:07.139799Z",
      how: "sold",
    },
  ],
  days: [
    {
      date: "2026-11-25",
      profitCents: -424.33,
      feesCents: 335.88,
      trades: 19,
      wins: 7,
      losses: 12,
    },
    {
      date: "2026-11-24",
      profitCents: -155.86,
      feesCents: 16.68,
      trades: 5,
      wins: 1,
      losses: 4,
    },
  ],
  totals: {
    profitCents: -580.19,
    feesCents: 352.56,
    trades: 24,
    wins: 8,
    losses: 16,
  },
  balanceCents: 1986,
};

/** The sample history with a confidence tier on each trade and a setup that began on the evening of Nov 25. */
export const DEMO_HISTORY: HistoryAnswer = {
  ...DEMO_HISTORY_KALSHI,
  trades: DEMO_HISTORY_KALSHI.trades.map((t, i) => ({
    ...t,
    tier: ["high", "medium", "low", "medium"][i % 4],
  })),
  setup: { since: "2026-11-25T22:20:00Z", name: "High-confidence ladder, hold to close" },
};

/**
 * Sample trades for the dashboard: about a month of them up to `now`,
 * each marked with a confidence tier the way the backend will send it.
 * Seeded, so every look at ?demo shows the same picture.
 */
export function demoDashboardTrades(now: number): (TodayTrade & { tier: string })[] {
  let seed = 11;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const tiers = ["high", "medium", "low"] as const;
  const winChance = [0.79, 0.64, 0.53] as const;
  const coins = ["BTC", "ETH", "SOL", "XRP", "DOGE"] as const;
  const out: (TodayTrade & { tier: string })[] = [];
  const start = now - 30 * 86_400;
  // A trade about every 25 minutes, busier in the afternoon.
  for (let t = start; t < now - 120; ) {
    const hour = new Date(t * 1000).getHours();
    const busy = 0.6 + 0.5 * Math.sin(((hour - 8) / 24) * 2 * Math.PI);
    t += Math.round((300 + rand() * 2700) / Math.max(0.3, busy));
    if (t >= now - 120) break;
    const x = rand();
    // Now and then an add-on test trade, in the day's busy hours.
    const addon = hour >= 8 && hour < 20 && rand() < 0.08;
    const k = x < 0.27 ? 0 : x < 0.67 ? 1 : 2;
    const won = rand() < winChance[k];
    const contracts = 2 + Math.round(rand() * 8);
    const bought = 30 + Math.round(rand() * 30);
    const sold = won ? bought + 4 + Math.round(rand() * 20) : Math.max(1, bought - 4 - Math.round(rand() * 20));
    const fees = Math.round(contracts * 1.5);
    const held = 120 + Math.round(rand() * 600);
    const coin = coins[Math.floor(rand() * coins.length) % coins.length] ?? "BTC";
    out.push({
      coin,
      ticker: `KX${coin}15M-DEMO-${out.length}`,
      side: rand() < 0.5 ? "up" : "down",
      contracts,
      boughtAtCents: bought,
      soldAtCents: sold,
      costCents: contracts * bought,
      proceedsCents: contracts * sold,
      feesCents: fees,
      profitCents: contracts * (sold - bought) - fees,
      openedAt: new Date(t * 1000).toISOString(),
      closedAt: new Date(Math.min(now, t + held) * 1000).toISOString(),
      how: "sold",
      tier: addon ? "addon" : tiers[k],
    });
  }
  return out.reverse();
}
