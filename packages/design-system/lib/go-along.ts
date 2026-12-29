import { staysStill } from "./use-tween";

const ROOM = 24; // pixels, around what the page goes to
const AT_ONCE = 50; // milliseconds: without motion too, a style needs a picture to be there
const MOVES = ["wheel", "touchmove"]; // somebody else does it

/** From 0 to 1 without a jolt. */
const glide = (time: number) => time * time * (3 - 2 * time);

const pageOf = (one: Element): Element => {
  for (let box = one.parentElement; box; box = box.parentElement)
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
  return document.documentElement;
};

/**
 * The page goes down to the end of something while it still grows: both arrive
 * together, `long` milliseconds later. Gives what stops it.
 */
export function goAlong(
  one: Element,
  long: number,
  /** How far it has just been pushed, by something above it: nobody sees it jump. */
  pushed = 0,
): () => void {
  const page = pageOf(one);
  const isWindow = page === document.documentElement;
  const from = page.scrollTop + pushed;
  const isCalm = staysStill();
  const lasts = isCalm ? AT_ONCE : long;
  const began = performance.now();
  let frame = 0;

  const stop = () => {
    cancelAnimationFrame(frame);
    for (const move of MOVES) page.removeEventListener(move, stop);
  };
  const step = () => {
    const time = Math.min(1, (performance.now() - began) / lasts);
    const view = isWindow
      ? { top: 0, bottom: window.innerHeight }
      : page.getBoundingClientRect();
    const { top, bottom } = one.getBoundingClientRect();
    // Its start stays on the page, when it is higher than it.
    const far = Math.min(bottom + ROOM - view.bottom, top - ROOM - view.top);
    const to = page.scrollTop + Math.max(0, far);
    page.scrollTop = from + (to - from) * (isCalm ? 1 : glide(time));
    if (time < 1) frame = requestAnimationFrame(step);
    else stop();
  };
  for (const move of MOVES)
    page.addEventListener(move, stop, { passive: true });
  step();
  return stop;
}
