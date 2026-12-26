import {
  bandPath,
  linePath,
  type flagOf,
  type Point,
} from "../../lib/geometry";
import { cn } from "../../lib/utils";
import { HALO, type Open } from "./Axes";

/**
 * How a number moves. A period that is not whole is no rise and no fall: the
 * curve goes to it in dashes.
 */
export function Curve({
  points,
  base,
  open = { first: false, last: false },
  colour = "hsl(var(--data))",
}: {
  points: Point[];
  /** Where zero is. */
  base: number;
  open?: Open;
  colour?: string;
}) {
  const whole = points.slice(open.first ? 1 : 0, open.last ? -1 : undefined);
  const cut = [
    ...(open.first ? [points.slice(0, 2)] : []),
    ...(open.last ? [points.slice(-2).reverse()] : []),
  ];
  return (
    <g style={{ stroke: colour }} className="fill-none">
      <path
        d={bandPath(
          whole,
          whole.map(([x]) => [x, base]),
        )}
        style={{ fill: colour, stroke: "none" }}
        opacity={0.13}
      />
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
