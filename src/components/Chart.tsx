import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** One line of a chart. Points are in data units, oldest first. */
export interface ChartSeries {
  id: string;
  points: { t: number; v: number }[];
  /** "lead" is the line to read; "quiet" is a dashed reference beside it. */
  tone: "lead" | "quiet";
  /** Draw as steps (a value that holds until it changes). */
  step?: boolean;
}

/** A level across the whole chart, with a word at its end. */
export interface ChartLine {
  v: number;
  label?: string;
  /** Where the word sits. */
  at?: "left" | "right";
}

/** A shaded range of values, with a word in it. */
export interface ChartBand {
  from: number;
  to: number;
  label?: string;
}

/** Part of a marker's label; `tone` colours only that part. */
export interface LabelPart {
  text: string;
  tone?: "up" | "down" | "signal";
}

/** A dot on the chart: a trade, or a signal. */
export interface ChartMarker {
  id: string;
  t: number;
  v: number;
  /** Filled: an order that was filled. Hollow: anything else. */
  filled: boolean;
  /** The one current signal is the only marker in colour. */
  current?: boolean;
  /** Put the label under the dot if it fits there (a buy, under the line). */
  below?: boolean;
  /** Shown beside the dot when there is room; always in its tooltip. */
  label?: LabelPart[];
  title: string;
}

export interface ChartProps {
  /** What a screen reader hears instead of the picture. */
  label: string;
  height: number;
  x: [number, number];
  y: [number, number];
  series: ChartSeries[];
  lines?: ChartLine[];
  bands?: ChartBand[];
  markers?: ChartMarker[];
  /** Where the line is right now: a dot that pulses gently. */
  now?: { t: number; v: number } | null;
  /** Values that get a grid line and a number at the right edge. */
  yTicks: number[];
  formatY: (value: number) => string;
  /** Words along the bottom. */
  xLabels: { t: number; text: string }[];
  /** Shown in place of the lines when there is nothing to draw. */
  empty?: string;
}

const PAD = { top: 14, right: 58, bottom: 26, left: 8 };
/** About what one character of a 13px label takes. */
const CHAR_PX = 7.3;

/** The width of an element, kept up to date. Zero until first measured. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    setWidth(node.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * A line chart drawn by hand in SVG. It is as wide as its box and exactly
 * `height` tall, whatever the data, so nothing around it ever moves; its
 * axes are given, not worked out from the points, for the same reason.
 * Lines are thin and grey: the only colour is the current signal's marker
 * and the UP/DOWN words in labels.
 */
export function Chart(props: ChartProps) {
  const [ref, width] = useWidth();
  return (
    <div ref={ref} className="chart" style={{ height: props.height }}>
      {width > 0 && <Drawing {...props} width={width} />}
    </div>
  );
}

