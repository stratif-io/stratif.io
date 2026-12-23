import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { people as inPeople, wholePercent } from "@/features/shared/format";
import type { JourneyStep, Session } from "@/model/journey";
import { ACTIVE, AWAY, GONE, type People } from "@/model/people";
import { FOLLOWED, HOME, LEFT, ON } from "./colors";
import { columnOf, type Today, type View } from "./today";
import type { Clock } from "./usePlayer";
import { usePaint } from "./usePaint";

/** Shares of the scene: the product above, home below, the exit aside. */
const EXIT = 0.82;
const HOME_TOP = 0.66;
const LABEL = 22;
/** When days fly by, only some are shown: people have time to walk. */
const POSE_MS = 500;

const fraction = (value: number) => value - Math.floor(value);

/** Even places for any number of people, always the same for each. */
const placeOf = (i: number) => ({
  x: fraction(0.5 + i * 0.7548776662),
  y: fraction(0.5 + i * 0.5698402909),
});

/** Where they stand in the day: the step of a session, or null between two. */
function stepNow(sessions: Session[], i: number, clock: Clock) {
  if (!clock.readable) {
    return Math.max(...sessions.map((session) => session.length)) - 1;
  }
  const stops = sessions.flatMap((session) => [null, ...session.keys()]);
  // Not all at the same time, and everyone is home by the end of the day.
  const time = (clock.time - fraction(i * 0.618) * 0.2) / 0.7;
  return stops[Math.floor(time * stops.length)] ?? null;
}

interface Props {
  people: People;
  today: Today;
  day: number;
  view: View;
  journey: JourneyStep[];
  clock: MutableRefObject<Clock>;
  playing: boolean;
}

