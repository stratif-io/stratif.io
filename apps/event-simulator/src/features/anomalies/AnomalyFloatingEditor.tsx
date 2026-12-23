import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { SimEvent } from "@/types/simulation";
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@stratif-io/design-system";
import { ANOMALY_SPEC, anomalyTypeColor } from "@/lib/twin";

interface Props {
  anomaly: SimEvent;
  x: number;
  y: number;
  onChange: (next: SimEvent) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function AnomalyFloatingEditor({
  anomaly,
  x,
  y,
  onChange,
  onDelete,
  onClose,
}: Props) {
  const [local, setLocal] = useState<SimEvent>(anomaly);

  useEffect(() => {
    setLocal(anomaly);
  }, [anomaly]);

  const emit = (next: SimEvent) => {
    setLocal(next);
    onChange(next);
  };

  const spec = ANOMALY_SPEC[local.type] ?? ANOMALY_SPEC.marketing_campaign;
  const color = anomalyTypeColor(local.type);

  const setType = (newType: string) => {
    const newSpec = ANOMALY_SPEC[newType] ?? spec;
    const effect: Record<string, number> = {};
    for (const f of newSpec.effectFields) effect[f.key] = f.default;
    emit({ ...local, type: newType, effect });
  };

  const clampedX = Math.min(
    x,
    (typeof window !== "undefined" ? window.innerWidth : 800) - 272,
  );
  const clampedY = Math.min(
    y,
    (typeof window !== "undefined" ? window.innerHeight : 600) - 344,
  );

  return (
    <div
      data-floating-editor
      style={{ position: "fixed", left: clampedX, top: clampedY, zIndex: 50 }}
      className="rounded-xl bg-popover text-popover-foreground shadow-lift p-4 w-64 flex flex-col gap-3"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span
            className="size-2.5 rounded-[3px] shrink-0"
            style={{ backgroundColor: color }}
            aria-hidden
          />
          <span className="text-sm font-semibold">Edit event</span>
        </div>
        <button
          aria-label="close"
          className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={onClose}
        >
          <X size={14} aria-hidden />
        </button>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="fe-type" className="text-xs text-muted-foreground">
          Type
        </Label>
        <Select value={local.type} onValueChange={setType}>
          <SelectTrigger id="fe-type" aria-label="type" className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.values(ANOMALY_SPEC).map((s) => (
              <SelectItem key={s.type} value={s.type} className="text-xs">
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="fe-name" className="text-xs text-muted-foreground">
          Name
        </Label>
        <Input
          id="fe-name"
          aria-label="name"
          value={local.name ?? ""}
          onChange={(e) => emit({ ...local, name: e.target.value })}
          className="h-8 text-xs"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <Label
            htmlFor="fe-start-date"
            className="text-xs text-muted-foreground"
          >
            Start date
          </Label>
          <Input
            id="fe-start-date"
            aria-label="start date"
            type="date"
            value={local.start_date ?? ""}
            onChange={(e) => emit({ ...local, start_date: e.target.value })}
            className="h-8 text-xs"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label
            htmlFor="fe-end-date"
            className="text-xs text-muted-foreground"
          >
            End date
          </Label>
          <Input
            id="fe-end-date"
            aria-label="end date"
            type="date"
            value={local.end_date ?? ""}
            onChange={(e) => emit({ ...local, end_date: e.target.value })}
            className="h-8 text-xs"
          />
        </div>
      </div>

      {spec.effectFields.map((f) => (
        <div key={f.key} className="flex flex-col gap-1">
          <Label
            htmlFor={`fe-${f.key}`}
            className="text-xs text-muted-foreground"
          >
            {f.label}
          </Label>
          <Input
            id={`fe-${f.key}`}
            aria-label={f.label}
            type="number"
            step="0.1"
            min={f.min}
            max={f.max}
            value={local.effect[f.key] ?? f.default}
            onChange={(e) =>
              emit({
                ...local,
                effect: { ...local.effect, [f.key]: Number(e.target.value) },
              })
            }
            className="h-8 text-xs"
          />
        </div>
      ))}

      <button
        type="button"
        onClick={onDelete}
        className="self-start text-xs font-medium text-destructive hover:underline"
      >
        Delete
      </button>
    </div>
  );
}
