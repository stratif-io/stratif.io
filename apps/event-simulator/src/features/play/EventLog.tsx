import { useEffect, useMemo, useState, type MutableRefObject } from "react";
import { nameDay, nameTime } from "@/features/shared/dates";
import { people, plural } from "@/features/shared/format";
import type { JourneyStep } from "@/model/journey";
import { readLog, type LoggedEvent } from "./log";
import { stopAt, stopsOf } from "./stops";
import type { Clock } from "./usePlayer";

/** Older rows are only counted. */
const MOST_ROWS = 100;

interface Props {
  /** Their sessions of each day. */
  life: LoggedEvent[][][];
  /** Which person: not all start their day at the same time. */
  followed: number;
  day: number;
  journey: JourneyStep[];
  start: string | null;
  /** The simulator knows it, their log does not. */
  hasLeft: boolean;
  clock: MutableRefObject<Clock>;
  playing: boolean;
}

/** Events of the day already done, by the dot that walks in the scene. */
function useDone(
  sessions: LoggedEvent[][],
  followed: number,
  day: number,
  clock: MutableRefObject<Clock>,
  playing: boolean,
) {
  const [seen, setSeen] = useState({ day: -1, done: 0 });
  useEffect(() => {
    if (!playing || sessions.length === 0) return;
    const stops = stopsOf(
      sessions.map((events) => events.map(({ step }) => step)),
      0,
    );
    let frame = requestAnimationFrame(function tick() {
      if (!clock.current.readable) return;
      const now = Math.min(
        stops.length - 1,
        stopAt(clock.current.time, stops.length, followed),
      );
      const done = stops[now]?.done ?? 0;
      setSeen((seen) =>
        seen.day === day && seen.done === done ? seen : { day, done },
      );
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [sessions, followed, day, clock, playing]);
  // Days that fly by, or that the reader chose, are shown whole.
  if (!playing || !clock.current.readable) return Infinity;
  return seen.day === day ? seen.done : 0;
}

/** The table that an analyst gets, written while the person acts. */
export function EventLog(props: Props) {
  const { life, followed, day, journey, start, hasLeft } = props;
  const { clock, playing } = props;
  const done = useDone(life[day], followed, day, clock, playing);
  const log = useMemo(() => readLog(life, day), [life, day]);
  const toCome = Math.max(0, life[day].flat().length - done);
  const written = log.slice(0, log.length - toCome);
  const rows = written.slice(-MOST_ROWS).reverse();
  const older = written.length - rows.length;

  return (
    <section
      aria-label="Event log"
      tabIndex={0}
      className="h-28 overflow-y-auto rounded-md border"
    >
      <table className="w-full text-left font-mono text-[11px] sm:text-xs tabular-nums">
        <thead className="sticky top-0 bg-muted text-muted-foreground">
          <tr>
            <th className="w-40 px-1.5 sm:px-3 sm:w-52 py-1 font-normal">
              timestamp
            </th>
            <th className="w-14 px-1.5 sm:px-3 sm:w-24 py-1 font-normal">
              session
            </th>
            <th className="px-1.5 sm:px-3 py-1 font-normal">event</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) =>
            "silent" in row ? (
              <tr key={written.length - i} className="text-muted-foreground">
                <td
                  colSpan={3}
                  className="px-1.5 sm:px-3 py-1 font-sans italic"
                >
                  No event for {plural(row.silent, "day")}.
                  {i === 0 &&
                    (hasLeft
                      ? " They left for good, but the log cannot say it."
                      : " Will they come back? The log cannot say it.")}
                </td>
              </tr>
            ) : (
              <tr key={written.length - i}>
                <td className="px-1.5 sm:px-3 py-0.5">
                  {nameDay(start, row.day)} {nameTime(row.time)}
                </td>
                <td className="px-1.5 sm:px-3 py-0.5">#{row.session}</td>
                <td className="px-1.5 sm:px-3 py-0.5">
                  {journey[row.step].event}
                </td>
              </tr>
            ),
          )}
          {(older > 0 || rows.length === 0) && (
            <tr className="text-muted-foreground">
              <td colSpan={3} className="px-1.5 sm:px-3 py-1 font-sans italic">
                {older > 0
                  ? `${people(older)} older rows`
                  : "Nothing yet: their first event writes the first row."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
