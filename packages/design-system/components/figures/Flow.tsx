import { count, inPeople, percent } from "../../lib/format";
import { FOLLOW } from "../../lib/sew";
import { useBox } from "../../lib/use-box";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { Follow } from "../ui/follow";
import { Name } from "./Name";

export interface FlowStep {
  name: string;
  /** People who got this far. */
  users: number;
  /** People who did the step before, and not this one. */
  lost: number;
}

export interface FlowProps {
  steps: FlowStep[];
  /** The step before which most people stop, or -1. */
  worst: number;
  /** Takes the people who did a step, or those who stopped before it. */
  onSelect?: (step: number, isLost: boolean) => void;
  className?: string;
}

const NARROW = 620;
const FLAT = 0.6; // how much of a column stays level before it goes down

const kept = (steps: FlowStep[], k: number) =>
  steps[k - 1].users ? steps[k].users / steps[k - 1].users : 0;

const ofTheStepBefore = (steps: FlowStep[], k: number) =>
  k ? `${percent(kept(steps, k))} of the step before` : "people start here";

const stepName = (steps: FlowStep[], k: number) =>
  `step ${k + 1}, “${steps[k].name}”`;

/** How many people did a step. */
function Reached({
  steps,
  k,
  onSelect,
}: Pick<FlowProps, "steps" | "onSelect"> & { k: number }) {
  const { users } = steps[k];
  return (
    <Follow
      label={`Follow the ${inPeople(users)} of ${stepName(steps, k)}`}
      onSelect={onSelect && users > 0 ? () => onSelect(k, false) : undefined}
      className="decoration-2"
    >
      {count(users)}
    </Follow>
  );
}

const lostName = (steps: FlowStep[], k: number) =>
  `Follow the ${inPeople(steps[k].lost)} who stopped before ${stepName(steps, k)}`;

/** A layer of people that gets thinner at each step. */
export function Flow({ steps, worst, onSelect, className }: FlowProps) {
  const { ref, width } = useBox<HTMLDivElement>();
  return (
    <div ref={ref} className={cn("flex h-full min-w-0 flex-col", className)}>
      {width > 0 &&
        (width < NARROW ? (
          <StepList {...{ steps, worst, onSelect }} />
        ) : (
          <>
            <ol
              className="mb-3.5 grid"
              style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }}
            >
              {steps.map((step, k) => (
                // The numbers are on one line, however long the names are.
                <li
                  key={k}
                  className="row-span-3 grid min-w-0 grid-rows-subgrid pr-[18px]"
                >
                  <span className="self-end text-[15px]/5 font-semibold wrap-anywhere">
                    <Name of={step.name} />
                  </span>
                  <b className="type-number block">
                    <Reached {...{ steps, k, onSelect }} />
                  </b>
                  <small
                    className={cn(
                      "text-[13px]",
                      k === worst
                        ? "font-semibold text-hot-ink"
                        : "text-muted-foreground",
                    )}
                  >
                    {ofTheStepBefore(steps, k)}
                  </small>
                </li>
              ))}
            </ol>
            <FlowShape {...{ steps, worst, onSelect }} words />
          </>
        ))}
    </div>
  );
}

/** The same shape without its words, for a page that shows several figures. */
export function MiniFlow({ steps, worst, className }: FlowProps) {
  return (
    <div
      role="img"
      aria-label={steps.map((s) => `${s.name}: ${count(s.users)}`).join(", ")}
      className={cn("min-w-0", className)}
    >
      <div className="flex h-[138px]">
        <FlowShape steps={steps} worst={worst} />
      </div>
      <p aria-hidden="true" className="mt-[7px] flex text-xs text-faint">
        {steps.map((step, k) => (
          <span key={k} className="flex-1 truncate pr-1.5">
            {count(step.users)}
          </span>
        ))}
      </p>
    </div>
  );
}

type Drawn = Pick<FlowProps, "steps" | "worst" | "onSelect">;

function StepList({ steps, worst, onSelect }: Drawn) {
  const most = Math.max(1, steps[0]?.users ?? 1);
  return (
    <ol className="grid gap-[22px]">
      {steps.map((step, k) => (
        <li key={k}>
          <p className="flex items-baseline justify-between gap-4 text-base font-semibold">
            <span className="min-w-0 wrap-anywhere">
              <Name of={step.name} />
            </span>
            <b className="type-number !text-2xl">
              <Reached {...{ steps, k, onSelect }} />
            </b>
          </p>
          <div className="flex h-[58px]">
            <i
              className="bg-data-solid"
              style={{ width: `${(100 * step.users) / most}%` }}
            />
            {k > 0 && step.lost > 0 && (
              <Stopped
                name={lostName(steps, k)}
                lost={step.lost}
                share={step.lost / most}
                worst={k === worst}
                onSelect={onSelect && (() => onSelect(k, true))}
              />
            )}
          </div>
          {k > 0 && (
            <small
              className={cn(
                "mt-1 block text-[13.5px]",
                k === worst
                  ? "font-semibold text-hot-ink"
                  : "text-muted-foreground",
              )}
            >
              {ofTheStepBefore(steps, k)}
            </small>
          )}
        </li>
      ))}
    </ol>
  );
}

