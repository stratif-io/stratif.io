import { useEffect, useRef, useState } from "react";
import {
  luckOf,
  type CrowdLayout,
  type CrowdPerson,
  type CrowdPlaces,
  type CrowdRead,
} from "../../lib/crowd";
import { staysStill } from "../../lib/use-tween";

const PULL = 150; // milliseconds, for a dot to join its place
const POINTED = 6.5; // the radius of the one that is pointed at, at least
const DIM = 0.22;

interface Dot {
  x: number;
  y: number;
  radius: number;
  /** From 0, who is there, to 1, who is gone. */
  gone: number;
}

interface DotsProps {
  /** What the picture says. */
  label: string;
  people: CrowdPerson[];
  read: CrowdRead;
  places: CrowdPlaces;
  layout: CrowdLayout;
  pointed: number | null;
  /** The stage to look at. */
  lit: number | null;
}

/** Changes with the theme: a canvas does not follow it by itself. */
function useTheme() {
  const [theme, setTheme] = useState(document.documentElement.className);
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setTheme(root.className));
    observer.observe(root, { attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return theme;
}

/** The dots of a crowd. Each one goes to its place, and those who arrive come from the left. */
export function Dots({
  label,
  people,
  read,
  places,
  layout,
  pointed,
  lit,
}: DotsProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const crowd = useRef<{ people: CrowdPerson[]; dots: (Dot | null)[] }>({
    people: [],
    dots: [],
  });
  const theme = useTheme();

  useEffect(() => {
    const element = canvas.current!;
    const context = element.getContext("2d");
    if (!context) return;
    const { left, right: width, height, band } = layout;
    const ratio = window.devicePixelRatio || 1;
    const [wide, tall] = [
      Math.round(width * ratio),
      Math.round(height * ratio),
    ];
    if (element.width !== wide || element.height !== tall)
      Object.assign(element, { width: wide, height: tall });

    // Somebody who is also in the next answer keeps their dot.
    if (crowd.current.people !== people) {
      const { people: before, dots } = crowd.current;
      const known = new Map(before.map(({ id }, i) => [id, dots[i]]));
      crowd.current = {
        people,
        dots: people.map(({ id }) => known.get(id) ?? null),
      };
    }
    const { dots } = crowd.current;
    const isStill = staysStill();
    read.stages.forEach((stage, i) => {
      if (stage < 0) dots[i] = null;
      else
        dots[i] ??= {
          x: isStill ? places.x[i] : left - 8,
          y: isStill
            ? places.y[i]
            : band.top + (0.15 + 0.7 * luckOf(i)) * (band.bottom - band.top),
          radius: places.radius[i],
          gone: read.isGone[i],
        };
    });

    const style = getComputedStyle(element);
    const paint = (name: string) => `hsl(${style.getPropertyValue(name)})`;
    const [there, away, ground, ink] = [
      paint("--data"),
      paint("--mark"),
      paint("--background"),
      paint("--foreground"),
    ];

    const circle = (dot: Dot, radius: number) => {
      context.beginPath();
      context.arc(dot.x, dot.y, radius, 0, 7);
    };

    /** One picture. Says whether they still move. */
    function draw(elapsed: number) {
      const near = isStill ? 1 : 1 - Math.exp(-elapsed / PULL);
      let isMoving = false;
      context!.setTransform(ratio, 0, 0, ratio, 0, 0);
      context!.clearRect(0, 0, width, height);
      dots.forEach((dot, i) => {
        if (!dot) return;
        const [x, y] = [places.x[i] - dot.x, places.y[i] - dot.y];
        dot.x += x * near;
        dot.y += y * near;
        dot.radius += (places.radius[i] - dot.radius) * near;
        dot.gone += (read.isGone[i] - dot.gone) * near;
        if (!isStill && Math.abs(x) + Math.abs(y) > 0.3) isMoving = true;

        const isDim = lit !== null && read.stages[i] !== lit;
        circle(dot, dot.radius);
        for (const [colour, share] of [
          [there, 1 - dot.gone],
          [away, dot.gone],
        ] as const) {
          if (share < 0.02) continue;
          context!.globalAlpha = (isDim ? DIM : 1) * share;
          context!.fillStyle = colour;
          context!.fill();
        }
        if (dot.radius > 2.4) {
          context!.globalAlpha = 1;
          context!.strokeStyle = ground;
          context!.lineWidth = 0.75;
          context!.stroke();
        }
      });
      const one = pointed === null ? null : dots[pointed];
      if (one) {
        context!.globalAlpha = 1;
        circle(one, Math.max(POINTED, one.radius));
        context!.fillStyle = read.isGone[pointed!] ? away : there;
        context!.fill();
        context!.strokeStyle = ink;
        context!.lineWidth = 2;
        context!.stroke();
      }
      return isMoving;
    }

    let then = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const isMoving = draw(Math.max(0, Math.min(100, now - then)));
      then = now;
      if (isMoving) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [people, read, places, layout, pointed, lit, theme]);

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={label}
      className="absolute inset-0 h-full w-full"
    />
  );
}
