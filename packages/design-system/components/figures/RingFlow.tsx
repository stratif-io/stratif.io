import type { CSSProperties } from "react";
import { ArrowDown, ArrowRight } from "lucide-react";
import { takeNext } from "../../lib/arrows";
import { count, inPeople, percent, short } from "../../lib/format";
import {
  HOLE,
  middleOf,
  nameAt,
  partPath,
  planRings,
  pushOf,
  wayPath,
  waysOf,
  type Direction,
  type Going,
  type Ring,
  type RingPlan,
  type RingStep,
} from "../../lib/ring-flow";
import { seatsFor } from "../../lib/rings";
import { colourAt, distinct } from "../../lib/tones";
import { useBox } from "../../lib/use-box";
import { useLeaving } from "../../lib/use-leaving";
import { useTween } from "../../lib/use-tween";
import { cn } from "../../lib/utils";
import { Follow } from "../ui/follow";
import { Segmented } from "../ui/segmented";
import { Name } from "./Name";

export interface RingGroup extends Going {
  name: string;
  /** A CSS colour, from lib/tones. Without it, the one of everybody. */
  fill?: string;
}

export interface RingFlowProps {
  steps: RingStep[];
  /** The biggest first. The small ones are put together. With a single one, nobody has to choose. */
  groups: RingGroup[];
  /** Those that nobody has named: how many groups, and how far their people go. */
  rest?: Going & { groups: number };
  /** The group that is looked at, or everybody. */
  chosen?: string;
  onChoose: (group?: string) => void;
  /** A group that has a place, however small it is: the answer names it. */
  mark?: string;
  /** The way that the steps go. Without it, they go as they fit. */
  direction?: Direction;
  /** Nothing to keep when it is how they fit. */
  onDirection?: (direction?: Direction) => void;
  /** Takes the people of a step, or those of the group that is looked at. */
  onSelect?: (step: number, group?: string) => void;
  className?: string;
}

const NARROW = 700;
const PLACES = 6; // groups, with the one of the others
const WAYS = "Go all the way";
const WHOLE = "hsl(var(--data))";
const DIRECTIONS = [
  { value: "across", label: "Left to right", icon: ArrowRight },
  { value: "down", label: "Top to bottom", icon: ArrowDown },
];

/** Some people who share a colour. */
interface Part extends RingGroup {
  fill: string;
  /** Several groups, that nobody can look at as one. */
  isMany?: boolean;
}

/** How far all these people go. */
function together(all: Going[], steps: RingStep[]): Going {
  const add = (
    numberOf: (one: Going, k: number) => number | null | undefined,
  ) =>
    steps.map((_, k) =>
      all.reduce((sum, one) => sum + (numberOf(one, k) ?? 0), 0),
    );
  return {
    users: add(({ users }, k) => users[k]),
    onward: add(({ onward }, k) => onward?.[k]),
  };
}

/** The groups that have a colour, the biggest first, and all the others as one. */
function partsOf({
  steps,
  groups,
  rest,
  chosen,
  mark,
}: Pick<RingFlowProps, "steps" | "groups" | "rest" | "chosen" | "mark">) {
  const rows = groups.map(({ fill = WHOLE, ...one }) => ({
    ...one,
    fill,
    total: one.users[0],
  }));
  let [shown, others] = seatsFor(rows, PLACES, mark);
  if (others.some(({ name }) => name === chosen))
    [shown, others] = seatsFor(rows, PLACES, chosen);
  const left = others.length + (rest?.groups ?? 0);
  const parts: Part[] = [...shown];
  if (left)
    parts.push({
      name: `${count(left)} ${left === 1 ? "other" : "others"}`,
      fill: colourAt(-1),
      isMany: true,
      ...together([...others, ...(rest ? [rest] : [])], steps),
    });
  const fills = distinct(parts.map(({ fill }) => fill));
  return parts.map((part, i) => ({ ...part, fill: fills[i] }));
}

/** How many of those who start get to the end. */
const goes = ({ users }: Going) =>
  percent(users[0] ? users[users.length - 1] / users[0] : 0);

/**
 * How many people go from a ring to the next one. Each ring has a part for each group: one that
 * stops there has a smaller part of the next ring.
 */
