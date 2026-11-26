import { useEffect, useRef, useState } from "react";

import type {
  CurrentSignal,
  MarketState,
  Side,
  TradeEvent,
} from "../lib/native";
import { Num } from "./motion";
import {
  cents,
  contracts,
  dollars,
  eventTitle,
  plain,
  quote,
  resultTone,
  sideArrow,
  sideWord,
  signedDollars,
  timeOfDay,
} from "../lib/trade";

/** "▲ UP" or "▼ DOWN": the arrow and the word, so colour is never alone. */
export function SideTag({ side }: { side: Side }) {
  return (
    <span className={`side-tag ${side}`}>
      {sideArrow(side)} {sideWord(side)}
    </span>
  );
}

/** A result with its sign; green or red only when it isn't zero. */
export function Result({ cents: value }: { cents: number | null | undefined }) {
  if (value === null || value === undefined) {
    return <span className="result flat">—</span>;
  }
  return (
    <span className={`result ${resultTone(value)}`}>
      <Num value={value} format={signedDollars} />
    </span>
  );
}

/** A small label over a number. */
export function Stat({
  label,
  children,
  note,
}: {
  label: string;
  children: React.ReactNode;
  note?: string;
}) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{children}</span>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

/**
 * Which side is winning right now, in one line that is always there: the
 * first thing to read. Above the target, UP wins; below it, DOWN does.
 * Green or red by side, with the arrow and the words, so it doesn't rest
 * on colour. Its box is one size whatever it says.
 */
