/** An event, and when it happens, in seconds since midnight. */
export interface LoggedEvent {
  step: number;
  time: number;
}

/** A row of the table of events. */
export interface EventRow extends LoggedEvent {
  day: number;
  /** Counted from their first one. */
  session: number;
}

/** What is not in the table: days without any event. */
export interface Silence {
  day: number;
  silent: number;
}

/** Everything known of a person until a day, from their sessions of each day. */
export function readLog(
  life: LoggedEvent[][][],
  until: number,
): (EventRow | Silence)[] {
  const log: (EventRow | Silence)[] = [];
  let session = 0;
  let silence: Silence | null = null;
  for (let day = 0; day <= until; day++) {
    if (life[day].length > 0) {
      silence = null;
      for (const events of life[day]) {
        session++;
        for (const event of events) log.push({ day, session, ...event });
      }
    } else if (silence) {
      silence.silent++;
    } else if (session > 0) {
      silence = { day, silent: 1 };
      log.push(silence);
    }
  }
  return log;
}
