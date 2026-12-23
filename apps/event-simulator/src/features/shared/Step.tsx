import type { ReactNode } from "react";
import { MathFormula } from "@/lib/math/MathFormula";
import { people } from "./format";

interface Props {
  name: string;
  latex: string;
  /** What the formula gives. */
  result: string;
  /** How much it moved with the last concept. */
  change?: string;
  /** What is counted among the people. */
  children: ReactNode;
}

/** One formula, and the people to compare it with. */
export const Step = ({ name, latex, result, change, children }: Props) => (
  <section aria-label={name} className="border-t py-2 first:border-t-0">
    <div className="flex items-baseline gap-3">
      <h3 className="font-semibold">{name}</h3>
      <span className="ml-auto text-xs text-muted-foreground">{change}</span>
      <strong className="text-xl font-semibold">{result}</strong>
    </div>
    <div className="my-1 overflow-x-auto overflow-y-hidden text-sm">
      <MathFormula latex={latex} />
    </div>
    <p className="text-sm text-muted-foreground">Counted: {children}</p>
  </section>
);

/** A number that can be counted among the people. */
export const Count = ({ children }: { children: number | string }) => (
  <span className="font-semibold text-foreground">
    {typeof children === "number" ? people(children) : children}
  </span>
);
