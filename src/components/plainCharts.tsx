/**
 * The pictures on the Now and Today screens, drawn like a stock chart:
 * one line, a dashed finish line, the side that wins shaded, and dots
 * where trades happened. Static SVG; nothing animates.
 */
import type { Side } from "../lib/native";

const W = 1000;

/** A price line against a finish line, for one 15-minute market. */
export function FinishChart({
  points,
  target,
  window: [open, close],
  now,
  held,
  boughtAt,
  label,
}: {
  /** Oldest first. */
  points: { t: number; v: number }[];
  target: number | null;
  window: [number, number];
  now: number;
  held: Side | null;
  /** When the position was bought, seconds since 1970. */
  boughtAt: number | null;
  label: string;
}) {
  const H = 360;
  const span = Math.max(1, close - open);
  const values = points.map((p) => p.v);
  const centre =
    target ??
    (values.length ? (Math.min(...values) + Math.max(...values)) / 2 : 0);
  const reach = Math.max(
    Math.abs(centre) * 0.0004,
    ...values.map((v) => Math.abs(v - centre)),
  );
  const lo = centre - reach * 1.3;
  const hi = centre + reach * 1.3;
  const x = (t: number) => Math.min(W, Math.max(0, ((t - open) / span) * W));
  const y = (v: number) => H - ((v - lo) / Math.max(1e-12, hi - lo)) * H;
  const yT = target !== null ? y(target) : null;
  const shown = points.filter((p) => p.t >= open && p.t <= close);
  const line = shown
    .map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`)
    .join(" ");
  const last = shown[shown.length - 1];
  const nowX = x(now);
  const buy =
    boughtAt !== null
      ? shown.reduce<{ t: number; v: number } | null>(
          (best, p) =>
            best === null ||
            Math.abs(p.t - boughtAt) < Math.abs(best.t - boughtAt)
              ? p
              : best,
          null,
        )
      : null;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      className="mm-chart"
    >
      {yT !== null && held && (
        <rect
          x="0"
          y={held === "up" ? 0 : yT}
          width={W}
          height={held === "up" ? yT : H - yT}
          className="mm-win-zone"
        />
      )}
      {nowX < W && (
        <rect
          x={nowX}
          y="0"
          width={W - nowX}
          height={H}
          className="mm-future"
        />
      )}
      {yT !== null && (
        <line x1="0" y1={yT} x2={W} y2={yT} className="mm-finish" />
      )}
      {line && <polyline points={line} className="mm-line" />}
      {buy && (
        <circle
          cx={x(buy.t)}
          cy={y(buy.v)}
          r="9"
          className={`mm-buy ${held === "down" ? "down" : "up"}`}
        />
      )}
      {last && (
        <>
          <circle
            cx={x(last.t)}
            cy={y(last.v)}
            r="20"
            className="mm-now-ring"
          />
          <circle cx={x(last.t)} cy={y(last.v)} r="10" className="mm-now" />
        </>
      )}
    </svg>
  );
}

/** The balance through the day: a step line with a dot per finished trade. */
export function BalanceChart({
  steps,
  start,
  end,
  label,
}: {
  /** Oldest first: the balance after each change. */
  steps: { t: number; cents: number; result?: number | null }[];
  start: number;
  end: number;
  label: string;
}) {
  const H = 300;
  if (steps.length === 0) {
    return (
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={label}
        className="mm-chart"
      >
        <text
          x={W / 2}
          y={H / 2}
          textAnchor="middle"
          className="mm-chart-empty"
        >
          No trades yet today
        </text>
      </svg>
    );
  }
  const values = steps.map((s) => s.cents);
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const pad = Math.max(50, (maxV - minV) * 0.15);
  const lo = minV - pad;
  const hi = maxV + pad;
  const span = Math.max(1, end - start);
  const x = (t: number) => Math.min(W, Math.max(0, ((t - start) / span) * W));
  const y = (v: number) => H - 20 - ((v - lo) / (hi - lo)) * (H - 40);
  let path = `M0,${y(steps[0]!.cents).toFixed(1)}`;
  for (const s of steps.slice(1)) {
    path += ` H${x(s.t).toFixed(1)} V${y(s.cents).toFixed(1)}`;
  }
  path += ` H${W}`;
  const area = `${path} V${H} H0 Z`;
  const startY = y(steps[0]!.cents);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      className="mm-chart"
    >
      <line x1="0" y1={startY} x2={W} y2={startY} className="mm-start-line" />
      <path d={area} className="mm-area" />
      <path d={path} className="mm-balance" />
      {steps
        .slice(1)
        .map((s) =>
          s.result === undefined || s.result === null ? null : (
            <circle
              key={`${s.t}-${s.cents}`}
              cx={x(s.t)}
              cy={y(s.cents)}
              r="9"
              className={s.result >= 0 ? "mm-dot-win" : "mm-dot-loss"}
            />
          ),
        )}
    </svg>
  );
}

/** A small price line against a dashed finish line. */
export function Spark({
  values,
  target,
  label,
}: {
  values: number[];
  target: number | null;
  label: string;
}) {
  const H = 60;
  const SW = 320;
  if (values.length < 2) {
    return (
      <svg
        viewBox={`0 0 ${SW} ${H}`}
        role="img"
        aria-label={label}
        className="mm-spark"
      >
        {target !== null && (
          <line
            x1="0"
            y1={H / 2}
            x2={SW}
            y2={H / 2}
            className="mm-finish thin"
          />
        )}
      </svg>
    );
  }
  const centre = target ?? values[0]!;
  const reach = Math.max(
    Math.abs(centre) * 0.0003,
    ...values.map((v) => Math.abs(v - centre)),
  );
  const y = (v: number) => H / 2 - ((v - centre) / (reach * 1.3)) * (H / 2);
  const step = (SW * 0.82) / (values.length - 1);
  const pts = values.map(
    (v, i) => `${(i * step).toFixed(1)},${y(v).toFixed(1)}`,
  );
  const lastV = values[values.length - 1]!;
  return (
    <svg
      viewBox={`0 0 ${SW} ${H}`}
      role="img"
      aria-label={label}
      className="mm-spark"
    >
      {target !== null && (
        <line x1="0" y1={H / 2} x2={SW} y2={H / 2} className="mm-finish thin" />
      )}
      <polyline points={pts.join(" ")} className="mm-line thin" />
      <circle
        cx={(values.length - 1) * step}
        cy={y(lastV)}
        r="4"
        className="mm-now"
      />
    </svg>
  );
}
