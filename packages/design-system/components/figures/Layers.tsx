import { useState, type MouseEvent } from "react";
import { count } from "../../lib/format";
import {
  bandPath,
  baseOf,
  dodge,
  indexAt,
  scaleFor,
  sharesOf,
  xOf,
  yOf,
  type Frame,
  type Point,
} from "../../lib/geometry";
import { FOLLOW } from "../../lib/sew";
import { useBox } from "../../lib/use-box";
import { useReading } from "../../lib/use-reading";
import { RELEASE, ZOOM, useStretch } from "../../lib/use-stretch";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { Follow } from "../ui/follow";
import { Band, Dates, Levels, Numbers, OpenEnds, type Open } from "./Axes";

export interface Layer {
  name: string;
  /** One number per period, or null as long as it is not known. */
  values: (number | null)[];
  /** A CSS colour, from lib/tones. */
  fill: string;
  /** Takes the people of this layer in a period. */
  onSelect?: (at: number) => void;
}

export interface LayersProps {
  /** From the ground up. Those with negative numbers are under it. */
  layers: Layer[];
  /** Each period in full: "week of Sep 14". */
  labels: string[];
  /** Each period as short as it gets: "Sep 14". */
  ticks: string[];
  /** What is counted: "events". */
  unit: string;
  format?: (value: number) => string;
  open?: Open;
  /** Looks closer at some periods, those that the pointer goes over while it is held down. */
  onStretch?: (first: number, last: number) => void;
  className?: string;
}

const NAMES = 218; // the column on the right
const NARROW = 700;
const ROW = 27; // a line of the legend, on a narrow screen
const FADED = "opacity-[0.28]";

const numbersOf = ({ values }: Layer) => values.map((value) => value ?? 0);
/** What takes the people of a layer in a period, when there are some. */
const doorOf = ({ values, onSelect }: Layer, at: number | null) =>
  onSelect && at !== null && values[at] ? () => onSelect(at) : undefined;
const isUnder = (values: number[]) => values.some((value) => value < 0);

/** The two sides of each layer. They pile up from the ground, or go down from it. */
function sidesOf(
  rows: number[][],
  frame: Frame,
): { top: Point[]; bottom: Point[] }[] {
  const above = new Array<number>(frame.count).fill(0);
  const under = [...above];
  return rows.map((row) => {
    const sums = isUnder(row) ? under : above;
    const line = () =>
      sums.map((sum, i): Point => [xOf(frame, i), yOf(frame, sum)]);
    const near = line();
    row.forEach((value, i) => {
      sums[i] += value;
    });
    return sums === under
      ? { top: near, bottom: line() }
      : { top: line(), bottom: near };
  });
}

