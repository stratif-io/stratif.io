import { ArrowRight } from "lucide-react";

const LAST = /\S.{0,7}$/su; // letters: the arrow never starts a line alone

export interface NextQuestionProps {
  label: string;
  onSelect: () => void;
}

/** The question that comes after an answer, at the end of its words. */
export function NextQuestion({ label, onSelect }: NextQuestionProps) {
  const last = label.match(LAST)?.[0] ?? "";
  return (
    <button
      type="button"
      onClick={onSelect}
      className="text-left font-semibold text-foreground underline decoration-mark decoration-[1.5px] underline-offset-[5px] transition-colors hover:decoration-foreground max-desk:py-1.5"
    >
      {label.slice(0, label.length - last.length)}
      <span className="whitespace-nowrap">
        {last}
        <ArrowRight
          aria-hidden="true"
          className="ml-1 inline size-3.5 align-[-2px]"
        />
      </span>
    </button>
  );
}