export function RingFlow({
  steps,
  groups,
  rest,
  chosen,
  onChoose,
  mark,
  direction,
  onDirection,
  onSelect,
  className,
}: RingFlowProps) {
  const { ref, width } = useBox<HTMLDivElement>();
  const small = width < NARROW;
  const everybody = together([...groups, ...(rest ? [rest] : [])], steps);
  const parts = partsOf({ steps, groups, rest, chosen, mark });
  const isChoice = parts.length > 1;
  const group = isChoice
    ? parts.find(({ name }) => name === chosen)
    : undefined;
  const planOf = (direction?: Direction) =>
    planRings(steps, everybody.users, width, direction);
  const plan = planOf(direction);

  const label = (
    <span className="mr-1.5 text-[14.5px] text-muted-foreground">{WAYS}</span>
  );
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {isChoice && small && label}
        {isChoice && (
          <div
            role="radiogroup"
            aria-label={WAYS}
            onKeyDown={takeNext}
            className={cn(
              "flex min-w-0 flex-wrap items-center gap-1",
              small ? "order-last basis-full" : "flex-1",
            )}
          >
            {!small && label}
            <Choice
              name="Everybody"
              share={goes(everybody)}
              isOn={!group}
              onChoose={() => onChoose(undefined)}
            />
            {parts.map((part) => (
              <Choice
                key={part.name}
                name={part.name}
                share={goes(part)}
                fill={part.fill}
                isOn={part === group}
                onChoose={part.isMany ? undefined : () => onChoose(part.name)}
              />
            ))}
          </div>
        )}
        {onDirection && (
          <Segmented
            label="Which way it goes"
            options={DIRECTIONS}
            value={plan.direction}
            onChange={(value) =>
              onDirection(
                value === planOf().direction ? undefined : (value as Direction),
              )
            }
            className="ml-auto"
          />
        )}
      </div>
      <div ref={ref} className="mt-5 overflow-x-auto desk:mt-9">
        {width > 0 && (
          <Drawing
            {...{ plan, steps, everybody, parts, group, small }}
            onChoose={onChoose}
            onSelect={onSelect}
          />
        )}
      </div>
    </div>
  );
}

/** A group, with the share of its people who go all the way. */
function Choice({
  name,
  share,
  fill,
  isOn,
  onChoose,
}: {
  name: string;
  share: string;
  /** Its colour in the rings. */
  fill?: string;
  isOn: boolean;
  /** Nothing when it is not a group: "8 others". */
  onChoose?: () => void;
}) {
  const words = (
    <>
      {fill && (
        <i
          aria-hidden="true"
          className="size-[11px] shrink-0 rounded-full"
          style={{ background: fill }}
        />
      )}
      <span title={name} className="min-w-0 truncate">
        {name}
      </span>
      <b className="font-[660] text-foreground [font-stretch:88%]">{share}</b>
    </>
  );
  const box =
    "flex h-9 max-w-full items-center gap-2 rounded-lg px-2.5 text-[14.5px] font-[560]";
  if (!onChoose)
    return <span className={cn(box, "text-muted-foreground")}>{words}</span>;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isOn}
      onClick={onChoose}
      className={cn(
        box,
        "transition-colors max-desk:h-10",
        isOn
          ? "bg-muted text-foreground ring-[1.5px] ring-foreground ring-inset"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {words}
    </button>
  );
}

const FEW = 0.002; // of a ring: nobody sees less
const FADED = 0.32; // the other groups, when one of them is looked at
const LETTER = 0.55; // the width of a digit, in its size
const SMALLER = 0.47; // and of a letter in the line under it
const SMALL = 70; // the radius of a ring

const at = (x: number, y: number, side = 0.5, foot = 0.5): CSSProperties => ({
  transform: `translate(${x}px, ${y}px) translate(${-100 * side}%, ${-100 * foot}%)`,
});

/** The same event can be two steps: each ring has a name of its own. */
const named = (steps: RingStep[]) =>
  steps.map(({ name }, k) => {
    const before = steps.slice(0, k).filter((one) => one.name === name).length;
    return `${name} ${before}`;
  });

/** What was not there grows from nothing, at its place. */
const closed = (row: number[]) => row.map(() => 0);
const flat = ([x, y, , turn, apart]: number[]) => [x, y, 0, turn, apart];

