import { cn } from "../../lib/utils";

/** The place of what is being computed. It can say what that is. */
function Skeleton({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "relative grid place-items-center overflow-hidden rounded-md bg-muted",
        "after:absolute after:inset-0 after:-translate-x-full after:animate-shine after:bg-light",
        className,
      )}
      {...props}
    >
      {children && (
        <span className="animate-late text-center text-[14.5px] text-muted-foreground">
          {children}
        </span>
      )}
    </div>
  );
}

export { Skeleton };
