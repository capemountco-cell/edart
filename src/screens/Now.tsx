import { useState } from "react";

import type { Route } from "../App";
import { BalanceStrip } from "../components/BalanceStrip";
import { FinishChart, Spark } from "../components/plainCharts";
import { sellNow } from "../lib/native";
import {
  coinCards,
  endsLine,
  headline,
  holdingWins,
  positionMoney,
  shareCents,
  signed,
  subline,
  thoughts,
  winningSide,
  moneyBadge,
  morningPauseLocal,
  moneyTone,
} from "../lib/plain";
import {
  dollars,
  heldSide,
  livePrice,
  marketWindow,
  timeLeft,
  timeOfDay,
} from "../lib/trade";
import { errorText, usePriceFeed, type Edart } from "../lib/useEdart";

/**
 * Now: one sentence that says what is happening, the money in three
 * numbers, a Sell now button, and the coin against its finish line. With
 * nothing held, the six coins in a sentence each.
 */
export function Now({ app, go }: { app: Edart; go: (route: Route) => void }) {
  usePriceFeed();
  const snap = app.trade;
  const money = positionMoney(snap?.market ?? null);
  return money && snap ? (
    <Holding app={app} go={go} />
  ) : (
    <Watching app={app} go={go} />
  );
}

function Lead({
  badge,
  tone,
  when,
  title,
  text,
}: {
  badge: string;
  tone: "win" | "lose" | "calm";
  when: string | null;
  title: React.ReactNode;
  text: string;
}) {
  return (
    <section aria-label="What is happening" className="mm-card mm-lead">
      <div className="mm-lead-top">
        <span className={`mm-badge ${tone}`}>{badge}</span>
        {when && <span>{when}</span>}
      </div>
      <h1 className="mm-headline">{title}</h1>
      {text && <p className="mm-sub">{text}</p>}
    </section>
  );
}