interface DrawingProps extends Pick<
  RingFlowProps,
  "steps" | "onChoose" | "onSelect"
> {
  plan: RingPlan;
  everybody: Going;
  parts: Part[];
  group?: Part;
  small: boolean;
}

/** The rings and the ways between them. They go from an answer to the next one. */
function Drawing({
  plan,
  steps,
  everybody,
  parts,
  group,
  small,
  onChoose,
  onSelect,
}: DrawingProps) {
  const { users } = group ?? everybody;
  const names = named(steps);
  const ways = waysOf(steps, group ?? everybody);
  const others = together(
    parts.filter((part) => part !== group),
    steps,
  );

  const of = JSON.stringify([
    names,
    ...[plan.direction, group?.name],
    parts.map(({ name, users, onward }) => [name, users, onward]),
  ]);
  const places = useTween(
    plan.rings.map(({ x, y, radius }, k) => {
      const { turn, apart } = plan.names[k];
      return [x, y, radius, turn, apart];
    }),
    { of, names, start: flat },
  );
  const [numbers, shares, usual, [dim], ...rows] = useTween(
    [
      users,
      ways.map(({ share }) => share),
      waysOf(steps, others).map(({ share }) => share),
      [group ? 1 : 0],
      ...parts.map((part) => [
        part === group ? 1 : 0,
        ...part.users.map((some, k) => some / (everybody.users[k] || 1)),
      ]),
    ],
    {
      of,
      names: [
        ...["numbers", "shares", "usual", "dim"],
        ...parts.map(({ name }) => name),
      ],
      start: closed,
    },
  );

  const rings = places.map(([x, y, radius]): Ring => ({ x, y, radius }));
  const ends = rings.map(() => 0);
  const pieces = parts.flatMap((part, i) => {
    const [out, ...share] = rows[i];
    return rings.flatMap((ring, k) => {
      const [start, end] = [ends[k], ends[k] + share[k]];
      ends[k] = end;
      if (share[k] < FEW) return [];
      // A group that is nearly everybody stays around its number.
      const alone = Math.min(1, 2 * (1 - share[k]));
      const far = out * alone * pushOf(ring.radius);
      const middle = Math.PI * (start + end);
      const x = ring.x + far * Math.sin(middle);
      const y = ring.y - far * Math.cos(middle);
      return {
        name: `${part.name} ${names[k]}`,
        fill: part.fill,
        d: partPath({ ...ring, x, y }, start, end),
        opacity: 1 - (1 - FADED) * dim * (1 - out),
        says: `${part.name}: ${count(part.users[k])} of ${count(everybody.users[k])}`,
        onSelect:
          part.isMany || parts.length < 2
            ? undefined
            : () => onChoose(part === group ? undefined : part.name),
      };
    });
  });
  const drawn = useLeaving(pieces);

  return (
    <div
      className="relative"
      style={{ width: plan.width, height: plan.height }}
    >
      <svg
        aria-hidden="true"
        width={plan.width}
        height={plan.height}
        className="absolute inset-0 block overflow-visible"
      >
        {ways.map(({ from, to }, i) => (
          <path
            key={`${names[from]} ${names[to]}`}
            d={wayPath(rings[from], rings[to], shares[i])}
            className="transition-[fill] duration-500"
            style={{ fill: group?.fill ?? WHOLE }}
            fillOpacity={0.17}
          />
        ))}
        {rings.map((ring, k) => (
          <g key={names[k]}>
            <circle
              cx={ring.x}
              cy={ring.y}
              r={ring.radius}
              className="fill-background"
            />
            {/* What nobody fills: a step that nobody did, or a group on its way. */}
            <path
              d={partPath(ring, 0, 1)}
              className="fill-muted"
              fillOpacity={Math.max(0, 1 - ends[k])}
            />
          </g>
        ))}
        {drawn.map(({ name, fill, d, opacity, says, ...piece }) => (
          <path
            key={name}
            d={d}
            style={{ fill }}
            fillOpacity={opacity}
            strokeWidth={2}
            strokeLinejoin="round"
            onClick={piece.isGone ? undefined : piece.onSelect}
            className={cn(
              "stroke-background",
              piece.onSelect && "cursor-pointer",
              piece.isGone && "animate-leave",
            )}
          >
            <title>{says}</title>
          </path>
        ))}
      </svg>
      <ol className="pointer-events-none">
        {steps.map(({ name }, k) => {
          const { x, y, radius } = rings[k];
          const [turn, apart] = places[k].slice(3);
          const place = nameAt(rings[k], { turn, apart });
          const some = count(numbers[k]);
          return (
            <li key={names[k]}>
              <span
                title={name}
                className={cn(
                  "absolute left-0 top-0 line-clamp-3 text-balance text-base/5 font-[560] wrap-anywhere",
                  place.side > 0.25 && "text-center",
                )}
                style={{
                  ...at(place.x, place.y, place.side, place.foot),
                  maxWidth: plan.names[k].wide,
                }}
              >
                <Name of={name} />
              </span>
              <span
                className="absolute left-0 top-0 text-center"
                style={at(x, y)}
              >
                <b
                  className="type-number block !leading-[1.05]"
                  style={{ fontSize: sizeOf(some, radius) }}
                >
                  <Follow
                    label={`Follow the ${inPeople(users[k])} of step ${k + 1}, “${name}”`}
                    onSelect={
                      onSelect && users[k] > 0
                        ? () => onSelect(k, group?.name)
                        : undefined
                    }
                    className="pointer-events-auto decoration-2"
                  >
                    {some}
                  </Follow>
                </b>
                <Under isSmall={radius < SMALL}>
                  {group
                    ? ofAll(everybody.users[k], radius)
                    : k === 0 && "people"}
                </Under>
              </span>
              {ways.map(({ from, to }, i) => {
                if (to !== k) return null;
                const [x, y] = middleOf(rings[from], rings[k]);
                const without = k > from + 1 && steps[from + 1].name;
                const theirs =
                  group && others.users[from] > 0 && percent(usual[i]);
                return (
                  <span
                    key={names[from]}
                    className="absolute left-0 top-0 text-center"
                    style={at(x, y)}
                  >
                    <b
                      className={cn(
                        "type-number block",
                        small ? "!text-[19px]" : "!text-[22px]",
                      )}
                    >
                      {percent(shares[i])}
                    </b>
                    <span className="sr-only">
                      {`of “${steps[from].name}”`}
                      {without && ` without “${without}”`}
                      {theirs && `, against ${theirs} of the others`}
                    </span>
                    {without && (
                      <span aria-hidden="true" className={UNDER}>
                        without it
                      </span>
                    )}
                    <span aria-hidden="true" className={UNDER}>
                      {theirs ? (
                        `vs ${theirs}`
                      ) : (
                        <Arrow from={rings[from]} to={rings[k]} />
                      )}
                    </span>
                  </span>
                );
              })}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The lines under the share of a way. */
const UNDER =
  "grid h-[18px] place-items-center whitespace-nowrap text-[13px] text-muted-foreground";

/** How wide the words in a ring can be. */
const roomIn = (radius: number) => 1.8 * HOLE * radius;

/** A number is as big as its ring allows. */
function sizeOf(number: string, radius: number) {
  const fits = roomIn(radius) / (LETTER * number.length);
  return Math.min(fits, 42, Math.max(18, 0.36 * radius));
}

/** Under the number of a group, the one of everybody. */
function ofAll(users: number, radius: number) {
  const said = `of ${count(users)}`;
  const wide = SMALLER * (radius < SMALL ? 12 : 14) * said.length;
  return wide < roomIn(radius) ? said : `of ${short(users)}`;
}

/** The line under a number. Without words, the number is in the middle of its ring. */
function Under({
  isSmall,
  children,
}: {
  isSmall: boolean;
  children: string | false;
}) {
  return (
    <span
      className={cn(
        "grid whitespace-nowrap text-muted-foreground transition-[grid-template-rows,opacity] duration-300",
        isSmall ? "text-xs" : "text-sm",
        children ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <span className="min-h-0 overflow-hidden">{children}</span>
    </span>
  );
}

/** Which way people go. */
function Arrow({ from, to }: { from: Ring; to: Ring }) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  return (
    <ArrowRight
      strokeWidth={1.75}
      className="size-[18px]"
      style={{ transform: `rotate(${angle}rad)` }}
    />
  );
}
