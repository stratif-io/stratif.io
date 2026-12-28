import { useId, useState } from "react";
import {
  bandPath,
  linePath,
  type flagOf,
  type Point,
} from "../../lib/geometry";
import type { Stretch } from "../../lib/use-stretch";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { HALO, type Open } from "./Axes";

interface CurveProps {
  points: Point[];
  /** The points from the first number to the last one: most often, all of them. */
  known?: Stretch;
  /** Where zero is. */
  base: number;
  open?: Open;
  colour?: string;
  /** The part to look at. */
  lit?: Stretch | null;
}

const WHOLE = { first: false, last: false };

/** The surface between a part of the curve and zero. */
const under = (part: Point[], base: number) =>
  bandPath(
    part,
    part.map(([x]) => [x, base]),
  );

/**
 * How a number moves. A period that is not whole is no rise and no fall: the
 * curve goes to it in dashes.
 */
export function Curve({
  points,
  known: [first, last] = [0, points.length - 1],
  base,
  open: ends = WHOLE,
  colour = "hsl(var(--data))",
  lit = null,
}: CurveProps) {
  const open = {
    first: ends.first && first === 0,
    last: ends.last && last === points.length - 1,
  };
  const line = points.slice(first, last + 1);
  const whole = line.slice(open.first ? 1 : 0, open.last ? -1 : undefined);
  const cut = [
    ...(open.first ? [line.slice(0, 2)] : []),
    ...(open.last ? [line.slice(-2).reverse()] : []),
  ];
  return (
    <g style={{ stroke: colour }} className="fill-none">
      <path
        d={under(whole, base)}
        style={{ fill: colour, stroke: "none" }}
        opacity={0.13}
      />
      <Light {...{ points, whole, base, open, colour, lit }} />
      <path d={linePath(whole)} strokeWidth={2.25} />
      {whole.length === 1 && (
        <circle cx={whole[0][0]} cy={whole[0][1]} r={3} strokeWidth={2.25} />
      )}
      {cut.map(([end, next], i) => (
        <g key={i} strokeWidth={1.75}>
          {next && <path d={linePath([end, next])} strokeDasharray="3 4" />}
          <circle cx={end[0]} cy={end[1]} r={4} className="fill-background" />
        </g>
      ))}
    </g>
  );
}

/** Lights a part of the curve, and moves from one part to the next. */
function Light({
  points,
  whole,
  base,
  open,
  colour,
  lit,
}: Required<Omit<CurveProps, "known">> & { whole: Point[] }) {
  const id = useId();
  // It goes away from where it was, if the curve still goes that far.
  const [kept, setKept] = useState(lit);
  if (lit && String(lit) !== String(kept)) setKept(lit);
  const shown = kept && kept[1] < points.length ? kept : null;
  const [first, last] = shown ?? [0, 0];
  const middle = (i: number, j: number) =>
    ((points[i] ?? points[j])[0] + (points[j] ?? points[i])[0]) / 2;
  const [[left, right]] = useTween([
    points.length ? [middle(first - 1, first), middle(last, last + 1)] : [0, 0],
  ]);
  if (!shown) return null;
  const parts = [
    whole,
    // The dashes have no surface, unless they are what we look at.
    ...(open.first && first === 0 ? [points.slice(0, 2)] : []),
    ...(open.last && last === points.length - 1 ? [points.slice(-2)] : []),
  ];
  return (
    <g
      data-lit={lit?.join("-")}
      clipPath={`url(#${id})`}
      className={cn(
        "transition-opacity duration-300",
        lit ? "starting:opacity-0" : "opacity-0",
      )}
    >
      <clipPath id={id}>
        <rect x={left} y={-10} width={right - left} height={base + 10} />
      </clipPath>
      <path
        d={parts.map((part) => under(part, base)).join("")}
        style={{ fill: colour, stroke: "none" }}
        opacity={0.3}
      />
      <path d={linePath(whole)} strokeWidth={4} />
    </g>
  );
}

/** A flag planted on a curve, in the warm colour. */
export function Flag({
  point: [x, y],
  text,
  words,
}: ReturnType<typeof flagOf>) {
  return (
    <g className="pointer-events-none">
      <path
        d={`M${x} ${y - 6}V${words.y - 12}`}
        className="stroke-hot"
        strokeWidth={1.5}
      />
      <circle
        cx={x}
        cy={y}
        r={4.5}
        className="fill-hot stroke-background"
        strokeWidth={2}
      />
      <text
        x={x + (words.flip ? -9 : 9)}
        y={words.y}
        textAnchor={words.flip ? "end" : "start"}
        className={cn("fill-foreground text-[13px] font-semibold", HALO)}
      >
        {text}
      </text>
    </g>
  );
}
