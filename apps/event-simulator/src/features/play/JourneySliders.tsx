import { Slider } from "@stratif-io/design-system";
import { wholePercent } from "@/features/shared/format";
import type { JourneyStep } from "@/model/journey";

interface Props {
  journey: JourneyStep[];
  onAdjust: (step: number, change: Partial<JourneyStep>) => void;
}

/** The chances behind a session, step after step. */
export const JourneySliders = ({ journey, onAdjust }: Props) => (
  <div className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
    {journey.map(({ event, next, again }, i) => (
      <div key={i} className="min-w-0">
        <h3 className="truncate text-sm font-medium" title={event}>
          {event}
        </h3>
        <Chance
          name={`${event} again`}
          text="Do it again"
          value={again}
          max={0.95}
          onChange={(value) => onAdjust(i, { again: value })}
        />
        {i < journey.length - 1 && (
          <Chance
            name={`${event} to ${journey[i + 1].event}`}
            text="Go on"
            value={next}
            max={1}
            onChange={(value) => onAdjust(i, { next: value })}
          />
        )}
      </div>
    ))}
  </div>
);

interface ChanceProps {
  name: string;
  text: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}

const Chance = ({ name, text, value, max, onChange }: ChanceProps) => (
  <div>
    <span className="flex justify-between text-xs">
      <span className="text-muted-foreground">{text}</span>
      <span className="font-mono tabular-nums">{wholePercent(value)}</span>
    </span>
    <Slider
      value={[value]}
      min={0}
      max={max}
      step={0.01}
      onValueChange={([chance]) => onChange(chance)}
      thumbProps={{
        "aria-label": name,
        "aria-valuetext": wholePercent(value),
      }}
      className="py-1.5"
    />
  </div>
);