/** Everyone, walking in, through the product, home, and out for good. */
export function Scene(props: Props) {
  const { people, today, journey } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const pose = useRef({ props, since: 0 });
  const paintWith = usePaint();
  const [width, setWidth] = useState(0);
  const height = width < 600 ? 260 : 270;

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);

  /** Where the dots are, on their way to where they should be. */
  const dots = useRef({ x: new Float32Array(0), y: new Float32Array(0) });

  useEffect(() => {
    const element = canvas.current!;
    const context = width > 0 ? element.getContext("2d") : null;
    if (!context) return;
    const ratio = window.devicePixelRatio;
    element.width = width * ratio;
    element.height = height * ratio;

    let then = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const elapsed = Math.min(100, now - then);
      then = now;
      const { playing, clock } = latest.current;
      const flying = playing && !clock.current.readable;
      if (
        !flying ||
        now - pose.current.since > POSE_MS ||
        pose.current.props.people !== latest.current.people
      ) {
        pose.current = { props: latest.current, since: now };
      }
      const moving = draw(elapsed);
      frame =
        moving || latest.current.playing ? requestAnimationFrame(tick) : 0;
    });

    function draw(elapsed: number): boolean {
      const { people, today, day, view, journey, clock } = pose.current.props;
      const { size, days, status } = people;
      const steps = journey.length;
      if (dots.current.x.length !== size) {
        const { x, y } = dots.current;
        dots.current = {
          x: new Float32Array(size).fill(-20),
          y: new Float32Array(size).fill(height * 0.35),
        };
        dots.current.x.set(x.subarray(0, size));
        dots.current.y.set(y.subarray(0, size));
      }
      const { x, y } = dots.current;
      const still = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      const { readable } = clock.current;
      const step = still ? 1 : 1 - Math.exp(-elapsed / (readable ? 90 : 160));

      const radius = Math.max(
        1.1,
        Math.min(9, Math.sqrt((width * height) / size) * 0.13),
      );
      const zone = (left: number, top: number, w: number, h: number) => ({
        left: left + radius + 5,
        top: top + radius + LABEL,
        width: w - 2 * radius - 10,
        height: h - 2 * radius - LABEL - 5,
      });
      const product = width * EXIT - 12;
      const zones = {
        step: (i: number) =>
          zone(
            (i * product) / steps,
            18,
            product / steps,
            height * HOME_TOP - 18,
          ),
        home: zone(0, height * HOME_TOP, product, height * (1 - HOME_TOP)),
        exit: zone(width * EXIT, 0, width * (1 - EXIT), height),
      };
      const stepZones = journey.map((_, i) => zones.step(i));

      const paint = paintWith(element);
      const colors = { on: paint(ON), home: paint(HOME), left: paint(LEFT) };
      context!.setTransform(ratio, 0, 0, ratio, 0, 0);
      context!.clearRect(0, 0, width, height);
      let moving = false;

      // The one we follow is drawn last, above the others.
      for (let i = size - 1; i >= 0; i--) {
        const column = columnOf(people, i, day, view);
        const now = column < 0 ? -1 : status[i * days + column];
        if (now !== ACTIVE && now !== AWAY && now !== GONE) {
          x[i] = -20;
          y[i] = height * 0.35;
          continue;
        }
        const theirs = now === ACTIVE ? today.sessions.get(i) : undefined;
        const at = theirs ? stepNow(theirs, i, clock.current) : null;
        const box =
          now === GONE ? zones.exit : at === null ? zones.home : stepZones[at];
        const place = placeOf(i);
        const toX = box.left + place.x * box.width - x[i];
        const toY = box.top + place.y * box.height - y[i];
        x[i] += toX * step;
        y[i] += toY * step;
        if (Math.abs(toX) + Math.abs(toY) > 0.5) moving = true;

        context!.globalAlpha = now === GONE ? 0.35 : 1;
        context!.fillStyle =
          now === GONE ? colors.left : at === null ? colors.home : colors.on;
        if (i === 0) {
          context!.globalAlpha = 1;
          context!.fillStyle = paint(FOLLOWED);
        }
        context!.beginPath();
        context!.arc(x[i], y[i], i === 0 ? Math.max(5, radius) : radius, 0, 7);
        context!.fill();
        if (i === 0) {
          context!.strokeStyle = paint("hsl(var(--background))");
          context!.lineWidth = 2;
          context!.stroke();
        }
      }
      return moving && !still;
    }
    return () => cancelAnimationFrame(frame);
  });

  const { count, reached } = today;
  const n = (counted: number) => inPeople(counted * people.weight);
  return (
    <figure className="relative" style={{ height }}>
      <div
        aria-hidden
        className="absolute inset-0 flex gap-3 text-xs text-muted-foreground"
      >
        <div
          className="flex flex-col"
          style={{ width: `calc(${EXIT * 100}% - 12px)` }}
        >
          <div
            className="flex flex-col rounded-md border-2 border-primary/40 bg-primary/5"
            style={{ height: `${HOME_TOP * 100}%` }}
          >
            <p className="h-[18px] px-2 pt-0.5 font-medium text-foreground">
              On the product: {n(count.on)}
            </p>
            <div className="flex min-h-0 flex-1">
              {journey.map(({ event }, i) => (
                <p
                  key={i}
                  title={event}
                  className="min-w-0 flex-1 truncate border-l border-primary/20 px-1.5 first:border-l-0"
                >
                  {count.sessions > 0 && (
                    <strong className="font-semibold text-foreground">
                      {wholePercent(reached[i] / count.sessions)}
                    </strong>
                  )}{" "}
                  {event}
                </p>
              ))}
            </div>
          </div>
          <p className="px-2 pt-1">
            <span className="font-medium text-foreground">
              Away for now: {n(count.away)}
            </span>
            {count.toCome > 0 && <> · Yet to come: {n(count.toCome)}</>}
            {count.unknown > 0 && (
              <> · Came too recently to know: {n(count.unknown)}</>
            )}
          </p>
        </div>
        <div className="min-w-0 flex-1 rounded-md border border-dashed px-2 pt-0.5">
          <p className="font-medium text-foreground">
            Left for good: {n(count.gone)}
          </p>
        </div>
      </div>
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${n(count.on)} on the product, ${n(count.away)} away, ${n(count.gone)} left for good`}
        className="absolute inset-0 h-full w-full"
      />
    </figure>
  );
}
