import { useMemo, useState, type MouseEvent } from "react";
import {
  layOut,
  placesOf,
  readCrowd,
  visitsOf,
  type CrowdCount,
  type CrowdPerson,
} from "../../lib/crowd";
import { count } from "../../lib/format";
import { useBox } from "../../lib/use-box";
import { usePlayer } from "../../lib/use-player";
import { cn } from "../../lib/utils";
import { Dots } from "./Dots";
import { Player } from "./Player";

export interface CrowdStage {
  /** They came on this many days or more, and on less than the next stage. */
  days: number;
  /** "2 to 6 days". */
  name: string;
  /** As short as it gets, for a phone: "2 to 6". */
  short: string;
  /** How many people it has on the last day. */
  total: CrowdCount;
}

/** Some people of the figure, on a day: those of a stage, or those of it who are gone. */
export interface CrowdChoice {
  stage: number;
  isGone: boolean;
  day: number;
}

export interface CrowdProps {
  /** One dot each. They can be some of the people. */
  people: CrowdPerson[];
  /** How many people a dot stands for. */
  weight?: number;
  stages: CrowdStage[];
  /** Each day, in short: "Dec 23". */
  days: string[];
  /** Without coming for so many days, they are gone. */
  window: number;
  onSelect?: (choice: CrowdChoice) => void;
  /** Opens the page of a person. */
  onOpen?: (id: string) => void;
  className?: string;
}

const NARROW = 600;
const REACH = 14; // pixels, from the pointer to a dot

const inPeople = (number: number) =>
  number === 1 ? "1 person" : `${count(number)} people`;

/** An estimate has no more digits than what is known. */
function near(value: number) {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(value || 1)) - 1);
  return Math.round(value / step) * step;
}

/**
 * Everybody, one dot each. To the right, those who came on more days. When they do not come,
 * they go down, until they are gone. The days can be played again.
 */
