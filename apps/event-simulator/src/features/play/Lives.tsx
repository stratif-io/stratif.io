import { useEffect, useMemo, useRef, useState } from "react";
import { useCanvas } from "@/features/shared/useCanvas";
import { ACTIVE, AWAY, GONE, type People } from "@/model/people";
import { FOLLOWED, LEFT, ON } from "./colors";
import type { View } from "./today";

const SLIDE_MS = 700;

/** 0 by date, 1 from their first day, and in between while the rows slide. */
function useSlide(view: View): number {
  const target = view === "age" ? 1 : 0;
  const [slide, setSlide] = useState(target);
  const current = useRef(slide);
  current.current = slide;
  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setSlide(target);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const done = Math.min(1, Math.max(0, now - start) / SLIDE_MS);
      const eased = 1 - (1 - done) ** 3;
      setSlide(done === 1 ? target : from + (target - from) * eased);
      if (done < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return slide;
}

/** The first to come at the top. Or those who stay longest, at the bottom. */
function order({ size, days, joined, gone }: People, byLife: boolean) {
  const life = (i: number) =>
    gone[i] < days ? gone[i] - joined[i] : 2 * days - joined[i];
  const compare = byLife
    ? (a: number, b: number) => life(a) - life(b)
    : (a: number, b: number) => joined[a] - joined[b];
  return Uint32Array.from({ length: size }, (_, i) => i).sort(compare);
}

/** For each status, how dark each cell is: a row may stand for many people. */
function shade(
  { size, days, joined, status }: People,
  rows: Uint32Array,
  lines: number,
  slide: number,
) {
  const layers = [AWAY, ACTIVE, GONE].map(() => new Float32Array(lines * days));
  for (let rank = 0; rank < size; rank++) {
    const i = rows[rank];
    const line = Math.floor((rank * lines) / size) * days;
    const shift = Math.round(joined[i] * slide);
    for (let day = joined[i]; day < days; day++) {
      layers[status[i * days + day] - 1][line + day - shift]++;
    }
  }
  const perLine = size / lines;
  return layers.map((layer) => {
    const image = new ImageData(days, lines);
    layer.forEach((count, cell) => {
      image.data[cell * 4 + 3] = Math.min(255, (count / perLine) * 255);
    });
    const canvas = document.createElement("canvas");
    canvas.width = days;
    canvas.height = lines;
    canvas.getContext("2d")!.putImageData(image, 0, 0);
    return canvas;
  });
}

interface Props {
  people: People;
  /** The days in sight: the first one, and how many. */
  from: number;
  length: number;
  day: number;
  view: View;
}

/** One line per person: each day they came, stayed away, or were gone. */
export function Lives({ people, from, length, day, view }: Props) {
  const slide = useSlide(view);
  const sorted = slide === 1;
  const rows = useMemo(() => order(people, sorted), [people, sorted]);
  const cache = useRef<{ key: unknown[]; layers: HTMLCanvasElement[] }>();
  const tint = useRef<HTMLCanvasElement>();

  const { ref, height } = useCanvas(
    () =>
      people.size === 1
        ? 26
        : people.size < 40
          ? Math.max(60, people.size * 10)
          : 170,
    (context, width, paint) => {
      const { size, days } = people;
      const lines = Math.min(size, 340);
      const key = [people, rows, slide];
      if (!cache.current?.key.every((part, i) => part === key[i])) {
        cache.current = { key, layers: shade(people, rows, lines, slide) };
      }
      const shown = ((day + 1 - from) / length) * width;
      const scratch = (tint.current ??= document.createElement("canvas"));
      scratch.width = days;
      scratch.height = lines;
      const brush = scratch.getContext("2d")!;
      const gap = size < 40 ? 2 : 0;
      context.imageSmoothingEnabled = length > width;
      context.save();
      context.beginPath();
      context.rect(0, 0, shown, height);
      context.clip();
      const looks = [
        { color: ON, alpha: 0.22 },
        { color: ON, alpha: 1 },
        { color: LEFT, alpha: 0.12 },
      ];
      looks.forEach(({ color, alpha }, layer) => {
        brush.globalCompositeOperation = "copy";
        brush.drawImage(cache.current!.layers[layer], 0, 0);
        brush.globalCompositeOperation = "source-in";
        brush.fillStyle = paint(color);
        brush.fillRect(0, 0, days, lines);
        context.globalAlpha = alpha;
        context.drawImage(scratch, from, 0, length, lines, 0, 0, width, height);
      });
      context.globalAlpha = 1;
      context.restore();
      // Rows that can be told apart are kept apart.
      const each = height / lines;
      for (let line = 1; gap > 0 && line < lines; line++) {
        context.clearRect(0, line * each - gap / 2, width, gap);
      }
      // The one we follow.
      if (size > 1) {
        const y = ((rows.indexOf(0) + 0.5) / size) * height;
        context.fillStyle = paint(FOLLOWED);
        context.beginPath();
        context.moveTo(0, y - 5);
        context.lineTo(8, y);
        context.lineTo(0, y + 5);
        context.fill();
      }
    },
  );

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label="One line per person, one column per day"
      className="block w-full"
      style={{ height: height || undefined }}
    />
  );
}