function Bands({
  layers,
  frame,
  read,
  lit,
  onLight,
}: {
  layers: Layer[];
  frame: Frame;
  read: number | null;
  lit: number | null;
  onLight: (index: number) => void;
}) {
  const shares = useTween(
    layers.map((layer) => sharesOf(numbersOf(layer), frame)),
  );
  const sides = sidesOf(shares, { ...frame, max: 1 });
  const periodAt = ({ currentTarget, clientX }: MouseEvent<SVGPathElement>) =>
    indexAt(
      frame,
      clientX - currentTarget.ownerSVGElement!.getBoundingClientRect().left,
    );
  return (
    <g>
      {layers.map((layer, i) => (
        <path
          key={layer.name}
          d={bandPath(sides[i]?.top ?? [], sides[i]?.bottom ?? [])}
          style={{ fill: layer.fill }}
          strokeWidth={i ? 1.5 : 0}
          onPointerEnter={() => onLight(i)}
          onClick={(event) => doorOf(layer, periodAt(event))?.()}
          className={cn(
            "stroke-background transition-opacity duration-150",
            lit !== null && lit !== i && FADED,
            doorOf(layer, read) && "cursor-needle",
          )}
        >
          {doorOf(layer, read) && <title>{FOLLOW}</title>}
        </path>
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
  open,
  onStretch,
  className,
}: LayersProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const last = labels.length - 1;
  const { setRead, keys, ...reading } = useReading(labels.length, {
    shown: last,
  });
  const periodAt = ({ currentTarget, clientX }: MouseEvent) =>
    indexAt(frame, clientX - currentTarget.getBoundingClientRect().left);
  const { stretch, hold } = useStretch(periodAt, onStretch);
  const read = stretch ? null : reading.read;
  const [lit, setLit] = useState<number | null>(null);

  const small = width < NARROW;
  const at = read ?? last;
  const rows = layers.map(numbersOf);
  const totalOf = (rows: number[][]) =>
    labels.map((_, i) => rows.reduce((sum, row) => sum + (row[i] ?? 0), 0));
  const totals = totalOf(rows.filter((row) => !isUnder(row)));
  const deepest = -Math.min(0, ...totalOf(rows.filter(isUnder)));
  const scale = scaleFor(Math.max(...totals, 1));
  const legend = small ? 62 + Math.ceil(layers.length / 2) * ROW : 30;
  const whole: Frame = {
    left: small ? 0 : 52,
    top: 30,
    width: Math.max(1, width - (small ? 0 : 52 + NAMES)),
    height: Math.max(1, height - 30 - legend),
    count: labels.length,
    max: scale.top,
  };
  // What is under the ground is on the same scale as the rest.
  const share = scale.top / (scale.top + deepest);
  const frame = { ...whole, height: whole.height * share };
  const floor = baseOf(whole);
  const right = frame.left + frame.width;

  // On a phone the numbers of the side are over the first layers.
  const covered = Math.max(
    0,
    ...totals.filter((_, i) => small && xOf(frame, i) < 45),
  );
  const middles = sidesOf(rows, frame).map(
    ({ top, bottom }) => ((top[last]?.[1] ?? 0) + (bottom[last]?.[1] ?? 0)) / 2,
  );
  // The names, from the top down.
  const order = [
    ...[...rows.keys()].filter((i) => !isUnder(rows[i])).reverse(),
    ...[...rows.keys()].filter((i) => isUnder(rows[i])),
  ];
  const heights = dodge(
    order.map((i) => middles[i]),
    25,
    64,
    floor - 10,
  );
  const places = layers.map((_, i) => heights[order.indexOf(i)]);

  const canHold = read !== null && onStretch && !small;
  const hint = stretch ? RELEASE : canHold ? ZOOM : undefined;

  const leave = () => {
    setRead(null);
    setLit(null);
  };

  return (
    <div
      ref={ref}
      role="group"
      aria-label={`${unit} over time. Left and right arrows read each period`}
      {...keys}
      className={cn("relative h-full min-w-0", className)}
    >
      {width > 0 && height > 0 && labels.length > 0 && (
        <>
          <svg
            width={width}
            height={height}
            aria-hidden="true"
            className={cn(
              "absolute inset-0 block touch-pan-y select-none overflow-visible",
              stretch && "cursor-ew-resize",
            )}
            {...hold}
            onPointerMove={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              const x = event.clientX - box.left;
              if (x < frame.left - 10 || x > right + 12) return leave();
              setRead(periodAt(event));
            }}
            onPointerLeave={leave}
          >
            {stretch && <Band isHeld frame={whole} stretch={stretch} />}
            <Levels frame={frame} scale={scale} />
            <Bands
              layers={layers}
              frame={frame}
              read={read}
              lit={stretch ? null : lit}
              onLight={setLit}
            />
            <OpenEnds frame={whole} open={open} />
            <Numbers
              frame={frame}
              scale={scale}
              format={format}
              small={small}
              covered={covered}
            />
            <Dates
              frame={whole}
              ticks={ticks}
              room={small ? 66 : 78}
              open={open}
            />
            {read !== null && (
              <path
                d={`M${xOf(frame, at)} ${frame.top - 8}V${floor}`}
                className="pointer-events-none stroke-foreground"
                strokeWidth={1.5}
              />
            )}
          </svg>

          <div
            className="absolute"
            style={
              small
                ? { top: floor + 32, left: 0, right: 0 }
                : { left: right, width: NAMES, top: 0, height }
            }
            onPointerLeave={() => setLit(null)}
          >
            <p
              aria-live="polite"
              className={cn(
                "text-[13px] text-faint",
                small ? "mb-1.5" : "absolute left-7 right-0 top-0",
                !stretch && "whitespace-nowrap",
              )}
            >
              {stretch ? (
                `${labels[stretch[0]]} to ${labels[stretch[1]]}`
              ) : (
                <>
                  <b className="text-[15px] font-[640] text-foreground">
                    {format(totals[at])}
                  </b>{" "}
                  <span>{`${unit}, ${labels[at]}`}</span>
                </>
              )}
              {hint && (
                <span
                  aria-hidden="true"
                  className={cn(
                    small ? "before:mx-1.5 before:content-['·']" : "block",
                    hint === ZOOM && "pointer-coarse:hidden",
                  )}
                >
                  {hint}
                </span>
              )}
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
              {order.map((i) => {
                const layer = layers[i];
                const value = layer.values[at];
                return (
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
                    {!stretch && (
                      <b className="ml-auto font-medium text-muted-foreground">
                        <Follow onSelect={doorOf(layer, at)}>
                          {value === null ? "–" : format(Math.abs(value ?? 0))}
                        </Follow>
                      </b>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
