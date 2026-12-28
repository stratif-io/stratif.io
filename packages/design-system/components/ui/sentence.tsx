import {
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
} from "react";
import { Plus } from "lucide-react";
import { cn } from "../../lib/utils";
import { ValueIcon, type IconName } from "./value";

/** The question of a page, in plain words. The ones that can change are a `Word`. */
export function Sentence({
  className,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn(
        "text-pretty text-[17px] leading-[1.75] text-muted-foreground max-desk:text-[16.5px] max-desk:leading-[1.95]",
        className,
      )}
      {...props}
    />
  );
}

export interface WordProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** What the word stands for: "Country". */
  name: string;
}

export const Word = forwardRef<
  HTMLButtonElement,
  WordProps & { icon?: IconName }
>(({ name, icon, className, children, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    aria-label={`${name}: ${children}`}
    data-word={name}
    className={cn(
      "-mx-px inline whitespace-normal wrap-anywhere border-b-2 border-mark px-px pt-px text-left font-semibold leading-[1.3] text-foreground transition-colors hover:border-foreground hover:bg-accent focus-visible:rounded-[3px] aria-expanded:border-foreground aria-expanded:bg-accent",
      className,
    )}
    {...props}
  >
    {icon && (
      <ValueIcon name={icon} className="mr-1.5 inline align-[-0.15em]" />
    )}
    {children}
  </button>
));
Word.displayName = "Word";

/** The small button that adds something to the sentence. */
export const AddWord = forwardRef<HTMLButtonElement, WordProps>(
  ({ name, className, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      aria-label={name}
      title={name}
      className={cn(
        "relative -top-px inline-grid size-6 place-items-center rounded-md bg-muted align-middle text-muted-foreground transition-colors hover:bg-selected hover:text-foreground aria-expanded:bg-selected aria-expanded:text-foreground max-desk:size-8",
        className,
      )}
      {...props}
    >
      <Plus className="size-3.5" aria-hidden="true" />
    </button>
  ),
);
AddWord.displayName = "AddWord";
