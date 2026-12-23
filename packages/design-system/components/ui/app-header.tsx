import type { ReactNode } from "react";
import { Menu } from "lucide-react";
import { cn } from "../../lib/utils";

export interface AppHeaderProps {
  onMenuClick?: () => void;
  title?: string;
  badge?: ReactNode;
  children?: ReactNode;
  className?: string;
}

export function AppHeader({
  onMenuClick,
  title,
  badge,
  children,
  className,
}: AppHeaderProps) {
  return (
    <header
      className={cn(
        "flex h-14 shrink-0 items-center gap-2 bg-background px-3",
        className,
      )}
    >
      {onMenuClick && (
        <button
          onClick={onMenuClick}
          aria-label="Toggle sidebar"
          className="grid size-11 shrink-0 place-items-center rounded-md text-foreground transition-colors hover:bg-accent"
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
      )}
      {title && <span className="text-[15px] font-semibold">{title}</span>}
      {badge}
      {(onMenuClick || title || badge) && <div className="flex-1" />}
      {children}
    </header>
  );
}