function Holding({ app, go }: { app: Edart; go: (route: Route) => void }) {
  const snap = app.trade!;
  const market = snap.market!;
  const money = positionMoney(market)!;
  const side = heldSide(market)!;
  const wins = holdingWins(snap);
  const price = livePrice(snap);
  const left = timeLeft(snap, app.now);
  const target = market.target;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const sell = async () => {
    setBusy(true);
    try {
      if (app.demo) {
        setSaid(
          `Sold for ${dollars(money.worthCents ?? 0)}. (Sample data: nothing was really sold.)`,
        );
      } else {
        const answer = await sellNow(market.ticker);
        setSaid(
          (answer.error ?? answer.orderError)
            ? `Couldn’t sell: ${answer.error ?? answer.orderError}`
            : (answer.text ?? "Sold."),
        );
      }
    } catch (cause) {
      setSaid(errorText(cause));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  const sideWord = side === "up" ? "UP" : "DOWN";
  const diff = money.diffCents;
  const gap = price !== null && target !== null ? price - target : null;
  const boughtAt =
    snap.log.find((e) => e.kind === "bought" && e.ticker === market.ticker)
      ?.time ?? null;
  const headlineText = headline(snap);
  const thoughtLines = thoughts(snap);

  return (
    <div className="mm-page">
      <Lead
        badge={moneyBadge(money.diffCents, wins)}
        tone={moneyTone(money.diffCents, wins)}
        when={`${money.coin} · market ${endsLine(market.closeTime, left)}`}
        title={headlineText}
        text={subline(snap)}
      />

      <div className="mm-row">
        <section
          aria-label="Your money in this trade"
          className="mm-card mm-money"
        >
          <h2 className="mm-h2">Your money in this trade</h2>
          <div className="mm-three">
            <Figure
              label="You paid"
              value={dollars(money.paidCents)}
              note={
                money.paidEach !== null
                  ? `at ${shareCents(money.paidEach)} a share`
                  : ""
              }
            />
            <Figure
              label="Worth now"
              value={
                money.worthCents !== null ? dollars(money.worthCents) : "—"
              }
              note={
                money.worthEach !== null
                  ? `at ${shareCents(money.worthEach)} a share`
                  : ""
              }
            />
            <Figure
              label="Difference"
              value={diff !== null ? signed(diff) : "—"}
              tone={diff === null ? undefined : diff >= 0 ? "win" : "lose"}
              note={
                money.diffShare !== null
                  ? `${money.diffShare >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(money.diffShare * 100))}%`
                  : ""
              }
            />
          </div>
          <div className="mm-two">
            <div className="mm-ending win">
              <strong>{dollars(money.ifWinCents)}</strong>if it ends{" "}
              {side === "up" ? "above" : "below"} the line
            </div>
            <div className="mm-ending lose">
              <strong>$0</strong>if it ends {side === "up" ? "below" : "above"}{" "}
              the line
            </div>
          </div>
          {!asking ? (
            <button
              type="button"
              className="mm-sell"
              onClick={() => {
                setSaid(null);
                setAsking(true);
              }}
              disabled={busy}
            >
              {diff !== null && diff > 0
                ? `Sell now and take ${signed(diff)}`
                : "Sell now"}
            </button>
          ) : (
            <div
              className="mm-confirm"
              role="group"
              aria-label="Confirm selling"
            >
              <p>
                Sell all {money.contracts.toFixed(2).replace(/\.?0+$/, "")}{" "}
                shares of {sideWord} now
                {money.worthCents !== null
                  ? ` for about ${dollars(money.worthCents)}`
                  : ""}
                ?
              </p>
              <div className="mm-confirm-buttons">
                <button
                  type="button"
                  className="mm-sell"
                  onClick={() => void sell()}
                  disabled={busy}
                >
                  {busy ? "Selling…" : "Yes, sell now"}
                </button>
                <button
                  type="button"
                  className="mm-quiet"
                  onClick={() => setAsking(false)}
                  disabled={busy}
                >
                  Keep it
                </button>
              </div>
            </div>
          )}
          <p className="mm-small center" role="status">
            {said ??
              "One tap sells everything at today’s best price. You don’t need the Kalshi app."}
          </p>
        </section>

        <section
          aria-label={`${money.coin} against its finish line`}
          className="mm-card mm-chart-card"
        >
          <div className="mm-price-row">
            <h2 className="mm-h2">{money.coin} now</h2>
            <span className="mm-price">
              {price !== null ? priceText(price) : "—"}
            </span>
            {gap !== null && target !== null && (
              <span
                className={`mm-gap ${winningSide(price, target) === side ? "win" : "lose"}`}
              >
                {gap >= 0 ? "▲" : "▼"} {priceText(Math.abs(gap), target)}{" "}
                {gap >= 0 ? "above" : "under"} the finish line
              </span>
            )}
          </div>
          <FinishChart
            points={snap.spots}
            target={target}
            window={marketWindow(snap)}
            now={app.now}
            held={side}
            boughtAt={boughtAt}
            label={`${money.coin}'s price over this 15-minute market against its finish line of ${target !== null ? priceText(target) : "unknown"}. Now ${price !== null ? priceText(price) : "unknown"}, ${wins === null ? "right at the line" : wins ? "on the side where your bet wins" : "on the side where your bet loses"}.`}
          />
          <div className="mm-legend">
            <span>
              <strong>- - -</strong> Finish line{" "}
              {target !== null ? priceText(target) : ""}
            </span>
            <span>
              <span className="mm-key zone" aria-hidden="true" />{" "}
              {side === "up" ? "Above" : "Below"} the line: your bet wins
            </span>
            {boughtAt !== null && (
              <span>
                <span className={`mm-key buy ${side}`} aria-hidden="true" />{" "}
                Monemetrics bought here, {timeOfDay(boughtAt, false)}
              </span>
            )}
            {left !== null && left > 0 && (
              <span className="mm-muted">
                Greyed out: the time still to come
              </span>
            )}
          </div>
          <TimeAxis window={marketWindow(snap)} />
        </section>
      </div>

      {thoughtLines.length > 0 && (
        <section
          aria-label="What Monemetrics is thinking"
          className="mm-card mm-thinking"
        >
          <h2 className="mm-h2">What Monemetrics is thinking</h2>
          {thoughtLines.map((line) => (
            <div
              key={line.key}
              className={`mm-thought ${line.time ? "" : "untimed"}`}
            >
              {line.time && <span className="mm-muted">{line.time}</span>}
              <span>{line.text}</span>
            </div>
          ))}
        </section>
      )}

      <BalanceStrip
        app={app}
        go={go}
        extra={
          money.paidCents > 0
            ? `${dollars(money.paidCents)} in this trade`
            : null
        }
      />
    </div>
  );
}

function Watching({ app, go }: { app: Edart; go: (route: Route) => void }) {
  const snap = app.trade;
  const cards = coinCards(snap);
  const left = snap ? timeLeft(snap, app.now) : null;
  return (
    <div className="mm-page">
      <Lead
        badge={snap?.running ? "Watching, nothing bought" : "Paused"}
        tone="calm"
        when={
          snap?.market
            ? `This round of markets ${endsLine(snap.market.closeTime, left)}`
            : null
        }
        title={headline(snap)}
        text={subline(snap)}
      />
      {cards.length > 0 && (
        <section aria-label="The coins" className="mm-coins">
          {cards.map((c) => (
            <article key={c.key} className="mm-card mm-coin">
              <div className="mm-coin-top">
                <h2 className="mm-coin-name">{c.name}</h2>
                <span className={`mm-tag ${c.tag}`}>{c.tagText}</span>
              </div>
              <p className="mm-coin-text">{c.sentence}</p>
              {c.spark.length > 1 && (
                <Spark
                  values={c.spark}
                  target={c.target}
                  label={`${c.name}'s price this market against its finish line`}
                />
              )}
            </article>
          ))}
        </section>
      )}
      <section
        aria-label="How Monemetrics decides"
        className="mm-card mm-rules"
      >
        <h2 className="mm-h2">How Monemetrics decides, in three rules</h2>
        <p>
          <strong>Buy</strong> only at a real discount after fees, with at least
          5 minutes left, and not between {morningPauseLocal(app.now)} (6am–12pm
          Eastern, when sharp morning moves make it lose).
        </p>
        <p>
          <strong>Sell</strong> when the price catches up with what it's worth,
          so the bounce is the profit.
        </p>
        <p>
          <strong>Get out sooner</strong> when the market keeps pricing the bet
          lower than the model does.
        </p>
      </section>
      <BalanceStrip app={app} go={go} extra={null} />
    </div>
  );
}

function Figure({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone?: "win" | "lose";
}) {
  return (
    <div className="mm-figure">
      <span className="mm-figure-label">{label}</span>
      <span className={`mm-figure-value ${tone ?? ""}`}>{value}</span>
      <span className={`mm-figure-note ${tone ?? ""}`}>{note}</span>
    </div>
  );
}

function TimeAxis({ window: [open, close] }: { window: [number, number] }) {
  const marks = [open, open + 300, open + 600, close];
  return (
    <div className="mm-axis" aria-hidden="true">
      {marks.map((t, i) => (
        <span key={t}>
          {timeOfDay(t, false)}
          {i === marks.length - 1 ? ", ends" : ""}
        </span>
      ))}
    </div>
  );
}

/** A coin price: more decimals for cheap coins (judged by `scale`, the coin's own price). */
export function priceText(v: number, scale: number = v): string {
  const digits = scale >= 10 ? 2 : scale >= 1 ? 4 : 6;
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
