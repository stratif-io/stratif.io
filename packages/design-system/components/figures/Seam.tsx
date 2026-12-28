import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type RefObject,
} from "react";
import { sew } from "../../lib/sew";

const NEEDLE =
  "M0,0C0,-3.4 9,-3.4 34,0C9,3.4 0,3.4 0,0ZM3.5,0C3.5,1.3 9,1.3 11,0C9,-1.3 3.5,-1.3 3.5,0Z";

export interface SeamProps {
  /** What it is sewn on: its box is the one of the drawing. */
  on: RefObject<HTMLElement>;
  /** How many lines there are. The thread is pulled to each new one. */
  lines: number;
}

/**
 * The thread that goes from line to line, and its needle. It follows the page while the lines fold:
 * it is drawn by hand, without a render for each picture.
 */
export function Seam({ on, lines }: SeamProps) {
  const cloth = useRef<SVGSVGElement>(null);
  const seam = useRef<ReturnType<typeof sew> | null>(null);
  const known = useRef(lines);
  const mask = useId();

  useLayoutEffect(() => {
    if (!on.current || !cloth.current) return;
    const sewn = sew(on.current, cloth.current);
    seam.current = sewn;
    return () => sewn.stop();
  }, [on]);

  useLayoutEffect(() => {
    // Every line has a hole and a row, except the last one, and the thread comes from above.
    seam.current?.pull(lines > known.current ? 2 * known.current : Infinity);
    known.current = lines;
  }, [lines]);

  useEffect(() => {
    document.fonts?.ready.then(() => seam.current?.paint());
  }, []);

  return (
    <svg
      ref={cloth}
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 z-10 overflow-visible text-data"
    >
      <mask
        id={mask}
        maskUnits="userSpaceOnUse"
        x={-50}
        y={-100}
        width={4000}
        height={40000}
      >
        <path data-seen="" fill="none" stroke="#fff" strokeWidth={14} />
      </mask>
      <path data-probe="" fill="none" />
      <path
        data-loose=""
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
      />
      <path
        data-thread=""
        mask={`url(#${mask})`}
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray="10 7.5"
      />
      <g data-eyes="" />
      <path
        data-needle=""
        className="text-foreground"
        fill="currentColor"
        fillRule="evenodd"
        d={NEEDLE}
      />
    </svg>
  );
}
