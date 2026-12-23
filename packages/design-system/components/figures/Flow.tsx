import { count, percent } from "../../lib/format";
import { useBox } from "../../lib/use-box";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";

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
  className?: string;
}

const NARROW = 620;
const FLAT = 0.6; // how much of a column stays level before it goes down

const kept = (steps: FlowStep[], k: number) =>
  steps[k - 1].users ? steps[k].users / steps[k - 1].users : 0;

const ofTheStepBefore = (steps: FlowStep[], k: number) =>
  k ? `${percent(kept(steps, k))} of the step before` : "people start here";

/** A layer of people that gets thinner at each step. */
export function Flow({ steps, worst, className }: FlowProps) {
  const { ref, width } = useBox<HTMLDivElement>();
  return (
    <div ref={ref} className={cn("flex h-full min-w-0 flex-col", className)}>
      {width > 0 &&
        (width < NARROW ? (
          <StepList steps={steps} worst={worst} />
        ) : (
          <>
            <ol
              className="mb-3.5 grid"
              style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }}
            >
              {steps.map((step, k) => (
                <li key={k} className="min-w-0 pr-[18px]">
                  <span className="block text-[15px] font-semibold">
                    {step.name}
                  </span>
                  <b className="type-number block">{count(step.users)}</b>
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
            <FlowShape steps={steps} worst={worst} words />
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

function StepList({ steps, worst }: Pick<FlowProps, "steps" | "worst">) {
  const most = Math.max(1, steps[0]?.users ?? 1);
  return (
    <ol className="grid gap-[22px]">
      {steps.map((step, k) => (
        <li key={k}>
          <p className="flex items-baseline justify-between gap-4 text-base font-semibold">
            <span>{step.name}</span>
            <b className="type-number !text-2xl">{count(step.users)}</b>
          </p>
          <div className="flex h-[58px]">
            <i
              className="bg-data-solid"
              style={{ width: `${(100 * step.users) / most}%` }}
            />
            {k > 0 && step.lost > 0 && (
              <em
                className={cn(
                  "overflow-hidden whitespace-nowrap px-2.5 py-2 text-sm font-semibold not-italic",
                  k === worst
                    ? "bg-hot text-on-hot"
                    : "bg-muted text-muted-foreground",
                )}
                style={{ width: `${(100 * step.lost) / most}%` }}
              >
                {step.lost / most > 0.3 && `${count(step.lost)} stopped`}
              </em>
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

function FlowShape({
  steps,
  worst,
  words = false,
}: Pick<FlowProps, "steps" | "worst"> & { words?: boolean }) {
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

  return (
    <div
      ref={ref}
      aria-hidden="true"
      // On a small screen, the page leaves its height to the figure.
      className={cn("relative flex-1", words ? "min-h-[360px]" : "min-h-0")}
    >
      {width > 0 && height > 0 && y.length === steps.length && (
        <svg
          width={width}
          height={height}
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
                  width={(k < last ? bend(k) : width) - k * column - 14}
                  room={y[k] - y[k - 1]}
                  worst={k === worst}
                />
              ) : null,
            )}
        </svg>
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