function Drawing({
  label,
  width,
  height,
  x,
  y,
  series,
  lines = [],
  bands = [],
  markers = [],
  now = null,
  yTicks,
  formatY,
  xLabels,
  empty,
}: ChartProps & { width: number }) {
  const left = PAD.left;
  const right = width - PAD.right;
  const top = PAD.top;
  const bottom = height - PAD.bottom;
  const spanX = x[1] - x[0] || 1;
  const spanY = y[1] - y[0] || 1;
  const px = (t: number) => left + ((t - x[0]) / spanX) * (right - left);
  const py = (v: number) => bottom - ((v - y[0]) / spanY) * (bottom - top);
  const clampY = (v: number) => Math.min(bottom, Math.max(top, py(v)));
  const round = (n: number) => Math.round(n * 10) / 10;

  const path = (line: ChartSeries) => {
    let d = "";
    let previous: number | null = null;
    for (const point of line.points) {
      const cx = round(px(point.t));
      const cy = round(clampY(point.v));
      if (previous === null) d += `M${cx} ${cy}`;
      else if (line.step) d += `H${cx}V${cy}`;
      else d += `L${cx} ${cy}`;
      previous = cy;
    }
    return d;
  };

  // Labels that would sit on top of one another are left out; the dot
  // and its tooltip stay.
  const taken: { x0: number; x1: number; y: number }[] = [];
  const placed = [...markers]
    // The current signal and filled orders get their labels first.
    .sort(
      (a, b) =>
        Number(b.current ?? false) - Number(a.current ?? false) ||
        Number(b.filled) - Number(a.filled) ||
        b.t - a.t,
    )
    .map((marker) => {
      const cx = px(marker.t);
      const cy = clampY(marker.v);
      let text: {
        x: number;
        y: number;
        anchor: "start" | "middle" | "end";
      } | null = null;
      if (marker.label) {
        const chars = marker.label.reduce((n, part) => n + part.text.length, 0);
        const w = chars * CHAR_PX;
        const anchor =
          cx - w / 2 < left ? "start" : cx + w / 2 > right ? "end" : "middle";
        const x0 =
          anchor === "start" ? cx : anchor === "end" ? cx - w : cx - w / 2;
        // On its preferred side of the dot when there is room, else the other.
        const options = (
          marker.below ? [cy + 22, cy - 12] : [cy - 12, cy + 22]
        ).filter((ty) => ty > top + 8 && ty < bottom - 2);
        for (const ty of options) {
          const clash = taken.some(
            (box) =>
              Math.abs(box.y - ty) < 16 &&
              x0 < box.x1 + 8 &&
              x0 + w > box.x0 - 8,
          );
          if (!clash) {
            taken.push({ x0, x1: x0 + w, y: ty });
            text = { x: cx, y: ty, anchor };
            break;
          }
        }
      }
      return { marker, cx, cy, text };
    })
    // Draw oldest first, so the newest is on top.
    .reverse();

  const drawn = series.some((line) => line.points.length > 0);

  return (
    <svg
      role="img"
      aria-label={label}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
    >
      {bands.map((band) => {
        const y0 = clampY(band.to);
        const y1 = clampY(band.from);
        return (
          <g key={`${band.from}-${band.to}`}>
            <rect
              className="chart-band"
              x={left}
              y={y0}
              width={right - left}
              height={Math.max(0, y1 - y0)}
            />
            {band.label && y1 - y0 > 18 && (
              <text className="chart-note" x={left + 8} y={y1 - 8}>
                {band.label}
              </text>
            )}
          </g>
        );
      })}
      {yTicks.map((tick) => (
        <g key={tick}>
          <line
            className="chart-grid"
            x1={left}
            x2={right}
            y1={round(py(tick))}
            y2={round(py(tick))}
          />
          <text
            className="chart-axis"
            x={width - 2}
            y={py(tick) + 4}
            textAnchor="end"
          >
            {formatY(tick)}
          </text>
        </g>
      ))}
      {xLabels.map((tick, index) => (
        <text
          key={tick.t}
          className="chart-axis"
          x={px(tick.t)}
          y={height - 6}
          textAnchor={
            index === 0
              ? "start"
              : index === xLabels.length - 1
                ? "end"
                : "middle"
          }
        >
          {tick.text}
        </text>
      ))}
      {lines.map((line) => (
        <g key={`${line.v}-${line.label}`}>
          <line
            className="chart-level"
            x1={left}
            x2={right}
            y1={round(clampY(line.v))}
            y2={round(clampY(line.v))}
          />
          {line.label && (
            <text
              className="chart-note"
              x={line.at === "right" ? right - 6 : left + 8}
              y={clampY(line.v) - 7}
              textAnchor={line.at === "right" ? "end" : "start"}
            >
              {line.label}
            </text>
          )}
        </g>
      ))}
      {series.map((line) => (
        <path
          key={line.id}
          className={`chart-line ${line.tone}`}
          d={path(line)}
        />
      ))}
      {!drawn && empty && (
        <text
          className="chart-note"
          x={(left + right) / 2}
          y={(top + bottom) / 2}
          textAnchor="middle"
        >
          {empty}
        </text>
      )}
      {now && (
        <g aria-hidden="true">
          <circle
            className="chart-now-ring"
            cx={px(now.t)}
            cy={clampY(now.v)}
            r={9}
          />
          <circle
            className="chart-now"
            cx={px(now.t)}
            cy={clampY(now.v)}
            r={3}
          />
        </g>
      )}
      {placed.map(({ marker, cx, cy, text }) => (
        <g key={marker.id}>
          <title>{marker.title}</title>
          {marker.current && (
            <circle className="chart-halo" cx={cx} cy={cy} r={11} />
          )}
          <circle
            className={`chart-dot ${marker.filled ? "filled" : "hollow"} ${marker.current ? "current" : ""}`}
            cx={cx}
            cy={cy}
            r={marker.filled ? 4.5 : 5}
          />
          {text && marker.label && (
            <text
              className={`chart-tag ${marker.current ? "current" : ""}`}
              x={text.x}
              y={text.y}
              textAnchor={text.anchor}
            >
              {marker.label.map((part, index) => (
                <tspan key={index} className={part.tone ?? ""}>
                  {part.text}
                </tspan>
              ))}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

/** A chart in its panel: a title, a legend, and the drawing. */
export function ChartPanel({
  title,
  legend,
  children,
}: {
  title: ReactNode;
  legend?: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className="t-panel chart-panel">
      <figcaption>
        <span>{title}</span>
        {legend && <span className="chart-legend">{legend}</span>}
      </figcaption>
      {children}
    </figure>
  );
}

/** A legend entry: a short sample of the line, and its name. */
export function LegendKey({
  kind,
  children,
}: {
  kind: "lead" | "quiet" | "filled" | "hollow";
  children: ReactNode;
}) {
  return (
    <span className="legend-key">
      <span className={`legend-mark ${kind}`} aria-hidden="true" />
      {children}
    </span>
  );
}
