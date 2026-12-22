import type { ReactNode } from "react";
import { cn } from "@stratif-io/design-system";
import { MathFormula } from "@/lib/math/MathFormula";
import { people } from "./format";

interface Props {
  name: string;
  latex: string;
  /** What the formula gives. */
  result: string;
  /** How much it moved with the last concept. */
  change?: string;
  /** Colour of the dots it predicts. */
  color: string;
  /** What is counted in the dots. */
  children: ReactNode;
  pressed: boolean;
  onPress: () => void;
  onPoint: (inside: boolean) => void;
}

/** One formula, and the dots to compare it with. */
export function Step(props: Props) {
  return (
    <button
      type="button"
      aria-pressed={props.pressed}
      onClick={props.onPress}
      onPointerEnter={(e) => e.pointerType === "mouse" && props.onPoint(true)}
      onPointerLeave={() => props.onPoint(false)}
      className={cn(
        "block w-full border-t px-2.5 py-2 text-left hover:bg-accent",
        props.pressed && "bg-accent",
      )}
    >
      <span className="flex items-baseline gap-3">
        <span className="font-semibold">{props.name}</span>
        <span className="ml-auto text-xs text-muted-foreground">
          {props.change}
        </span>
        <strong className="text-xl font-semibold">{props.result}</strong>
      </span>
      <span className="my-1 block overflow-x-auto overflow-y-hidden text-sm">
        <MathFormula latex={props.latex} />
      </span>
      <span className="block text-sm text-muted-foreground">
        <span
          aria-hidden
          className="mr-1.5 inline-block size-2.5 rounded-full"
          style={{ background: props.color }}
        />
        Dots: {props.children}
      </span>
    </button>
  );
}

/** A number that can be counted in the dots. */
export const Count = ({ children }: { children: number | string }) => (
  <span className="font-semibold text-foreground">
    {typeof children === "number" ? people(children) : children}
  </span>
);
