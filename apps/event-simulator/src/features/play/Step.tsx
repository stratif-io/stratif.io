import { useContext, type ReactNode } from "react";
import { cn } from "@stratif-io/design-system";
import { people } from "@/features/shared/format";
import { MathFormula } from "@/lib/math/MathFormula";
import { Lighting, type Light } from "./lights";

interface Props {
  name: string;
  /** Who it counts, among the people on screen. */
  light: Light;
  latex: string;
  /** What the formula gives. */
  result: string;
  /** How much it moved with the last concept. */
  change?: string;
  /** What is counted among the people. */
  children: ReactNode;
}

/** One formula, and the people to compare it with: pointing at it shows them. */
export function Step({ name, light, latex, result, change, children }: Props) {
  const lighting = useContext(Lighting);
  const isLit = lighting?.light === light;
  return (
    <section
      aria-label={name}
      onPointerEnter={(e) =>
        e.pointerType !== "touch" && lighting?.point(light)
      }
      onPointerLeave={() => lighting?.point(null)}
      className={cn(
        "-mx-2 rounded-md border-t px-2 py-2 first:border-t-0",
        isLit && "bg-muted",
      )}
    >
      <div className="flex items-baseline gap-3">
        <h3 className="font-semibold">
          <button
            type="button"
            aria-pressed={isLit}
            onClick={() => lighting?.pin(light)}
            className="rounded-sm text-left focus-visible:outline-2 focus-visible:outline-ring"
          >
            {name}
          </button>
          {lighting?.countsThem(light) && (
            <span
              title="Counts the person we follow"
              className="ml-1.5 inline-block size-2 rounded-full border-2 border-foreground"
            >
              <span className="sr-only">Counts the person we follow</span>
            </span>
          )}
        </h3>
        <span className="ml-auto text-xs text-muted-foreground">{change}</span>
        <strong className="text-xl font-semibold">{result}</strong>
      </div>
      <div className="my-1 overflow-x-auto overflow-y-hidden text-sm">
        <MathFormula latex={latex} />
      </div>
      <p className="text-sm text-muted-foreground">Counted: {children}</p>
    </section>
  );
}

/** A number that can be counted among the people. */
export const Count = ({ children }: { children: number | string }) => (
  <span className="font-semibold text-foreground">
    {typeof children === "number" ? people(children) : children}
  </span>
);