/** How many people stopped before a step, in a list. */
function Stopped({
  name,
  lost,
  share,
  worst,
  onSelect,
}: {
  name: string;
  lost: number;
  share: number;
  worst: boolean;
  onSelect?: () => void;
}) {
  const words = share > 0.3 && `${count(lost)} stopped`;
  const look = {
    className: cn(
      "flex overflow-hidden whitespace-nowrap px-2.5 py-2 text-sm font-semibold not-italic",
      worst ? "bg-hot text-on-hot" : "bg-muted text-muted-foreground",
    ),
    style: { width: `${100 * share}%` },
  };
  if (!onSelect) return <em {...look}>{words}</em>;
  return (
    <button type="button" aria-label={name} onClick={onSelect} {...look}>
      {words}
    </button>
  );
}

function FlowShape({
  steps,
  worst,
  onSelect,
  words = false,
}: Drawn & { words?: boolean }) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const most = Math.max(1, steps[0]?.users ?? 1);
  const [shares] = useTween([steps.map((step) => step.users / most)]);

  const last = steps.length - 1;
  const column = width / steps.length;
  const room = height - 4;
  const y = shares.map((share) => height - Math.max(2, share * room));
  const bend = (k: number) => (k + FLAT) * column; // where step k starts to go down
  const middle = (k: number) => (bend(k) + (k + 1) * column) / 2;
  const down = (k: number) =>
    `C${middle(k)} ${y[k]} ${middle(k)} ${y[k + 1]} ${(k + 1) * column} ${y[k + 1]}`;
  const up = (k: number) =>
    `C${middle(k)} ${y[k + 1]} ${middle(k)} ${y[k]} ${bend(k)} ${y[k]}`;

  const people = steps
    .map((_, k) => (k < last ? `H${bend(k)}${down(k)}` : `H${width}`))
    .join("");

  const isReady = width > 0 && height > 0 && y.length === steps.length;
  /** Where people leave before step k: from the bend to the next one. */
  const sidesOf = (k: number) => ({
    left: k * column,
    width: (k < last ? bend(k) : width) - k * column,
  });

  return (
    <div
      ref={ref}
      // On a small screen, the page leaves its height to the figure.
      className={cn("relative flex-1", words ? "min-h-[360px]" : "min-h-0")}
    >
      {isReady && (
        <svg
          width={width}
          height={height}
          aria-hidden="true"
          className="absolute inset-0 block overflow-visible"
        >
          {steps.map((step, k) =>
            k && step.lost ? (
              <path
                key={k}
                d={`M${bend(k - 1)} ${y[k - 1]}H${k < last ? bend(k) : width}V${y[k]}H${k * column}${up(k - 1)}Z`}
                className={k === worst ? "fill-hot" : "fill-muted"}
              />
            ) : null,
          )}
          <path
            d={`M0 ${y[0]}${people}V${height}H0Z`}
            className="fill-data-solid"
          />
          {words &&
            steps.map((step, k) =>
              k && step.lost ? (
                <Lost
                  key={k}
                  lost={step.lost}
                  x={k * column + 14}
                  y={y[k - 1]}
                  width={sidesOf(k).width - 14}
                  room={y[k] - y[k - 1]}
                  worst={k === worst}
                />
              ) : null,
            )}
        </svg>
      )}
      {isReady &&
        onSelect &&
        steps.map((step, k) =>
          k && step.lost ? (
            <button
              key={k}
              type="button"
              title={FOLLOW}
              aria-label={lostName(steps, k)}
              onClick={() => onSelect(k, true)}
              style={{
                ...sidesOf(k),
                top: y[k - 1],
                // A thin layer is still wide enough for a finger.
                height: Math.max(24, y[k] - y[k - 1]),
              }}
              className="absolute cursor-needle transition-colors hover:bg-foreground/10"
            />
          ) : null,
        )}
    </div>
  );
}

const WORDS = 86; // the width of "stopped here"

/** How many people stopped, written where they leave, when there is room. */
function Lost({
  lost,
  x,
  y,
  width,
  room,
  worst,
}: {
  lost: number;
  x: number;
  y: number;
  width: number;
  room: number;
  worst: boolean;
}) {
  const number = count(lost);
  const long = 8 * number.length;
  if (room <= 26 || width < long) return null;
  if (worst && room > 64 && width >= WORDS)
    return (
      <g className="fill-on-hot">
        <text
          x={x}
          y={y + 36}
          className="text-[26px] font-[660] [font-stretch:88%]"
        >
          {number}
        </text>
        <text x={x} y={y + 57} className="text-sm font-semibold">
          stopped here
        </text>
      </g>
    );
  return (
    <text
      x={x}
      y={y + 21}
      className={cn(
        "text-[13.5px] font-semibold",
        worst ? "fill-on-hot" : "fill-muted-foreground",
      )}
    >
      {number}
      {width >= long + 5 + WORDS && (
        <tspan dx={5} className="font-normal">
          stopped here
        </tspan>
      )}
    </text>
  );
}
