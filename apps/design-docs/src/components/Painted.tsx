import type { ReactNode } from "react";

/** A name, on the colour that it has in a figure. */
export function Painted({
  colour,
  children,
}: {
  colour?: string;
  children: ReactNode;
}) {
  return (
    <li
      className="border-l-[3px] bg-(--fill)/25 px-3 py-2 dark:bg-(--fill)/35"
      style={{ "--fill": colour, borderColor: colour } as object}
    >
      {children}
    </li>
  );
}
