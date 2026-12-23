import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { cn } from "@stratif-io/design-system";
import { people as inPeople, wholePercent } from "@/features/shared/format";
import type { People } from "@/model/people";
import { PERSONAS } from "@/model/personas";
import {
  HEIGHT,
  layOutCircuit,
  MILESTONES,
  type Circuit as Read,
} from "./milestones";
import { LOOKS } from "./looks";
import { luckOf } from "./stops";
import type { View } from "./today";
import { usePaint } from "./usePaint";

/** How fast they join their place, and how long a milestone rings. */
const PULL_MS = 170;
const RING_MS = 600;
const MOST_RINGS = 60;
/** Below that, an icon would be a blot. */
const READABLE_RADIUS = 6.5;
const FOLLOWED_RADIUS = 11;
/** How close a click must be. */
const REACH = 24;

const ICONS = () =>
  Object.fromEntries(
    PERSONAS.map((persona) => [persona, new Path2D(LOOKS[persona].icon)]),
  );

interface Props {
  people: People;
  circuit: Read;
  view: View;
  followed: number;
  /** Who the formula that is pointed at counts. */
  brightness: (i: number) => number;
  onFollow: (i: number) => void;
}

/** Everyone comes from the left, crosses milestones, and sinks when away. */
export function Circuit(props: Props) {
  const { people, circuit, view, onFollow } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const paintWith = usePaint();
  const [width, setWidth] = useState(0);
  const crowd = useRef({
    x: new Float32Array(0),
    y: new Float32Array(0),
    stage: new Int8Array(0),
  });
  const rings = useRef<{ x: number; y: number; age: number; color: string }[]>(
    [],
  );
  const icons = useRef<ReturnType<typeof ICONS>>();

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);

  const layout = useMemo(
    () => layOutCircuit(width, people.size, circuit),
    [width, people, circuit],
  );

  useEffect(() => {
    const element = canvas.current!;
    const context = width > 0 ? element.getContext("2d") : null;
    if (!context) return;
    const ratio = window.devicePixelRatio;
    if (element.width !== Math.round(width * ratio)) {
      element.width = Math.round(width * ratio);
      element.height = HEIGHT * ratio;
    }
    const { size } = people;
    if (crowd.current.x.length !== size) {
      crowd.current = {
        x: new Float32Array(size),
        y: new Float32Array(size),
        stage: new Int8Array(size).fill(-1),
      };
      rings.current = [];
    }
    const { x, y, stage } = crowd.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const paths = (icons.current ??= ICONS());
    const places = Array.from(circuit.stages, (stage, i) =>
      stage < 0 ? null : layout.placeOf(i),
    );

    for (let i = 0; i < size; i++) {
      const now = circuit.stages[i];
      // Everyone comes in by the left, from the road.
      if (now >= 0 && stage[i] < 0) {
        const { top, bottom } = layout.road;
        x[i] = -12;
        y[i] = top + (0.2 + 0.6 * luckOf(i + 0.8)) * (bottom - top);
      }
      if (
        !still &&
        stage[i] >= 0 &&
        now > stage[i] &&
        rings.current.length < MOST_RINGS
      ) {
        const { color } = LOOKS[circuit.kinds[i]!];
        rings.current.push({ x: layout.startOf(now), y: y[i], age: 0, color });
      }
      stage[i] = now;
    }

    let then = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const moving = draw(Math.min(100, now - then));
      then = now;
      frame = moving ? requestAnimationFrame(tick) : 0;
    });

    function draw(elapsed: number): boolean {
      const { followed, brightness } = props;
      const paint = paintWith(element);
      const background = paint("hsl(var(--background))");
      const near = still ? 1 : 1 - Math.exp(-elapsed / PULL_MS);
      let moving = false;
      context!.setTransform(ratio, 0, 0, ratio, 0, 0);
      context!.clearRect(0, 0, width, HEIGHT);

      rings.current = rings.current.filter(
        (ring) => (ring.age += elapsed / RING_MS) < 1,
      );
      for (const { x, y, age, color } of rings.current) {
        moving = true;
        context!.globalAlpha = 1 - age;
        context!.strokeStyle = paint(color);
        context!.lineWidth = 2.5;
        context!.beginPath();
        context!.arc(x, y, 5 + age * 22, 0, 7);
        context!.stroke();
      }

      // The one we follow is drawn last, above the others.
      for (let rank = size - 1; rank >= 0; rank--) {
        const i = rank === 0 ? followed : rank === followed ? 0 : rank;
        const place = places[i];
        const kind = circuit.kinds[i];
        if (!place || !kind) continue;
        const toX = place.x - x[i];
        const toY = place.y - y[i];
        x[i] += toX * near;
        y[i] += toY * near;
        if (!still && Math.abs(toX) + Math.abs(toY) > 0.5) moving = true;

        const isFollowed = i === followed;
        const radius = isFollowed
          ? Math.max(FOLLOWED_RADIUS, place.radius)
          : place.radius * (kind === "whale" ? 1.35 : 1);
        // Bigger than its place: it must not be cut at the bottom.
        const shownY = Math.min(y[i], HEIGHT - radius - 2);
        context!.globalAlpha = isFollowed ? 1 : Math.max(0.08, brightness(i));
        context!.fillStyle = paint(LOOKS[kind].color);
        context!.beginPath();
        context!.arc(x[i], shownY, radius, 0, 7);
        context!.fill();
        if (isFollowed || radius > 4) {
          context!.strokeStyle = isFollowed
            ? paint("hsl(var(--foreground))")
            : background;
          context!.lineWidth = isFollowed ? 2.5 : 1;
          context!.stroke();
        }
        if (radius >= READABLE_RADIUS) {
          const scale = (radius * 1.25) / 24;
          context!.save();
          context!.translate(x[i] - 12 * scale, shownY - 12 * scale);
          context!.scale(scale, scale);
          context!.strokeStyle = background;
          context!.lineWidth = 2.4;
          context!.lineCap = context!.lineJoin = "round";
          context!.stroke(paths[kind]);
          context!.restore();
        }
      }
      context!.globalAlpha = 1;
      return moving;
    }
    return () => cancelAnimationFrame(frame);
  });

  const follow = (e: PointerEvent<HTMLCanvasElement>) => {
    const { left, top } = e.currentTarget.getBoundingClientRect();
    const { x, y } = crowd.current;
    let closest = -1;
    let least = REACH;
    circuit.stages.forEach((stage, i) => {
      const far = Math.hypot(x[i] - e.clientX + left, y[i] - e.clientY + top);
      if (stage < 0 || far >= least) return;
      closest = i;
      least = far;
    });
    if (closest >= 0) onFollow(closest);
  };

  const n = (count: number) => inPeople(count * people.weight);
  const came = circuit.reached[0];
  const lost = circuit.lost.reduce((sum, count) => sum + count, 0);
  const on = circuit.stages.reduce(
    (sum, stage, i) => sum + Number(stage >= 0 && circuit.since[i] === 0),
    0,
  );
  const others = `${n(people.size - came)} ${view === "date" ? "to come" : "came too recently to know"}`;
  const { road, line, gutter, stageWidth, startOf } = layout;
  const narrow = width < 600;

  return (
    <figure
      className="relative text-[11px] leading-tight text-muted-foreground tabular-nums"
      style={{ height: HEIGHT }}
    >
      <div
        className="absolute inset-x-0 rounded-md bg-primary/10"
        style={{ top: road.top, height: road.bottom - road.top }}
      />
      <div
        className="absolute inset-x-0 bottom-0 border-t border-dashed border-destructive bg-destructive/5"
        style={{ top: line }}
      />
      {[
        { top: road.top + 6, text: "Here today" },
        { top: (road.bottom + line) / 2 - 14, text: "Away for longer" },
        { top: line + 6, text: "30 days or more" },
      ].map(({ top, text }) => (
        <p
          key={text}
          className="absolute left-1"
          style={{ top, width: gutter - 8 }}
        >
          {text}
        </p>
      ))}
      {width > 0 &&
        MILESTONES.map(({ days, name }, stage) => (
          <div
            key={name}
            className="absolute inset-y-0 border-l border-primary/40 pl-1.5"
            style={{ left: startOf(stage), width: stageWidth }}
          >
            <p
              className={cn(
                "flex flex-wrap justify-between gap-x-1 pr-1 font-semibold text-foreground",
                !narrow && "text-sm",
              )}
            >
              {name}
              <span className="text-primary">
                {stage === 0
                  ? n(came)
                  : came > 0 && wholePercent(circuit.reached[stage] / came)}
              </span>
            </p>
            {!narrow && <p>{days === 1 ? "1st day" : `${days} active days`}</p>}
            {circuit.lost[stage] > 0 && (
              <p
                className="absolute right-1 font-medium text-foreground"
                style={{ top: line + 6 }}
              >
                {n(circuit.lost[stage])} {narrow ? "lost" : "lost here"}
              </p>
            )}
          </div>
        ))}
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${n(on)} on the product today, ${n(came - lost - on)} seen this month, ${n(lost)} not seen for longer, ${others}`}
        className="absolute inset-0 h-full w-full cursor-pointer"
        onPointerDown={follow}
      />
      {people.size > came && (
        <p
          className={cn(
            "absolute right-1",
            narrow ? "sr-only" : "bg-background/80 px-1",
          )}
          style={{ top: road.bottom + 4 }}
        >
          {others}
        </p>
      )}
    </figure>
  );
}
