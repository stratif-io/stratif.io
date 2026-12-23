import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type SVGProps,
} from "react";
import { cn } from "@stratif-io/design-system";
import {
  chancePercent,
  people as inPeople,
  percent,
} from "@/features/shared/format";
import type { JourneyStep, Session } from "@/model/journey";
import { ACTIVE, AWAY, GONE, type People } from "@/model/people";
import {
  awayOf,
  chances,
  DOOR,
  HEIGHT,
  layOut,
  leftOf,
  nextOnTheWay,
  pointAt,
  toPath,
  type State,
} from "./chain";
import { FOLLOWED, HOME, LEFT, ON } from "./colors";
import { columnOf, deepest, type Today, type View } from "./today";
import type { Clock } from "./usePlayer";
import { usePaint } from "./usePaint";

/** When days fly by, only some are shown: people have time to walk. */
const POSE_MS = 700;
/** The time to follow one arrow. */
const HOP_MS = 260;
const FLYING_HOP_MS = 130;
/** A step done ten times is shown three times. */
const MOST_AGAIN = 3;

const fraction = (value: number) => value - Math.floor(value);

/** Between 0 and 1, without any order from one person to the next. */
const luckOf = (i: number) => fraction(Math.sin(i + 1) * 43_758.5453);

/** Even places for any number of people, always the same for each. */
function placeIn({ x, y, halfWidth, halfHeight }: State, i: number) {
  const u = fraction(0.5 + i * 0.7548776662);
  const v = fraction(0.5 + i * 0.5698402909);
  if (halfWidth > halfHeight) {
    return [
      x + (u - 0.5) * 2 * (halfWidth - 12),
      y + (v - 0.5) * 2 * (halfHeight - 7),
    ];
  }
  const far = Math.sqrt(u) * (halfWidth - 6);
  return [
    x + far * Math.cos(v * 2 * Math.PI),
    y + far * Math.sin(v * 2 * Math.PI),
  ];
}

/** The states that a day goes through, in order. */
const stopsOf = (sessions: Session[], away: number) =>
  sessions.flatMap((session) => [
    away,
    ...session
      .filter((step, i) => step !== session[i - MOST_AGAIN])
      .map((step) => step + 1),
  ]);

/** What the canvas remembers of each person, on their way along the arrows. */
interface Walk {
  /** Where they are, and where they go. The same when they stand. */
  from: Uint8Array;
  to: Uint8Array;
  progress: Float32Array;
  /** The last stop of the day that they have made. */
  stop: Int16Array;
  x: Float32Array;
  y: Float32Array;
}

const newWalk = (size: number): Walk => ({
  from: new Uint8Array(size),
  to: new Uint8Array(size),
  progress: new Float32Array(size),
  stop: new Int16Array(size).fill(-1),
  x: new Float32Array(size),
  y: new Float32Array(size),
});

interface Props {
  people: People;
  today: Today;
  day: number;
  view: View;
  journey: JourneyStep[];
  /** Chances of a day: to come, for those who stay, and to leave for good. */
  daily: { comes: number; leaves: number };
  clock: MutableRefObject<Clock>;
  playing: boolean;
}

