import type { Point } from "./geometry";
import { seamPath } from "./seam";
import { staysStill } from "./use-tween";

/**
 * Draws a thread and its needle by hand, without a render for each picture: they follow a page that
 * moves.
 */

/** Marks what the thread goes through: a hole, then the row that is sewn to the next line. */
export const HOLE = { "data-hole": "" };
export const SEWN = { "data-sewn": "" };
/** The needle goes to the row that the pointer is on. */
export const AIM = { "data-aim": "" };

/** What the other figures say where a click takes the people behind a number to a thread. */
export const FOLLOW = "click to follow the people behind";
/** The same for the keyboard, in the name of the figure. */
export const FOLLOW_KEY = ", Enter follows the people behind it";

const PULL = 900; // milliseconds, for the thread to come to the new line
const SVG = "http://www.w3.org/2000/svg";

export function sew(stage: HTMLElement, cloth: SVGSVGElement) {
  const find = <T extends SVGElement = SVGPathElement>(name: string) =>
    cloth.querySelector<T>(`[data-${name}]`)!;
  const thread = find("thread");
  const seen = find("seen");
  const probe = find("probe");
  const loose = find("loose");
  const needle = find("needle");
  const eyes = find<SVGGElement>("eyes");

  // The thread is there up to the point `from`, then a part of the way to the last one.
  let from = Infinity;
  let part = 1;
  let run = 0;
  // Its end hangs from the last hole, or goes to a row.
  const end = { x: 0, y: 0, isOn: false, isMoving: false };
  let last: Point | null = null;
  let aimed: Element | null = null;

  const holes = (): Point[] => {
    const box = stage.getBoundingClientRect();
    const points = [
      ...stage.querySelectorAll<HTMLElement>("[data-hole], [data-sewn]"),
    ].map((one): Point => {
      const at = one.getBoundingClientRect();
      const x = one.matches("[data-hole]") ? at.left + at.width / 2 : at.left;
      return [x - box.left, at.top + at.height / 2 - box.top];
    });
    return points.length ? [[points[0][0], -10], ...points] : [];
  };

  const slack = (): Point => {
    const [x, y] = last ?? [0, 0];
    return isNarrow() ? [x, y + 30] : [x + 13, y + 9];
  };
  // The holes are in the margin: the end hangs down, under the last one.
  const isNarrow = () => Boolean(last && last[0] < 40);

  function hang() {
    const shown = end.isOn && last ? "" : "none";
    loose.style.display = shown;
    needle.style.display = shown;
    if (!last || shown) return;
    const [x, y] = last;
    const isDown = isNarrow() && !aimed;
    loose.setAttribute(
      "d",
      isDown
        ? `M${x},${y}L${end.x},${end.y}`
        : `M${x},${y}C${x + 10},${y} ${end.x - 14},${end.y} ${end.x},${end.y}`,
    );
    const turn = aimed ? 0 : isDown ? 90 : 24;
    needle.setAttribute(
      "transform",
      `translate(${end.x},${end.y}) rotate(${turn})`,
    );
  }

  function follow() {
    if (!end.isOn) {
      end.isMoving = false;
      return;
    }
    let [x, y] = slack();
    if (aimed?.isConnected) {
      const box = stage.getBoundingClientRect();
      const at = aimed.getBoundingClientRect();
      [x, y] = [at.left - box.left - 34, at.top + at.height / 2 - box.top];
    }
    const step = staysStill() ? 1 : 0.24;
    end.x += (x - end.x) * step;
    end.y += (y - end.y) * step;
    hang();
    end.isMoving = Math.hypot(x - end.x, y - end.y) > 0.4;
    if (end.isMoving) requestAnimationFrame(follow);
  }

  function aim(row: Element | null) {
    if (aimed === row) return;
    aimed = row;
    if (end.isMoving) return;
    end.isMoving = true;
    requestAnimationFrame(follow);
  }

  function paint() {
    const points = holes();
    if (!points.length) return;
    const way = seamPath(points);
    cloth.setAttribute("width", String(stage.offsetWidth));
    cloth.setAttribute("height", String(stage.offsetHeight));
    thread.setAttribute("d", way);
    seen.setAttribute("d", way);
    // Not every environment can measure a path. The whole thread is there then.
    const all = thread.getTotalLength?.() ?? 0;
    let long = all;
    if (from < points.length) {
      probe.setAttribute("d", seamPath(points.slice(0, from)));
      const start = from > 1 ? (probe.getTotalLength?.() ?? 0) : 0;
      long = start + (all - start) * part;
    }
    if (all) seen.setAttribute("stroke-dasharray", `${long} ${all + 10}`);
    const shown = part < 1 ? points.slice(0, from) : points;
    eyes.replaceChildren(
      ...shown.slice(1).map(([x, y]) => {
        const eye = document.createElementNS(SVG, "circle");
        const drawn = { cx: x, cy: y, r: 5.5, "stroke-width": 2.75 };
        for (const [name, value] of Object.entries(drawn))
          eye.setAttribute(name, String(value));
        eye.setAttribute("stroke", "currentColor");
        eye.setAttribute("class", "fill-background");
        return eye;
      }),
    );
    const before = last;
    last = points[points.length - 1];
    if (end.isOn && !end.isMoving && before && !aimed) {
      end.x += last[0] - before[0];
      end.y += last[1] - before[1];
    }
    hang();
  }

  function pull(start: number) {
    const mine = ++run;
    const began = performance.now();
    const long = staysStill() || start === Infinity ? 1 : PULL;
    from = start;
    part = 0;
    end.isOn = false;
    aimed = null;
    const step = (now: number) => {
      if (mine !== run || end.isOn) return;
      const done = Math.min(1, Math.max(0, (now - began) / long));
      part = 1 - (1 - done) ** 3;
      if (done === 1) {
        paint();
        end.isOn = true;
        [end.x, end.y] = slack();
      }
      paint();
      if (done < 1) requestAnimationFrame(step);
    };
    step(began);
    requestAnimationFrame(step);
    // In a tab that nobody sees, there are no pictures: it ends all the same.
    window.setTimeout(() => step(Infinity), long + 200);
  }

  const over = ({ target }: Event) =>
    aim((target as Element).closest?.("[data-aim]") ?? null);
  const out = () => aim(null);
  stage.addEventListener("pointerover", over);
  stage.addEventListener("pointerleave", out);
  stage.addEventListener("focusin", over);
  stage.addEventListener("focusout", out);
  const observer = new ResizeObserver(paint);
  observer.observe(stage);

  return {
    paint,
    pull,
    stop() {
      run++;
      end.isOn = false;
      observer.disconnect();
      stage.removeEventListener("pointerover", over);
      stage.removeEventListener("pointerleave", out);
      stage.removeEventListener("focusin", over);
      stage.removeEventListener("focusout", out);
    },
  };
}
