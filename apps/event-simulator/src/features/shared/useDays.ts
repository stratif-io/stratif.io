import { useEffect, useState } from "react";

export const DAYS = 90;
const DAY_MS = 260;

/** The day on screen, chosen or played. */
export function useDays(firstDay: number) {
  const [day, setDay] = useState(firstDay);
  const [playing, setPlaying] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (day >= DAYS) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setDay(day + 1), DAY_MS);
    return () => clearTimeout(timer);
  }, [playing, day]);

  const togglePlay = () => {
    // The first time, tell the story from its start.
    if (!playing && (!touched || day >= DAYS)) setDay(1);
    setTouched(true);
    setPlaying(!playing);
  };

  // Day 0 has nothing to explain: everyone is there.
  const chooseDay = (d: number) => {
    setPlaying(false);
    setTouched(true);
    setDay(Math.max(1, d));
  };

  return { day, playing, togglePlay, chooseDay };
}