export function Crowd({
  people,
  weight = 1,
  stages,
  days,
  window,
  onSelect,
  onOpen,
  className,
}: CrowdProps) {
  const { ref, width } = useBox<HTMLDivElement>();
  const player = usePlayer(days.length, people, width > 0);
  const { day } = player;
  const [pointed, setPointed] = useState<number | null>(null);
  const [lit, setLit] = useState<number | null>(null);

  const isNarrow = width < NARROW;
  const hasGone = days.length > window;
  const starts = useMemo(() => stages.map(({ days }) => days), [stages]);
  const layout = useMemo(
    () =>
      layOut({
        width,
        gutter: isNarrow ? 62 : 116,
        size: people.length,
        hasGone,
      }),
    [width, isNarrow, people.length, hasGone],
  );
  const read = useMemo(
    () => readCrowd(people, starts, window, day),
    [people, starts, window, day],
  );
  const places = useMemo(
    () =>
      placesOf(read, {
        ...layout,
        stages: starts,
        window,
        length: days.length,
      }),
    [read, layout, starts, window, days.length],
  );
  const visits = useMemo(
    () => visitsOf(people, days.length),
    [people, days.length],
  );

  // Everybody is counted on the last day. Before it, there are only the dots.
  const isKnown = day === days.length - 1 || weight === 1;
  const sizeOf = (number: number) => (isKnown ? number : near(number * weight));
  const counts =
    day === days.length - 1 ? stages.map(({ total }) => total) : read.counts;
  const all = (seen: keyof CrowdCount) =>
    count(sizeOf(counts.reduce((sum, one) => sum + one[seen], 0)));

  const wide = (layout.right - layout.left) / stages.length;
  const at = pointed !== null && read.stages[pointed] >= 0 ? pointed : null;

  const closest = ({ currentTarget, clientX, clientY }: MouseEvent) => {
    const box = currentTarget.getBoundingClientRect();
    let [best, least] = [null as number | null, REACH];
    read.stages.forEach((stage, i) => {
      if (stage < 0) return;
      const far = Math.hypot(
        box.left + places.x[i] - clientX,
        box.top + places.y[i] - clientY,
      );
      if (far < least) [best, least] = [i, far];
    });
    return best;
  };

  return (
    <figure className={cn("min-w-0", className)}>
      <div ref={ref} className="relative" style={{ height: layout.height }}>
        <b
          aria-hidden="true"
          className="type-title absolute left-0 top-0 whitespace-nowrap text-[22px] leading-7 max-tablet:text-[17px]"
        >
          {days[day]}
        </b>
        <div
          className="absolute right-0 rounded-md bg-data/10"
          style={{
            left: layout.left,
            top: layout.band.top,
            height: layout.band.bottom - layout.band.top,
          }}
        />
        {hasGone && (
          <div
            className="absolute right-0 border-t-[1.5px] border-dashed border-mark"
            style={{ left: layout.left, top: layout.away.bottom }}
          />
        )}
        {[
          { top: layout.band.top + 8, text: "Here that day" },
          {
            top: (layout.away.top + layout.away.bottom) / 2 - 18,
            text: hasGone ? `Away for less than ${window} days` : "Away",
          },
          ...(hasGone
            ? [
                {
                  top: layout.away.bottom + 8,
                  text: `Gone for ${window} days or more`,
                },
              ]
            : []),
        ].map(({ top, text }) => (
          <p
            key={text}
            className="absolute left-0 text-[13px] leading-[1.3] text-muted-foreground max-tablet:text-[11.5px]"
            style={{ top, width: layout.left - 12 }}
          >
            {text}
          </p>
        ))}
        {width > 0 && (
          <Dots
            label={`${days[day]}: ${all("here")} people here, ${all("away")} away, ${all("gone")} gone`}
            people={people}
            read={read}
            places={places}
            layout={layout}
            pointed={player.isPlaying ? null : at}
            lit={lit}
          />
        )}
        <div
          className={cn("absolute inset-0", at !== null && "cursor-pointer")}
          onPointerMove={(event) =>
            event.pointerType !== "touch" && setPointed(closest(event))
          }
          onPointerLeave={() => setPointed(null)}
          onClick={(event) => {
            const found = closest(event);
            if (found !== null && found === at) onOpen?.(people[found].id);
            else setPointed(found);
          }}
        />
        {stages.map(({ name, short }, i) => {
          const gone = sizeOf(counts[i].gone);
          const { here, away } = counts[i];
          const everybody = sizeOf(here + away + counts[i].gone);
          const take = (isGone: boolean) => ({
            onClick: () => onSelect?.({ stage: i, isGone, day }),
            onPointerEnter: () => setLit(i),
            onPointerLeave: () => setLit(null),
          });
          return (
            <div
              key={name}
              className="pointer-events-none absolute inset-y-0 border-l border-border"
              style={{ left: layout.left + i * wide, width: wide }}
            >
              <button
                type="button"
                disabled={!onSelect || !everybody}
                aria-label={`${name}: ${inPeople(everybody)}`}
                {...take(false)}
                className="group pointer-events-auto block w-full pl-2 text-left enabled:cursor-needle"
              >
                <span className="block truncate text-[13px] leading-5 text-muted-foreground max-tablet:text-[11.5px]">
                  {isNarrow ? short : name}
                </span>
                <span
                  className={cn(
                    "type-number block underline-offset-4 group-enabled:group-hover:underline max-tablet:text-[20px]",
                    !everybody && "text-faint",
                  )}
                >
                  {count(everybody)}
                </span>
              </button>
              {hasGone && gone > 0 && (
                <button
                  type="button"
                  disabled={!onSelect}
                  aria-label={`${name}, gone: ${inPeople(gone)}`}
                  {...take(true)}
                  style={{ top: layout.away.bottom + 5 }}
                  className="pointer-events-auto absolute left-0 whitespace-nowrap pl-2 text-[13px] font-[640] leading-5 underline-offset-4 enabled:cursor-needle enabled:hover:underline max-tablet:text-[11.5px]"
                >
                  {count(gone)} gone
                </button>
              )}
            </div>
          );
        })}
        {at !== null && !player.isPlaying && (
          <Label
            name={people[at].id}
            text={cameOn(read.times[at], days[day - read.away[at]])}
            x={places.x[at]}
            y={places.y[at] - places.radius[at] - 8}
            width={width}
          />
        )}
      </div>
      <Player
        {...player}
        days={days}
        visits={visits}
        gutter={layout.left}
        className="mt-4"
      />
      <figcaption className="mt-2 text-[13px] text-faint">
        {weight === 1
          ? "One dot is one person."
          : `One dot is about ${count(weight)} people: before the last day, the numbers are estimates.`}
      </figcaption>
    </figure>
  );
}

const cameOn = (times: number, last: string) =>
  times === 1
    ? `came on ${last}`
    : `came on ${count(times)} days, the last one on ${last}`;

/** Who a dot is. It stays inside the figure. */
function Label({
  name,
  text,
  x,
  y,
  width,
}: {
  name: string;
  text: string;
  x: number;
  y: number;
  width: number;
}) {
  const side =
    x < width / 3
      ? "-translate-x-4"
      : x > (2 * width) / 3
        ? "-translate-x-[calc(100%-1rem)]"
        : "-translate-x-1/2";
  return (
    <p
      className={cn(
        "pointer-events-none absolute z-10 flex max-w-[min(430px,calc(100vw-2rem))] -translate-y-full gap-1.5 whitespace-nowrap rounded-md bg-foreground px-2.5 py-1.5 text-[12.5px] text-background",
        side,
      )}
      style={{ left: x, top: y }}
    >
      <b className="truncate font-semibold">{name}</b>
      <span className="shrink-0">{text}</span>
    </p>
  );
}
