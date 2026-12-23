import { useState, useEffect, useRef } from "react";
import { ChevronDown, Columns3, Info } from "lucide-react";
import { MathFormula } from "@/lib/math/MathFormula";
import type { GhostLine } from "@/features/preview/KpiChart";
import type { FormulaVariable } from "@/features/preview/formulaRegistry";
import { AXIS_DISPLAY } from "@/features/axes/axisDisplaySpec";
import { AxisPopover } from "@/features/studio/AxisPopover";
import type { PipelineStep } from "./kpiPipelineConfigs";

function latexToPlain(latex: string): string {
  return latex
    .replace(/\\alpha/g, "α")
    .replace(/\\beta/g, "β")
    .replace(/\\gamma/g, "γ")
    .replace(/\\delta/g, "δ")
    .replace(/\\sigma/g, "σ")
    .replace(/\\tau/g, "τ")
    .replace(/\\delta/g, "δ")
    .replace(/\\text\{[^}]*\}/g, "")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/[{}_^]/g, "")
    .trim();
}

export function ParamInput({
  externalValue,
  onCommit,
}: {
  externalValue: number;
  onCommit: (val: number) => void;
}) {
  const [draft, setDraft] = useState(String(externalValue));

  // Sync when external value changes (e.g. preset switch) but only when not focused
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setDraft(String(externalValue));
    }
  }, [externalValue]);

  return (
    <input
      ref={inputRef}
      type="number"
      min={1}
      value={draft}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const n = parseFloat(draft);
        if (!isNaN(n) && n > 0) onCommit(n);
        else setDraft(String(externalValue));
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        e.stopPropagation();
      }}
      className="w-20 h-7 rounded-md bg-muted px-2 text-right text-xs font-semibold text-foreground shrink-0"
    />
  );
}

