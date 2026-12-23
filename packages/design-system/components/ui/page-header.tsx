import { TYPOGRAPHY } from "../../lib/constants";
import { cn } from "../../lib/utils";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  className?: string;
}

export function PageHeader({ title, subtitle, className }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-[7px]", className)}>
      <h1 className={TYPOGRAPHY.pageTitle}>{title}</h1>
      {subtitle && (
        <p className="text-[15.5px] text-muted-foreground">{subtitle}</p>
      )}
    </div>
  );
}
