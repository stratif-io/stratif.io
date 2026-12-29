import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { staysStill } from "./use-tween";

const MOMENT = 160; // as long as animate-leave, in index.css

/**
 * The parts of a figure, with those that were there a moment ago: they are
 * gone, and fade away as they were.
 */
export function useLeaving<Part extends { name: string }>(
  parts: Part[],
  /** How long they take, in milliseconds: as long as their animation. */
  moment = MOMENT,
): (Part & { isGone?: boolean })[] {
  const [gone, setGone] = useState<Part[]>([]);
  const names = JSON.stringify(parts.map(({ name }) => name));

  // This first effect reads what is on the screen, before the next one writes it.
  const screen = useRef(parts);
  useLayoutEffect(() => {
    const here: string[] = JSON.parse(names);
    const left = screen.current.filter(({ name }) => !here.includes(name));
    if (!left.length || staysStill()) return;
    setGone((all) => [
      ...all.filter(({ name }) => !left.some((part) => part.name === name)),
      ...left,
    ]);
  }, [names]);
  useLayoutEffect(() => {
    screen.current = parts;
  });

  useEffect(() => {
    if (!gone.length) return;
    const timer = setTimeout(() => setGone([]), moment);
    return () => clearTimeout(timer);
  }, [gone, moment]);

  const leaving = gone.filter(
    ({ name }) => !parts.some((part) => part.name === name),
  );
  return [...parts, ...leaving.map((part) => ({ ...part, isGone: true }))];
}
