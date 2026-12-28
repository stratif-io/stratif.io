import * as React from "react";
import { cn } from "../../lib/utils";

/** Scrolls to a cell that is out of sight. The first column can stay over the others. */
function reveal(box: HTMLElement, cell: Element) {
  const edge = box.getBoundingClientRect();
  const { left, right } = cell.getBoundingClientRect();
  const first = box.querySelector("th, td")!;
  const isKept =
    first !== cell && getComputedStyle(first).position === "sticky";
  const start = edge.left + (isKept ? first.getBoundingClientRect().width : 0);
  if (right > edge.right) box.scrollLeft += right - edge.right;
  else if (left < start) box.scrollLeft -= start - left;
}

/** Wider than its place, it scrolls, and fades at its edge as long as there is more to see. */
const Table = React.forwardRef<
  HTMLTableElement,
  React.HTMLAttributes<HTMLTableElement>
>(({ className, ...props }, ref) => {
  const box = React.useRef<HTMLDivElement>(null);
  /** How wide the scroll bar beside the fading edge is. Nothing when all of it is there. */
  const [bar, setBar] = React.useState<number>();

  const look = React.useCallback(() => {
    const { scrollLeft, scrollWidth, clientWidth, offsetWidth } = box.current!;
    const hasMore = scrollWidth - clientWidth - scrollLeft > 1;
    setBar(hasMore ? Math.max(0, offsetWidth - clientWidth) : undefined);
  }, []);

  React.useLayoutEffect(() => {
    look();
    const observer = new ResizeObserver(look);
    observer.observe(box.current!);
    observer.observe(box.current!.firstElementChild!);
    return () => observer.disconnect();
  }, [look]);

  const hasMore = bar !== undefined;
  return (
    <div
      ref={box}
      data-more={hasMore || undefined}
      className="relative w-full overflow-auto"
      style={
        hasMore
          ? {
              maskImage: `linear-gradient(to left, #000 ${bar}px, transparent ${bar}px, #000 ${bar + 64}px)`,
            }
          : undefined
      }
      onScroll={look}
      onFocus={({ target, currentTarget }) => {
        // The head of a table stays in place: browsers do not scroll to what is in it.
        // Only for the keyboard: a click would not end on the button where it started.
        const cell = target.closest("th, td");
        if (cell && target.matches(":focus-visible"))
          reveal(currentTarget, cell);
      }}
    >
      <table
        ref={ref}
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  );
});
Table.displayName = "Table";

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead ref={ref} className={cn("[&_tr]:border-b", className)} {...props} />
));
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn("[&_tr:last-child]:border-0", className)}
    {...props}
  />
));
TableBody.displayName = "TableBody";

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
      "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
      className,
    )}
    {...props}
  />
));
TableFooter.displayName = "TableFooter";

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
      "border-b transition-colors hover:bg-muted data-[state=selected]:bg-muted",
      className,
    )}
    {...props}
  />
));
TableRow.displayName = "TableRow";

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "h-9 px-3 text-left align-middle text-[12.5px] font-normal text-faint first:pl-0 last:pr-0 [&:has([role=checkbox])]:pr-0",
      className,
    )}
    {...props}
  />
));
TableHead.displayName = "TableHead";

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
      "px-3 py-2.5 align-middle first:pl-0 last:pr-0 [&:has([role=checkbox])]:pr-0",
      className,
    )}
    {...props}
  />
));
TableCell.displayName = "TableCell";

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn("mt-4 text-sm text-muted-foreground", className)}
    {...props}
  />
));
TableCaption.displayName = "TableCaption";

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
};
