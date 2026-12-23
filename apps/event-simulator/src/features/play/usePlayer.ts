import { useEffect, useRef, useState } from "react";

/** The first day is slow enough to see people act, the next ones less so. */
const FIRST_DAY_MS = 3000;
const FASTER = 0.82;
/** At full speed, the whole story takes that long. */
const STORY_MS = 24_000;
/** Nobody comes: nothing to look at. */
const EMPTY_DAY_MS = 120;
/** Below that, a day is too short to see what people do in it. */
const READABLE_MS = 600;

export interface Clock {
  /** From 0 to 1, how much of the day is over. */
  time: number;
  /** How long the day lasts, in milliseconds. */
  length: number;
  /** One can see people act: else they stand where the day led them. */
  readable: boolean;
}

const prefersStill = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Story {
  days: number;
  /** Where to start, and where there is nothing more to see. */
  first: number;
  last: number;
  /** Whether anyone uses the product on a day. */
  isBusy: (day: number) => boolean;
}

/** The day on screen, chosen or played. */
export function usePlayer({ days, first, last, isBusy }: Story) {
  const [day, setDay] = useState(() => (prefersStill() ? last : first));
  const [playing, setPlaying] = useState(() => !prefersStill());
  const clock = useRef<Clock>({
    time: 0,
    length: FIRST_DAY_MS,
    readable: playing,
  });
  const current = useRef(day);
  current.current = day;
  const busy = useRef(isBusy);
  busy.current = isBusy;

  useEffect(() => {
    if (!playing) return;
    const shortest = STORY_MS / days;
    let slow = FIRST_DAY_MS;
    const lengthOf = (day: number) =>
      busy.current(day)
        ? slow
        : Math.max(shortest, Math.min(slow, EMPTY_DAY_MS));
    let length = lengthOf(current.current);
    let then = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // A hidden tab stops the frames: no jump when it comes back.
      let time = clock.current.time + Math.min(100, now - then) / length;
      then = now;
      let next = current.current;
      while (time >= 1 && next < last) {
        time = (time - 1) * length;
        if (busy.current(next)) slow = Math.max(shortest, slow * FASTER);
        next++;
        length = lengthOf(next);
        time /= length;
      }
      clock.current = { time, length, readable: length > READABLE_MS };
      if (next !== current.current) setDay(next);
      if (time >= 1) {
        clock.current.readable = false;
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, days, last]);

  const play = (from: number) => {
    clock.current = { time: 0, length: FIRST_DAY_MS, readable: true };
    setDay(from);
    setPlaying(true);
  };

  return {
    // The story may have become shorter.
    day: Math.min(day, days - 1),
    playing,
    clock,
    toggle: () => {
      if (!playing) return play(day >= last ? first : day);
      clock.current.readable = false;
      setPlaying(false);
    },
    choose: (chosen: number) => {
      clock.current.readable = false;
      setPlaying(false);
      setDay(Math.max(0, Math.min(days - 1, chosen)));
    },
    /** From the start, unless motion is unwelcome. */
    replay: (from: number, until: number) =>
      prefersStill() ? setDay(until) : play(from),
  };
}
export type Player = ReturnType<typeof usePlayer>;
