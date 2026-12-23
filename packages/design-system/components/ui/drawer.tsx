import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "../../lib/utils";
import { DialogOverlay } from "./dialog";

export interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What it holds, for people who cannot see it. */
  title: string;
  children: ReactNode;
  className?: string;
}

/** Slides in from the left, over the page: the menu on a phone. */
export function Drawer({
  open,
  onOpenChange,
  title,
  children,
  className,
}: DrawerProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogOverlay />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            "fixed inset-y-0 left-0 z-[var(--z-modal)] w-[272px] max-w-[85vw] bg-background shadow-lift outline-none duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left",
            className,
          )}
        >
          <DialogPrimitive.Title className="sr-only">
            {title}
          </DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
