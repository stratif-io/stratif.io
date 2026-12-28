import { useEffect, useRef, useState } from "react";
import { staysStill } from "./use-tween";

const OPENING = 2600; // milliseconds, for all the days when the figure appears
const EACH = 90; // milliseconds, for a day when somebody plays them
const [SHORTEST, LONGEST] = [6000, 16000];

/**
 * The day that a figure shows. When it appears, the days go by quickly up to the last one, which
 * has the answer. They can be played again, or chosen. `of` is what the days are about: with
 * something else, it goes back to the last day.
 */
export function usePlayer(length: number, of: unknown, isReady: boolean) {
  const last = length - 1;
  const [day, setDay] = useState(last);
  /** How long all the days take, or 0 when they do not move. */
  const [speed, setSpeed] = useState(0);
  const clock = useRef(0);

  const [shown, setShown] = useState(of);
  if (shown !== of) {
    setShown(of);
    setDay(last);
    setSpeed(0);
  }

  const play = (from: number, long: number) => {
    clock.current = from;
    setDay(from);
    setSpeed(long);
  };

  const hasOpened = useRef(false);
  useEffect(() => {
    if (!isReady || hasOpened.current) return;
    hasOpened.current = true;
    if (length > 1 && !staysStill()) play(0, OPENING);
  }, [isReady, length]);

  useEffect(() => {
    if (!speed) return;
    let then = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // In a tab that nobody sees there are no pictures: no jump when it is back.
      clock.current += (Math.min(100, now - then) / speed) * length;
      then = now;
      const next = Math.min(last, Math.floor(clock.current));
      setDay(next);
      if (next < last) frame = requestAnimationFrame(tick);
      else setSpeed(0);
    });
    return () => cancelAnimationFrame(frame);
  }, [speed, length, last]);

  return {
    day: Math.min(day, last),
    isPlaying: speed > 0,
    toggle: () =>
      speed
        ? setSpeed(0)
        : play(
            day >= last ? 0 : day,
            Math.min(LONGEST, Math.max(SHORTEST, EACH * length)),
          ),
    choose: (chosen: number) => {
      setSpeed(0);
      setDay(chosen);
    },
  };
}
