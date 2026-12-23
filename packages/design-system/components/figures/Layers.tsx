import { useState, type KeyboardEvent } from "react";
import { count } from "../../lib/format";
import {
  bandPath,
  baseOf,
  dodge,
  flagOn,
  indexAt,
  scaleFor,
  xOf,
  yOf,
  type Frame,
  type Point,
} from "../../lib/geometry";
import { useBox } from "../../lib/use-box";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { Dates, Levels, Numbers, OpenEnds, type OpenEndsProps } from "./Axes";

export interface Layer {
  name: string;
  /** One number per period. */
  values: number[];
  /** A CSS colour, from lib/tones. */
  fill: string;
}

export interface LayersProps {
  /** From the ground up. */
  layers: Layer[];
  /** Each period in full: "week of Sep 14". */
  labels: string[];
  /** Each period as short as it gets: "Sep 14". */
  ticks: string[];
  /** What is counted: "events". */
  unit: string;
  format?: (value: number) => string;
  /** The one thing to look at. */
  mark?: { at: number; text: string };
  open?: OpenEndsProps["open"];
  className?: string;
}

const NAMES = 218; // the column on the right
const NARROW = 700;
const ROW = 27; // a line of the legend, on a narrow screen
const FADED = "opacity-[0.28]";
const LETTER = 7; // about as wide as that, in the words of a flag

/** Running totals: the top of each layer, then the ground under the first one. */
function edges(rows: number[][], frame: Frame): Point[][] {
  const sums = new Array<number>(frame.count).fill(0);
  const line = () =>
    sums.map((sum, i): Point => [xOf(frame, i), yOf(frame, sum)]);
  const lines = [line()];
  for (const row of rows) {
    row.forEach((value, i) => {
      sums[i] += value;
    });
    lines.push(line());
  }
  return lines;
}

function Bands({
  layers,
  frame,
  lit,
  onLight,
}: {
  layers: Layer[];
  frame: Frame;
  lit: number | null;
  onLight: (index: number) => void;
}) {
  const lines = edges(useTween(layers.map((layer) => layer.values)), frame);
  return (
    <g>
      {layers.map((layer, i) => (
        <path
          key={layer.name}
          d={bandPath(lines[i + 1] ?? [], lines[i])}
          style={{ fill: layer.fill }}
          strokeWidth={i ? 1.5 : 0}
          onPointerEnter={() => onLight(i)}
          className={cn(
            "stroke-background transition-opacity duration-150",
            lit !== null && lit !== i && FADED,
          )}
        />
      ))}
    </g>
  );
}

