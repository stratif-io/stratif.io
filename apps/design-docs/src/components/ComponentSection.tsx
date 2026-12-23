import type { ReactNode } from "react";
import { SectionHeader } from "@stratif-io/design-system";

interface ComponentSectionProps {
  id: string;
  title: string;
  note?: string;
  children: ReactNode;
}

export function ComponentSection({
  id,
  title,
  note,
  children,
}: ComponentSectionProps) {
  return (
    <section id={id} className="scroll-mt-8">
      <SectionHeader title={title} subtitle={note} className="mb-8" />
      <div className="space-y-9">{children}</div>
    </section>
  );
}

interface ComponentRowProps {
  label: string;
  children: ReactNode;
}

export function ComponentRow({ label, children }: ComponentRowProps) {
  return (
    <div className="space-y-3">
      <h3 className="text-[13px] text-faint">{label}</h3>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}