export function Standing({
  coin,
  price,
  target,
}: {
  coin: string;
  price: number | null;
  target: number | null;
}) {
  const gap = price !== null && target !== null ? price - target : null;
  const side: Side | null =
    gap === null || gap === 0 ? null : gap > 0 ? "up" : "down";
  return (
    <section
      className={`standing ${side ?? "none"}`}
      aria-label="Which side is winning"
      aria-live="off"
    >
      {gap === null ? (
        <span className="standing-text">
          Waiting for a market: no target price yet
        </span>
      ) : side === null ? (
        <span className="standing-text">
          {coin} is exactly at the target price: neither side is winning
        </span>
      ) : (
        <>
          <span className="standing-arrow" aria-hidden="true">
            {sideArrow(side)}
          </span>
          <span className="standing-text">
            {coin} is {side === "up" ? "ABOVE" : "BELOW"} the target price:{" "}
            <strong>{sideWord(side)} is winning</strong>
          </span>
          <span className="standing-gap">
            <Num
              value={gap}
              format={(v) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`}
            />
            <span className="standing-gap-note">
              {side === "up" ? "above" : "below"} target
            </span>
          </span>
        </>
      )}
    </section>
  );
}

/** What the signal slot says for each state. */
function slotText(signal: CurrentSignal, market: MarketState | null) {
  const side = signal.side;
  const sized =
    signal.contracts !== null && signal.priceCents !== null
      ? `${contracts(signal.contracts)} contracts at ${cents(signal.priceCents)} each`
      : "";
  const note = plain(signal.note);
  const bid = side ? quote(market, side).bid : null;
  const ask = side ? quote(market, side).ask : null;
  const figure = (label: string, value: number | null) => ({ label, value });
  const name = side ? sideWord(side) : "";
  switch (signal.kind) {
    case "idle":
      return {
        tag: "NOT RUNNING",
        head: "Monemetrics is not trading",
        sub: "Monemetrics starts trading by itself when it opens, and again after the Mac wakes. You pressed Stop, or no token is saved yet: press Start API trading to go on.",
        figure: figure("Signal", null),
      };
    case "buy":
      return {
        tag: "BUY SIGNAL",
        head: "Buy",
        sub: [`${sized} · not bought yet`, note].filter(Boolean).join(" · "),
        figure: figure(`${name} costs now`, ask),
      };
    case "waitingOk":
      return {
        tag: "WAITING FOR YOUR OK",
        head: "Buy",
        sub: [
          signal.contracts !== null && signal.priceCents !== null
            ? `${sized} · ${dollars(signal.contracts * signal.priceCents)} in all · nothing is bought until you approve`
            : "Nothing is bought until you approve",
          note,
        ].join(" · "),
        figure: figure(`${name} costs now`, ask),
      };
    case "sell":
      return {
        tag: "SELL SIGNAL",
        head: "Sell",
        sub: ["Monemetrics sells without asking you", note]
          .filter(Boolean)
          .join(" · "),
        figure: figure(`${name} sells now for`, bid),
      };
    case "holding":
      return {
        tag: "HOLDING",
        head: "You hold",
        sub: note || sized,
        figure: figure(`${name} sells now for`, bid),
      };
    case "watching":
      return {
        tag: "WATCHING",
        head: "No trade right now",
        sub: note || "Monemetrics looks at the market about once a second.",
        figure: figure("UP costs now", market?.upAsk ?? null),
      };
  }
}

/**
 * The one place a trade signal appears. Its box is the same size whatever
 * it says, and each line is cut rather than wrapped, so reading it never
 * moves anything. It is the only part of the screen in yellow, and only
 * while there is something to act on.
 */
export function SignalSlot({
  signal,
  market,
  compact = false,
}: {
  signal: CurrentSignal;
  market: MarketState | null;
  compact?: boolean;
}) {
  const text = slotText(signal, market);
  const live = ["buy", "waitingOk", "sell"].includes(signal.kind);
  return (
    <section
      className={`signal-slot ${compact ? "compact" : ""} ${live ? "live" : ""}`}
      aria-label="Current signal"
      aria-live="polite"
    >
      <div className="slot-main">
        <div className="slot-top">
          <span className="slot-tag">{text.tag}</span>
          {signal.kind !== "idle" && signal.since > 0 && (
            <span className="slot-since">since {timeOfDay(signal.since)}</span>
          )}
        </div>
        <span className="slot-head">
          {text.head}
          {signal.side && (
            <>
              {" "}
              <SideTag side={signal.side} />
            </>
          )}
        </span>
        <span className="slot-sub" title={text.sub}>
          {text.sub}
        </span>
      </div>
      <div className="slot-figure">
        <span className="stat-label">{text.figure.label}</span>
        <span className="slot-number">
          <Num value={text.figure.value} format={cents} />
        </span>
      </div>
    </section>
  );
}

/** One line of the log: a fixed height, two lines that never wrap. */
function LogRow({ event }: { event: TradeEvent }) {
  const title = eventTitle(event);
  return (
    <li className={`tl-row ${event.kind}`}>
      <span className="tl-body">
        <span className="tl-title">
          <span className="tl-label">{title.label}</span>{" "}
          <SideTag side={title.side} />{" "}
          <span className="tl-rest">{title.rest}</span>
        </span>
        <span className="tl-note" title={plain(event.note)}>
          <time dateTime={new Date(event.time * 1000).toISOString()}>
            {timeOfDay(event.time)}
          </time>
          {event.note ? ` · ${plain(event.note)}` : ""}
        </span>
      </span>
      <span className="tl-result">
        {event.kind === "sold" && <Result cents={event.resultCents} />}
      </span>
    </li>
  );
}

/** The newest few lines, for the Live screen. Always `rows` rows tall. */
export function RecentActivity({
  events,
  rows,
}: {
  events: TradeEvent[];
  rows: number;
}) {
  const shown = events.slice(0, rows);
  return (
    <ol className="tl-list fixed" style={{ height: rows * 60 }}>
      {shown.map((event) => (
        <LogRow key={event.id} event={event} />
      ))}
      {shown.length === 0 && (
        <li className="tl-empty">
          Nothing yet today. Signals and trades appear here.
        </li>
      )}
    </ol>
  );
}

/**
 * The whole log, newest first, in a box that scrolls. While the reader is
 * anywhere but the top, new lines wait behind a "↑ N new" button instead
 * of pushing down what is being read; they come in on a click, or when
 * the reader is back at the top. The button's space is always there.
 */
export function TradeLog({ events }: { events: TradeEvent[] }) {
  const list = useRef<HTMLOListElement>(null);
  const newest = events[0]?.id ?? 0;
  /** The newest line let in so far. */
  const [upTo, setUpTo] = useState(newest);
  const [atTop, setAtTop] = useState(true);
  useEffect(() => {
    if (atTop) setUpTo(newest);
  }, [atTop, newest]);

  const shown = atTop ? events : events.filter((event) => event.id <= upTo);
  const waiting = events.length - shown.length;

  return (
    <>
      <div className="tl-new">
        {waiting === 0 && (
          <span className="tl-new-note">Newest first · today</span>
        )}
        <button
          type="button"
          className="tl-new-button"
          hidden={waiting === 0}
          onClick={() => {
            list.current?.scrollTo({ top: 0 });
            setUpTo(newest);
            setAtTop(true);
          }}
        >
          ↑ {waiting} new
        </button>
      </div>
      <ol
        ref={list}
        className="tl-list scroll"
        tabIndex={0}
        aria-label="Signal log, newest first"
        onScroll={(e) => setAtTop(e.currentTarget.scrollTop <= 2)}
      >
        {shown.map((event) => (
          <LogRow key={event.id} event={event} />
        ))}
        {shown.length === 0 && (
          <li className="tl-empty">
            Nothing yet today. Every signal and every filled order is listed
            here.
          </li>
        )}
      </ol>
    </>
  );
}
