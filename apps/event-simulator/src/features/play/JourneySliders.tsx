import { Slider } from "@stratif-io/design-system";
import { chancePercent } from "@/features/shared/format";
import {
  canStartOver,
  withBack,
  withNext,
  type JourneyStep,
} from "@/model/journey";

interface Props {
  journey: JourneyStep[];
  onAdjust: (i: number, what: keyof JourneyStep, step: JourneyStep) => void;
}

/** The chances behind a session, step after step. */
export const JourneySliders = ({ journey, onAdjust }: Props) => (
  <div className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3 lg:grid-cols-1">
    {journey.map((step, i) => {
      const { event, again, next, back } = step;
      return (
        <div key={i} className="min-w-0">
          <h3 className="truncate text-sm font-medium" title={event}>
            {event}
          </h3>
          <div className="gap-x-4 lg:grid lg:grid-cols-2">
            <Chance
              name={`${event} again`}
              text="Do it again"
              value={again}
              max={0.95}
              onChange={(value) =>
                onAdjust(i, "again", { ...step, again: value })
              }
            />
            {i < journey.length - 1 && (
              <Chance
                name={`${event} to ${journey[i + 1].event}`}
                text="Go on"
                value={next}
                max={1}
                onChange={(value) => onAdjust(i, "next", withNext(step, value))}
              />
            )}
            {canStartOver(i) && (
              <Chance
                name={`${event} back to ${journey[1].event}`}
                text="Start over"
                value={back}
                max={0.95}
                onChange={(value) => onAdjust(i, "back", withBack(step, value))}
              />
            )}
          </div>
        </div>
      );
    })}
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
      <span className="font-mono tabular-nums">{chancePercent(value)}</span>
    </span>
    <Slider
      value={[value]}
      min={0}
      max={max}
      step={0.001}
      onValueChange={([chance]) => onChange(chance)}
      thumbProps={{
        "aria-label": name,
        "aria-valuetext": chancePercent(value),
      }}
      className="py-1.5"
    />
  </div>
);
