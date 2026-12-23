import type { AxisDisplay } from "@/features/axes/axisDisplaySpec";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

interface Props {
  axis: AxisDisplay;
  currentValue: string;
  onSelect: (value: string) => void;
}

export function AxisPopover({ axis, currentValue, onSelect }: Props) {
  return (
    <div className="flex flex-col">
      <p className="text-xs text-faint px-2.5 pt-1.5 pb-0.5">{axis.label}</p>
      {axis.values.map((v) => (
        <button
          key={v.value}
          onClick={() => onSelect(v.value)}
          className={cn(
            "flex items-center gap-3 px-2.5 py-1.5 rounded-md text-left transition-colors w-full",
            v.value === currentValue ? "bg-selected" : "hover:bg-muted",
          )}
        >
          <svg
            viewBox="0 0 52 28"
            width={40}
            height={16}
            aria-hidden="true"
            className={cn(
              "shrink-0",
              v.value === currentValue ? "text-foreground" : "text-faint",
            )}
          >
            <polyline
              points={v.sparkPoints}
              stroke="currentColor"
              strokeWidth={1.5}
              fill="none"
            />
          </svg>
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-medium">{v.label}</span>
            <span className="text-xs text-muted-foreground leading-tight">
              {v.description}
            </span>
          </div>
          {v.value === currentValue && (
            <Check size={14} aria-hidden className="ml-auto shrink-0" />
          )}
        </button>
      ))}
    </div>
  );
}