export function PipelineFormula({
  ghostLines,
  mainColor,
  focusedKey,
  clickedKey,
  onHover,
  onClick,
  steps,
  axisMap: _axisMap,
  footnote,
  latexOverrides = {},
  axes = {},
  onAxisChange,
  checkedSteps,
  onToggleStep,
  allVars = [],
  allParams = [],
  editableParams,
}: {
  ghostLines: GhostLine[];
  mainColor: string;
  focusedKey: string | null;
  clickedKey: string | null;
  onHover: (key: string | null) => void;
  onClick: (key: string) => void;
  steps: PipelineStep[];
  axisMap: Record<string, string>;
  footnote?: string;
  latexOverrides?: Record<string, string>;
  axes?: Record<string, string>;
  onAxisChange?: (axisId: string, value: string) => void;
  checkedSteps?: Set<string>;
  onToggleStep?: (key: string) => void;
  allVars?: FormulaVariable[];
  allParams?: { sym: string; name: string; value: string }[];
  editableParams?: Record<string, (val: number) => void>;
}) {
  const colorMap: Record<string, string> = { __main__: mainColor };
  for (const g of ghostLines) colorMap[g.key] = g.color;
  const [openAxisKey, setOpenAxisKey] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-0.5" data-pipeline-formula>
      {steps.map((step) => {
        const stepColor =
          step.lineKey === "__main__"
            ? mainColor
            : (colorMap[step.lineKey] ?? step.color);
        const latex = latexOverrides[step.lineKey] ?? step.latex;
        const isActive = focusedKey === step.lineKey;
        const isDimmed = focusedKey !== null && !isActive;
        const isChecked = checkedSteps?.has(step.lineKey) ?? false;

        const stepVars = step.tooltipVarSymbols
          ? allVars.filter((v) => step.tooltipVarSymbols!.includes(v.symbol))
          : [];
        const stepParams = step.tooltipParamSyms
          ? allParams.filter((p) => step.tooltipParamSyms!.includes(p.sym))
          : [];
        const hasTooltip = stepVars.length > 0 || stepParams.length > 0;

        return (
          <div
            key={step.lineKey}
            className={[
              "group/step flex items-center gap-2 rounded-lg px-2.5 py-2 transition-all cursor-pointer",
              isActive ? "bg-muted" : "hover:bg-muted",
              isDimmed ? "opacity-35" : "opacity-100",
            ].join(" ")}
            onMouseEnter={() => onHover(step.lineKey)}
            onMouseLeave={() => onHover(null)}
            onClick={() => onClick(step.lineKey)}
          >
            {/* Color dot */}
            <span
              className="size-2.5 rounded-[3px] shrink-0"
              style={{ backgroundColor: stepColor }}
            />

            {/* Label + formula */}
            <div className="relative flex-1 min-w-0">
              <button
                type="button"
                className="w-full text-left"
                onClick={(e) => {
                  e.stopPropagation();
                  onClick(step.lineKey);
                }}
              >
                <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1 leading-none">
                  {step.label}
                  {hasTooltip && (
                    <Info
                      size={12}
                      aria-hidden
                      className="opacity-0 group-hover/step:opacity-100 transition-opacity text-faint"
                    />
                  )}
                </p>
                <div className="overflow-x-auto text-sm leading-none">
                  <MathFormula latex={latex} />
                </div>
              </button>

              {hasTooltip && clickedKey === step.lineKey && (
                <div className="absolute left-0 bottom-full mb-1 z-30 bg-popover rounded-xl shadow-lift px-3 py-2 min-w-64 max-w-sm">
                  {stepVars.map((v, i) => {
                    const plain = latexToPlain(v.symbol);
                    const matchedParam = stepParams.find(
                      (p) => p.sym === plain || p.sym === v.symbol,
                    );
                    const varAxisId = step.axisVarMap?.[v.symbol];
                    const varAxisDisplay = varAxisId
                      ? AXIS_DISPLAY[varAxisId]
                      : null;
                    const varAxisVal = varAxisId ? (axes[varAxisId] ?? "") : "";
                    const varAxisLabel = varAxisDisplay
                      ? (varAxisDisplay.values.find(
                          (av) => av.value === varAxisVal,
                        )?.label ?? varAxisVal)
                      : "";
                    const axisKey = `${step.lineKey}:${v.symbol}`;
                    const isAxisOpen = openAxisKey === axisKey;
                    return (
                      <div key={v.symbol} className={i > 0 ? "border-t" : ""}>
                        <div className="flex items-center gap-2 py-1">
                          <span className="shrink-0 text-xs leading-none">
                            <MathFormula latex={v.symbol} />
                          </span>
                          <span className="text-xs text-muted-foreground leading-snug flex-1">
                            {v.meaning}
                          </span>
                          {varAxisDisplay && onAxisChange ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenAxisKey((prev) =>
                                  prev === axisKey ? null : axisKey,
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted hover:bg-selected transition-colors shrink-0"
                            >
                              <span className="text-xs font-semibold text-foreground leading-none">
                                {varAxisLabel}
                              </span>
                              <ChevronDown
                                size={12}
                                aria-hidden
                                className={
                                  isAxisOpen
                                    ? "rotate-180 text-faint"
                                    : "text-faint"
                                }
                              />
                            </button>
                          ) : (
                            matchedParam && (
                              <span className="text-xs font-semibold text-foreground shrink-0">
                                {matchedParam.value}
                              </span>
                            )
                          )}
                        </div>
                        {isAxisOpen && varAxisDisplay && onAxisChange && (
                          <div
                            className="pb-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <AxisPopover
                              axis={varAxisDisplay}
                              currentValue={varAxisVal}
                              onSelect={(val) => {
                                onAxisChange!(varAxisId!, val);
                                setOpenAxisKey(null);
                              }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {stepParams
                    .filter((p) => {
                      const plain = latexToPlain(p.sym);
                      return !stepVars.some(
                        (v) =>
                          latexToPlain(v.symbol) === plain ||
                          v.symbol === p.sym,
                      );
                    })
                    .map((p, i) => (
                      <div
                        key={p.sym}
                        className={`flex items-center gap-2 py-1 border-t ${stepVars.length === 0 && i === 0 ? "border-0" : ""}`}
                      >
                        <span className="shrink-0 text-xs font-semibold">
                          {p.sym}
                        </span>
                        <span className="text-xs text-muted-foreground flex-1 leading-snug">
                          {p.name}
                        </span>
                        {editableParams?.[p.sym] ? (
                          <ParamInput
                            externalValue={parseFloat(p.value)}
                            onCommit={editableParams[p.sym]}
                          />
                        ) : (
                          <span className="text-xs font-semibold text-foreground shrink-0">
                            {p.value}
                          </span>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Add-column toggle — rightmost, icon-only */}
            {onToggleStep && step.lineKey !== "__main__" && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleStep(step.lineKey);
                }}
                title={
                  isChecked ? "Remove column from table" : "Add column to table"
                }
                aria-pressed={isChecked}
                className={[
                  "shrink-0 size-7 rounded-md flex items-center justify-center transition-colors hover:bg-selected hover:text-foreground",
                  isChecked ? "bg-selected text-foreground" : "text-faint",
                ].join(" ")}
              >
                <Columns3 size={14} aria-hidden />
              </button>
            )}
          </div>
        );
      })}
      {/* Optional footnote */}
      {footnote && <p className="text-xs text-faint px-2.5 pt-1">{footnote}</p>}
    </div>
  );
}
