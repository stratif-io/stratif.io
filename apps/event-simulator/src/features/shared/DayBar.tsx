import type { ReactNode } from "react";
import { Shuffle } from "lucide-react";
import { Button, Slider } from "@stratif-io/design-system";
import { DAYS, type useDays } from "./useDays";

interface Props {
  days: ReturnType<typeof useDays>;
  onOtherPeople: () => void;
  children?: ReactNode;
}

export function DayBar({ days, onOtherPeople, children }: Props) {
  const { day, playing, togglePlay, chooseDay } = days;
  return (
    <div className="mb-2.5 flex items-center gap-3">
      <Button size="sm" className="w-16" onClick={togglePlay}>
        {playing ? "Pause" : "Play"}
      </Button>
      <Slider
        value={[day]}
        min={1}
        max={DAYS}
        step={1}
        onValueChange={([d]) => chooseDay(d)}
        thumbProps={{ "aria-label": "Day", "aria-valuetext": String(day) }}
        className="flex-1 py-2"
      />
      <span className="w-14 text-sm font-semibold tabular-nums">Day {day}</span>
      {children}
      <Button
        size="sm"
        variant="outline"
        aria-label="Other people"
        title="Draw other people"
        onClick={onOtherPeople}
      >
        <Shuffle size={14} />
      </Button>
    </div>
  );
}