/** What adds up: one layer per value, one on top of the other. */
export function Layers({
  layers,
  labels,
  ticks,
  unit,
  format = count,
  mark,
  open,
  className,
}: LayersProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const [read, setRead] = useState<number | null>(null);
  const [lit, setLit] = useState<number | null>(null);

  const small = width < NARROW;
  const last = labels.length - 1;
  const at = Math.min(read ?? last, last);
  const totals = labels.map((_, i) =>
    layers.reduce((sum, layer) => sum + (layer.values[i] ?? 0), 0),
  );
  const scale = scaleFor(Math.max(...totals, 1));
  const legend = small ? 62 + Math.ceil(layers.length / 2) * ROW : 30;
  const frame: Frame = {
    left: small ? 0 : 52,
    top: 30,
    width: Math.max(1, width - (small ? 0 : 52 + NAMES)),
    height: Math.max(1, height - 30 - legend),
    count: labels.length,
    max: scale.top,
  };
  const base = baseOf(frame);
  const right = frame.left + frame.width;

  const ends = edges(
    layers.map((layer) => layer.values),
    frame,
  );
  const line = ends[layers.length];
  const point = mark && line[mark.at];
  const flag = point && {
    point,
    text: mark.text,
    words: flagOn(line, mark.at, 13 + mark.text.length * LETTER, frame),
  };
  // On a phone the numbers of the side are over the first layers, and a flag there.
  const beside = small ? line.filter(([x]) => x < 45) : [];
  const tops = beside.map(([, y]) => y);
  if (flag && beside.includes(flag.point)) tops.push(flag.words.y - 7);
  const covered = ((base - Math.min(base, ...tops)) / frame.height) * frame.max;
  const middles = layers.map(
    (_, i) => ((ends[i][last]?.[1] ?? 0) + (ends[i + 1][last]?.[1] ?? 0)) / 2,
  );
  const places = dodge([...middles].reverse(), 25, 64, base - 10).reverse();

  const leave = () => {
    setRead(null);
    setLit(null);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setRead(Math.min(last, Math.max(0, at + step)));
  };

  return (
    <div
      ref={ref}
      role="group"
      aria-label={`${unit} over time. Left and right arrows read each period`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onBlur={leave}
      className={cn("relative h-full min-w-0", className)}
    >
      {width > 0 && height > 0 && labels.length > 0 && (
        <>
          <svg
            width={width}
            height={height}
            aria-hidden="true"
            className="absolute inset-0 block touch-pan-y overflow-visible"
            onPointerMove={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              const x = event.clientX - box.left;
              if (x < frame.left - 10 || x > right + 12) return leave();
              setRead(indexAt(frame, x));
            }}
            onPointerLeave={leave}
          >
            <Levels frame={frame} scale={scale} />
            <Bands layers={layers} frame={frame} lit={lit} onLight={setLit} />
            <OpenEnds frame={frame} open={open} />
            <Numbers
              frame={frame}
              scale={scale}
              format={format}
              small={small}
              covered={covered}
            />
            <Dates frame={frame} ticks={ticks} room={small ? 66 : 78} />
            {flag && read === null && <Mark {...flag} />}
            {read !== null && (
              <path
                d={`M${xOf(frame, at)} ${frame.top - 8}V${base}`}
                className="pointer-events-none stroke-foreground"
                strokeWidth={1.5}
              />
            )}
          </svg>

          <div
            className="absolute"
            style={
              small
                ? { top: base + 32, left: 0, right: 0 }
                : { left: right, width: NAMES, top: 0, height }
            }
            onPointerLeave={() => setLit(null)}
          >
            <p
              aria-live="polite"
              className={cn(
                "whitespace-nowrap text-[13px] text-faint",
                small ? "mb-1.5" : "absolute left-7 top-0",
              )}
            >
              <b className="text-[15px] font-[640] text-foreground">
                {format(totals[at])}
              </b>{" "}
              <span>{`${unit}, ${labels[at]}`}</span>
            </p>
            {!small && (
              <svg
                width={26}
                height={height}
                aria-hidden="true"
                className="absolute left-0 top-0 overflow-visible"
              >
                {layers.map((layer, i) => (
                  <path
                    key={layer.name}
                    d={`M2 ${middles[i]}C12 ${middles[i]} 12 ${places[i]} 22 ${places[i]}`}
                    className="fill-none stroke-mark"
                  />
                ))}
              </svg>
            )}
            <ul className={cn(small && "grid grid-cols-2 gap-x-[18px]")}>
              {layers
                .map((layer, i) => (
                  <li
                    key={layer.name}
                    title={layer.name}
                    style={small ? undefined : { top: places[i] }}
                    onPointerEnter={() => setLit(i)}
                    className={cn(
                      "flex items-center gap-2 font-medium transition-opacity duration-150",
                      small
                        ? "h-[27px] text-[13px]"
                        : "absolute left-7 right-0 h-6 -translate-y-1/2 text-[13.5px]",
                      lit !== null && lit !== i && FADED,
                    )}
                  >
                    <i
                      className="size-[9px] shrink-0 rounded-[2px]"
                      style={{ background: layer.fill }}
                    />
                    <span className="truncate">{layer.name}</span>
                    <b className="ml-auto font-medium text-muted-foreground">
                      {format(layer.values[at] ?? 0)}
                    </b>
                  </li>
                ))
                .reverse()}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

/** A flag planted on the curve, in the warm colour. */
function Mark({
  point: [x, y],
  text,
  words,
}: {
  point: Point;
  text: string;
  words: ReturnType<typeof flagOn>;
}) {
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
        className="fill-foreground text-[13px] font-semibold"
      >
        {text}
      </text>
    </g>
  );
}
