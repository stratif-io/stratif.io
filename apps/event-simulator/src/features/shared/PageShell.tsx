import { useEffect, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";
import { AppHeader, Button, cn } from "@stratif-io/design-system";
import type { useTheme } from "@/hooks/useTheme";

interface Props {
  title: string;
  theme: ReturnType<typeof useTheme>;
  /** For a page that shows many things at once. */
  wide?: boolean;
  children: ReactNode;
}

export function PageShell({
  title,
  theme: { theme, toggleTheme },
  wide = false,
  children,
}: Props) {
  useEffect(() => {
    document.title = `${title} · stratif.io`;
  }, [title]);

  return (
    <div className="flex h-dvh flex-col bg-background">
      <AppHeader className="justify-between px-4 sm:px-6">
        <a href="https://stratif.io" className="flex items-center gap-2.5">
          <img src="/favicon-color.svg" alt="" className="h-8 w-8" />
          <img
            src={theme === "dark" ? "/text-dark.svg" : "/text-light.svg"}
            alt="stratif.io"
            className="hidden h-5 w-auto sm:block"
          />
        </a>
        <a
          href="/"
          className="ml-4 mr-auto rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          All stories
        </a>
        <Button
          size="sm"
          variant="ghost"
          aria-label={
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
          }
          onClick={toggleTheme}
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </Button>
      </AppHeader>

      <main className="flex-1 overflow-y-auto">
        <div
          className={cn(
            "mx-auto px-4 py-3 sm:px-6",
            wide ? "max-w-[112rem]" : "max-w-[83rem]",
          )}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
