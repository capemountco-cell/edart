import { useEffect, useRef, useState } from "react";

/** True when the Mac is set to reduce motion: then nothing here animates. */
export function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** How long a number takes to reach its new value. */
const TWEEN_MS = 300;
/** How long a chart's line takes to reach a new point: one beat of the feed. */
export const GLIDE_MS = 950;

/**
 * `target`, reached over `ms` instead of at once. A first value, a missing
 * one and reduced motion are shown as they are.
 */
export function useTween(
  target: number | null,
  ms = TWEEN_MS,
  ease: (x: number) => number = (x) => 1 - (1 - x) ** 3,
): number | null {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (
      target === null ||
      start === null ||
      start === target ||
      reducedMotion()
    ) {
      from.current = target;
      setShown(target);
      return;
    }
    let frame = 0;
    const began = performance.now();
    const step = (time: number) => {
      const part = Math.min(1, (time - began) / ms);
      const value = start + (target - start) * ease(part);
      from.current = value;
      setShown(value);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // `ease` is a constant of its caller, so it isn't a reason to restart.
  }, [target, ms]);
  return shown;
}

const UP = "#74c690";
const DOWN = "#e08a8a";

/**
 * A number that moves to its new value in a moment instead of jumping.
 * With `flash`, it also takes the muted green or red for a second when it
 * goes up or down, then settles back to its own colour. Its box doesn't
 * change: the digits are tabular.
 */
export function Num({
  value,
  format,
  flash = false,
  empty = "—",
}: {
  value: number | null | undefined;
  format: (value: number) => string;
  flash?: boolean;
  empty?: string;
}) {
  const target = value ?? null;
  const shown = useTween(target);
  const node = useRef<HTMLSpanElement>(null);
  const before = useRef(target);
  useEffect(() => {
    const was = before.current;
    before.current = target;
    if (!flash || was === null || target === null || was === target) return;
    if (reducedMotion() || typeof node.current?.animate !== "function") return;
    node.current.animate([{ color: target > was ? UP : DOWN }, {}], {
      duration: 900,
      easing: "ease-out",
    });
  }, [target, flash]);
  return (
    <span ref={node} className="t-num">
      {shown === null ? empty : format(shown)}
    </span>
  );
}

/**
 * The end of a chart's line, sliding to each new point instead of
 * jumping: give it the points, get back the points to draw. A new market
 * (the line starts over or leaps in time) is shown at once.
 */
export function useGlide<P extends { t: number; v: number }>(
  points: P[],
): { t: number; v: number }[] {
  const last = points[points.length - 1] ?? null;
  const head = useRef<{ t: number; v: number } | null>(last);
  const far =
    last !== null &&
    head.current !== null &&
    (last.t < head.current.t || last.t - head.current.t > 20);
  if (last === null || far) head.current = last;
  const linear = (x: number) => x;
  const t = useTween(far ? null : (last?.t ?? null), GLIDE_MS, linear);
  const v = useTween(far ? null : (last?.v ?? null), GLIDE_MS, linear);
  if (last === null) return points;
  const tip = { t: t ?? last.t, v: v ?? last.v };
  head.current = tip;
  return [...points.filter((p) => p.t < tip.t), tip];
}
