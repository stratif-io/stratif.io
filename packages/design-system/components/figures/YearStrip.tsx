import { useId, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { bandPath, type Point } from "../../lib/geometry";
import { useBox } from "../../lib/use-box";
import { cn } from "../../lib/utils";

export interface YearStripProps {
  /** One number per week, the oldest first. */
  values: number[];
  /** Days from one side to the other: seven for each number. */
  days: number;
  /** First and last day of the window, both inside it. */
  from: number;
  to: number;
  /** Names along the bottom, by day. */
  marks: { at: number; label: string }[];
  /** `done` is false while the hand is still moving. */
  onChange: (from: number, to: number, done: boolean) => void;
  className?: string;
}

const WEEK = 7;
const FOOT = 20;
const GRAB = 14; // pixels on each side of a handle
const wholeWeeks = (days: number) => Math.round(days / WEEK) * WEEK;
const within = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

type Grip = "start" | "end" | "move";
interface Drag {
  grip: Grip;
  origin: number;
  from: number;
  end: number;
}

/** A year of data, and the window to look through. */
export function YearStrip({
  values,
  days,
  from,
  to,
  marks,
  onChange,
  className,
}: YearStripProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const clip = useId();
  const drag = useRef<Drag | null>(null);

  const base = height - FOOT;
  const most = Math.max(1, ...values);
  const x = (day: number) => (within(day, 0, days) / days) * width;
  const curve = values.map((value, i): Point => [
    (i / Math.max(1, values.length - 1)) * width,
    base - (value / most) * (base - 5),
  ]);
  const area = bandPath(
    curve,
    curve.map(([px]) => [px, base]),
  );
  const left = x(from);
  const right = x(to + 1);
  const middle = (left + right) / 2; // no further, or a handle would cover the other one

  const dayAt = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return ((event.clientX - box.left) / Math.max(1, box.width)) * days;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const day = dayAt(event);
    const end = to + 1;
    const grip = (event.target as SVGElement).dataset.grip as Grip | undefined;
    const inside = day > from && day < end;
    if (!grip && !inside) {
      const length = end - from;
      const start = within(wholeWeeks(day - length / 2), 0, days - length);
      return onChange(start, start + length - 1, true);
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { grip: grip ?? "move", origin: day, from, end };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const { grip, origin, from: start, end } = drag.current;
    const moved = dayAt(event) - origin;
    const length = end - start;
    let next: [number, number];
    if (grip === "move") {
      const a = within(wholeWeeks(start + moved), 0, days - length);
      next = [a, a + length - 1];
    } else if (grip === "start") {
      next = [within(wholeWeeks(start + moved), 0, end - WEEK), end - 1];
    } else {
      next = [start, within(wholeWeeks(end + moved), start + WEEK, days) - 1];
    }
    if (next[0] !== from || next[1] !== to) onChange(next[0], next[1], false);
  };

  const release = () => {
    if (!drag.current) return;
    drag.current = null;
    onChange(from, to, true);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -WEEK, ArrowRight: WEEK }[event.key];
    if (!step) return;
    event.preventDefault();
    if (event.shiftKey) {
      const end = within(to + step, from + WEEK - 1, days - 1);
      if (end !== to) onChange(from, end, true);
    } else if (from + step >= 0 && to + step < days) {
      onChange(from + step, to + step, true);
    }
  };

  return (
    <div
      ref={ref}
      role="group"
      tabIndex={0}
      aria-label="Period. Left and right arrows move it by one week. With Shift, they change its end"
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
      className={cn(
        "relative h-[104px] cursor-pointer touch-none select-none",
        className,
      )}
    >
      {width > 0 && height > 0 && (
        <svg
          width={width}
          height={height}
          aria-hidden="true"
          className="block overflow-visible"
        >
          <clipPath id={clip}>
            <rect x={left} width={right - left} height={base} />
          </clipPath>
          <path d={area} className="fill-selected" />
          <rect
            x={left}
            width={right - left}
            height={base}
            className="cursor-grab fill-data/10"
          />
          <path
            d={area}
            clipPath={`url(#${clip})`}
            className="pointer-events-none fill-data"
          />
          {marks
            .filter((_, i) => width > 540 || i % 2 === 0)
            .map(({ at, label }) => (
              <text
                key={at}
                x={x(at)}
                y={height - 4}
                className="fill-faint text-xs font-medium"
              >
                {label}
              </text>
            ))}
          {(
            [
              ["start", left, left - GRAB, Math.min(left + GRAB, middle)],
              ["end", right, Math.max(right - GRAB, middle), right + GRAB],
            ] as const
          ).map(([grip, at, low, high]) => (
            <g key={grip} className="cursor-ew-resize">
              <rect
                x={at - 5}
                y={base / 2 - 13}
                width={10}
                height={26}
                rx={5}
                strokeWidth={2}
                className="fill-foreground stroke-background"
              />
              <rect
                data-grip={grip}
                x={low}
                width={high - low}
                height={base}
                className="fill-transparent"
              />
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
