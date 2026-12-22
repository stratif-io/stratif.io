import { ParameterSlider } from "@stratif-io/design-system";
import { MathFormula } from "@/lib/math/MathFormula";
import { CONCEPTS, type Concept } from "./concepts";

interface Props<K extends Concept> {
  concepts: readonly K[];
  settings: Record<K, number>;
  onMove: (concept: K, change: Record<string, number>) => void;
}

export function ConceptSliders<K extends Concept>({
  concepts,
  settings,
  onMove,
}: Props<K>) {
  return (
    <section
      aria-label="Settings"
      className="grid gap-x-6 gap-y-3 sm:grid-cols-3 lg:col-start-1"
    >
      {concepts.map((concept) => {
        const { label, symbol, hint, color, display, min, max, step } =
          CONCEPTS[concept];
        return (
          <ParameterSlider
            key={concept}
            label={label}
            symbol={<MathFormula latex={symbol} className={`term-${symbol}`} />}
            hint={hint}
            value={settings[concept]}
            display={display(settings[concept])}
            min={min}
            max={max}
            step={step}
            onChange={(value) => onMove(concept, { [concept]: value })}
            className={color}
          />
        );
      })}
    </section>
  );
}
