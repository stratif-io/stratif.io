import { useState } from "react";
import { Button, cn, ParameterSlider } from "@stratif-io/design-system";
import { EFFECTS, KINDS, nameOf } from "@/features/shared/effects";
import { DAYS } from "@/features/shared/useDays";
import type { Moment } from "@/model/moments";

interface Props {
  moments: Moment[];
  day: number;
  onChange: (moments: Moment[]) => void;
}

/** What happens to the product: add it on the day on screen, then adjust. */
export function Moments({ moments, day, onChange }: Props) {
  const [chosen, setChosen] = useState<number | null>(null);
  const moment = chosen === null ? undefined : moments[chosen];

  const add = (kind: string) => {
    const added = KINDS[kind].map((moment) => ({
      ...moment,
      day,
      days: Math.min(moment.days, DAYS + 1 - day),
    }));
    onChange([...moments, ...added]);
    setChosen(moments.length);
  };
  const adjust = (change: Partial<Moment>) =>
    onChange(moments.map((m, i) => (i === chosen ? { ...m, ...change } : m)));
  const remove = () => {
    onChange(moments.filter((_, i) => i !== chosen));
    setChosen(null);
  };

  return (
    <section aria-label="Moments" className="border-t pt-3 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <h2 className="mr-1 font-medium">Make something happen</h2>
        {Object.keys(KINDS).map((kind) => (
          <Button
            key={kind}
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => add(kind)}
          >
            {kind}
          </Button>
        ))}
      </div>
      {moments.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {moments.map((m, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={i === chosen}
              onClick={() => setChosen(i === chosen ? null : i)}
              className={cn(
                "rounded-full bg-muted px-2.5 py-1 text-xs hover:bg-accent",
                i === chosen &&
                  "bg-foreground text-background hover:bg-foreground",
              )}
            >
              {nameOf(m)}, day {m.day}
            </button>
          ))}
        </div>
      )}
      {moment && (
        <div className="mt-3 grid items-end gap-x-6 gap-y-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <ParameterSlider
            label="Starts on day"
            value={moment.day}
            display={String(moment.day)}
            min={0}
            max={DAYS}
            step={1}
            onChange={(value) => adjust({ day: value })}
          />
          <ParameterSlider
            label="Lasts"
            value={moment.days}
            display={`${moment.days} days`}
            min={1}
            max={DAYS + 1}
            step={1}
            onChange={(value) => adjust({ days: value })}
          />
          <ParameterSlider
            label={EFFECTS[moment.effect].strength}
            value={moment.strength}
            display={EFFECTS[moment.effect].display(moment.strength)}
            min={0}
            max={EFFECTS[moment.effect].max}
            step={EFFECTS[moment.effect].step}
            onChange={(value) => adjust({ strength: value })}
          />
          <Button size="sm" variant="outline" onClick={remove}>
            Remove
          </Button>
        </div>
      )}
    </section>
  );
}
