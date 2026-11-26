import type { PendingBuy } from "../lib/native";
import { formatCents } from "../lib/money";

/** How the app names the market of a buy placed through Kalshi's API. */
const API_MARKET = "(Kalshi API)";

/**
 * The question asked before a buy.
 *
 * For a buy through Kalshi's API it is a card docked at the bottom of the
 * window: the charts stay in view to decide by, and nothing on the screen
 * moves to make room for it. For a buy on the iPhone ("Confirm each buy"
 * on the trading rails) it sits over the whole window, as the slide is
 * about to happen. No answer within the minute stops the buy either way.
 */
export function ConfirmBuy({
  pending,
  onAnswer,
}: {
  pending: PendingBuy;
  onAnswer: (approve: boolean) => void;
}) {
  const api = pending.buy.market.endsWith(API_MARKET);
  const side =
    pending.buy.side === "up"
      ? "▲ UP"
      : pending.buy.side === "down"
        ? "▼ DOWN"
        : "Side not read";
  return (
    <div className={`modal-layer ${api ? "docked" : ""}`}>
      <div
        className="modal"
        role="alertdialog"
        aria-modal={!api}
        aria-labelledby="confirm-title"
        aria-describedby="confirm-text"
      >
        <span className="eyebrow">
          {api ? "Waiting for your OK" : "Confirm buy"}
        </span>
        <h2 id="confirm-title" className="modal-title">
          {api ? "Buy " : ""}
          <span className={`side-tag ${pending.buy.side ?? ""}`}>
            {side}
          </span> · {formatCents(pending.buy.stakeCents)}
        </h2>
        <p className="modal-market">
          {api
            ? pending.buy.market.slice(0, -API_MARKET.length).trim()
            : pending.buy.market}
        </p>
        <p id="confirm-text" className="fine">
          {api
            ? `Nothing has been bought. If you approve, Monemetrics looks at the market once more and places the order only if the model still wants it, at this price or better. No answer in ${pending.secondsLeft} seconds skips it.`
            : `The agent is about to slide to buy. Monemetrics read the amount on the iPhone’s screen and it is within today’s limits. No answer in ${pending.secondsLeft} seconds stops the buy.`}
        </p>
        <div className="modal-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => onAnswer(false)}
          >
            {api ? "Skip" : "Stop"}
          </button>
          <button
            type="button"
            className="primary"
            autoFocus
            onClick={() => onAnswer(true)}
          >
            Approve
          </button>
        </div>
      </div>
    </div>
  );
}