/** A Markov chain, and everyone walking along its arrows. */
export function Scene(props: Props) {
  const { people, today, journey, daily } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const pose = useRef({ props, since: 0 });
  const walk = useRef(newWalk(0));
  const paintWith = usePaint();
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);

  const steps = journey.length;
  const chain = useMemo(() => layOut(width, steps), [width, steps]);

  useEffect(() => {
    const element = canvas.current!;
    const context = width > 0 ? element.getContext("2d") : null;
    if (!context) return;
    const ratio = window.devicePixelRatio;
    if (element.width !== Math.round(width * ratio)) {
      element.width = Math.round(width * ratio);
      element.height = HEIGHT * ratio;
    }
    const { states, curveOf } = chain;
    const curves = states.map((_, from) =>
      states.map((_, to) => curveOf(from, to)),
    );
    const away = awayOf(steps);
    const left = leftOf(steps);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
      const { people, today, day, view, clock } = pose.current.props;
      const { size, days, status } = people;
      if (walk.current.from.length !== size) walk.current = newWalk(size);
      const { from, to, progress, stop, x, y } = walk.current;
      const { readable, time, length } = clock.current;
      const radius = Math.max(
        1,
        Math.min(8, Math.sqrt((width * HEIGHT) / size) * 0.09),
      );
      const paint = paintWith(element);
      const colors = { on: paint(ON), home: paint(HOME), left: paint(LEFT) };
      context!.setTransform(ratio, 0, 0, ratio, 0, 0);
      context!.clearRect(0, 0, width, HEIGHT);
      let moving = false;

      // The one we follow is drawn last, above the others.
      for (let i = size - 1; i >= 0; i--) {
        const column = columnOf(people, i, day, view);
        const now = column < 0 ? -1 : status[i * days + column];
        if (now !== ACTIVE && now !== AWAY && now !== GONE) {
          from[i] = to[i] = DOOR;
          progress[i] = 0;
          stop[i] = -1;
          continue;
        }

        // Where they want to be.
        let goal = now === GONE ? left : away;
        let hop = readable ? HOP_MS : FLYING_HOP_MS;
        let again = false;
        const sessions = now === ACTIVE ? today.sessions.get(i) : undefined;
        if (sessions && !readable) {
          goal = 1 + Math.max(...sessions.map(deepest));
        } else if (sessions) {
          const stops = stopsOf(sessions, away);
          // Not all at the same time, and all are home before the day ends.
          const spent = (time - luckOf(i + 0.25) * 0.2) / 0.7;
          const current = Math.floor(spent * stops.length);
          goal = stops[current] ?? away;
          hop = Math.min(HOP_MS, (length * 0.6) / stops.length);
          again = current > stop[i] && stops[current - 1] === goal;
          stop[i] = current;
        } else {
          stop[i] = -1;
        }

        if (still) {
          from[i] = to[i] = goal;
          progress[i] = 0;
        } else if (progress[i] > 0) {
          // Each at their own pace, or they would walk in step.
          progress[i] += elapsed / (hop * (0.7 + luckOf(i) * 0.6));
          if (progress[i] >= 1) {
            from[i] = to[i];
            progress[i] = 0;
          }
        } else if (from[i] !== goal || (again && goal < away)) {
          to[i] = nextOnTheWay(from[i], goal, steps, readable);
          progress[i] = 0.001;
        }
        if (progress[i] > 0) moving = true;

        // Along the arrow, or gently towards their own place.
        const pull = progress[i] > 0 ? hop * 0.12 : 60;
        const near = still ? 1 : 1 - Math.exp(-elapsed / pull);
        const target =
          progress[i] > 0
            ? pointAt(curves[from[i]][to[i]], progress[i])
            : placeIn(states[from[i]], i);
        if (progress[i] > 0 && from[i] === DOOR && progress[i] < 0.002) {
          [x[i], y[i]] = target;
        }
        // A narrow stream rather than one dot over the other.
        const beside = progress[i] > 0 ? (luckOf(i + 0.5) - 0.5) * 10 : 0;
        const toX = target[0] + beside - x[i];
        const toY = target[1] + beside - y[i];
        x[i] += toX * near;
        y[i] += toY * near;
        if (Math.abs(toX) + Math.abs(toY) > 0.5) moving = true;

        const isOn = from[i] < away || to[i] < away;
        context!.globalAlpha = from[i] === left ? 0.45 : 1;
        context!.fillStyle =
          from[i] === left ? colors.left : isOn ? colors.on : colors.home;
        if (i === 0) {
          context!.globalAlpha = 1;
          context!.fillStyle = paint(FOLLOWED);
        }
        context!.beginPath();
        context!.arc(x[i], y[i], i === 0 ? Math.max(5, radius) : radius, 0, 7);
        context!.fill();
        if (i === 0) {
          context!.strokeStyle = paint("hsl(var(--background))");
          context!.lineWidth = 1.5;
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
    <figure className="relative" style={{ height: HEIGHT }}>
      {width > 0 && (
        <Drawing
          width={width}
          chain={chain}
          journey={journey}
          daily={daily}
          labels={{
            steps: reached.map((times) =>
              count.sessions > 0 ? chancePercent(times / count.sessions) : "",
            ),
            toCome: count.toCome > 0 ? n(count.toCome) : "",
            away: `Away: ${n(count.away)}`,
            left: `${width < 600 ? "Left" : "Left for good"}: ${n(count.gone)}`,
            unknown:
              count.unknown > 0
                ? `Came too recently to know: ${n(count.unknown)}`
                : "",
          }}
        />
      )}
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${n(count.on)} on the product, ${n(count.away)} away, ${n(count.gone)} left for good`}
        className="absolute inset-0 h-full w-full"
      />
    </figure>
  );
}

interface DrawingProps {
  width: number;
  chain: ReturnType<typeof layOut>;
  journey: JourneyStep[];
  daily: Props["daily"];
  labels: {
    steps: string[];
    toCome: string;
    away: string;
    left: string;
    unknown: string;
  };
}

/** The states and the arrows, thicker when they are taken more often. */
function Drawing({ width, chain, journey, daily, labels }: DrawingProps) {
  const head = useId();
  const { states, curveOf } = chain;
  const steps = journey.length;
  const away = awayOf(steps);
  const left = leftOf(steps);
  const narrow = width < 600;
  const gap = steps > 1 ? states[2].x - states[1].x : width;
  const colorOf = (state: number) =>
    state === away ? HOME : state === left ? LEFT : ON;

  return (
    <svg
      aria-hidden
      width={width}
      height={HEIGHT}
      className="absolute inset-0 fill-muted-foreground text-[11px] tabular-nums"
    >
      <defs>
        <marker
          id={head}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="7"
          markerHeight="7"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M0 0 L8 4 L0 8 Z" />
        </marker>
      </defs>
      {[
        { from: DOOR, to: 1, chance: 0.5 },
        ...chances(journey, daily).filter(({ chance }) => chance > 0),
      ].map(({ from, to, chance }) => {
        const curve = curveOf(from, to);
        const [x, y] = pointAt(curve, 0.5);
        const isLoop = from === to;
        const isBack = to === 2 && from > 2 && from < away;
        const isFlat = isBack || (states[from].y === states[to].y && !isLoop);
        const placeLabel = (): SVGProps<SVGTextElement> => {
          if (isBack) {
            return { x, y: from === 3 ? y + 13 : y - 4, textAnchor: "middle" };
          }
          if (isFlat) return { x, y: y - 9, textAnchor: "middle" };
          if (!isLoop) {
            return from === away
              ? { x: x - 6, y: y + 4, textAnchor: "end" }
              : { x: x + 7, y: y + 4 };
          }
          if (from === away) return { x: x + 22, y: y + 2 };
          // No room between two steps on a phone.
          if (narrow) return { x, y: y - 4, textAnchor: "middle" };
          return from === 2
            ? { x: x - 17, y: y + 6, textAnchor: "end" }
            : { x: x + 17, y: y + 6 };
        };
        return (
          <g key={`${from} ${to}`}>
            <path
              d={toPath(curve)}
              fill="none"
              stroke="hsl(var(--muted-foreground))"
              strokeOpacity={0.55}
              strokeWidth={1 + chance * 4}
              markerEnd={`url(#${head})`}
            />
            {from !== DOOR && (
              <text
                {...placeLabel()}
                className="[paint-order:stroke]"
                stroke="hsl(var(--background))"
                strokeWidth={3}
              >
                {to === left ? percent(chance) : chancePercent(chance)}
                {!narrow && from === away && to === 1 && " a day"}
              </text>
            )}
          </g>
        );
      })}
      {states.slice(1).map(({ x, y, halfWidth, halfHeight }, i) => (
        <rect
          key={i}
          x={x - halfWidth}
          y={y - halfHeight}
          width={halfWidth * 2}
          height={halfHeight * 2}
          rx={halfHeight}
          fill={`color-mix(in oklab, ${colorOf(i + 1)} 9%, hsl(var(--background)))`}
          stroke={colorOf(i + 1)}
          strokeWidth={1.5}
        />
      ))}
      {journey.map(({ event }, i) => (
        <foreignObject
          key={i}
          x={Math.min(states[i + 1].x - gap / 2, width - gap)}
          y={0}
          width={gap}
          height={20}
        >
          <p
            title={event}
            className={cn(
              "truncate text-center text-xs",
              i === steps - 1 && "text-right",
            )}
          >
            <strong className="font-semibold text-foreground">
              {labels.steps[i]}
            </strong>{" "}
            {event}
          </p>
        </foreignObject>
      ))}
      {labels.toCome && (
        <text x={0} y={states[1].y + 20}>
          {labels.toCome}
          {!narrow && " to come"}
        </text>
      )}
      <text
        x={states[away].x - states[away].halfWidth + 12}
        y={states[away].y + states[away].halfHeight + 16}
        className="fill-foreground text-xs font-medium"
      >
        {labels.away}
      </text>
      <text
        x={states[left].x + states[left].halfWidth}
        y={states[left].y + states[left].halfHeight + 16}
        textAnchor="end"
        className="fill-foreground text-xs font-medium"
      >
        {labels.left}
      </text>
      {labels.unknown && (
        <text x={12} y={HEIGHT - 6}>
          {labels.unknown}
        </text>
      )}
    </svg>
  );
}
