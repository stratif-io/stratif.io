import type { CSSProperties } from "react";
import { count } from "../../lib/format";
import { useBox } from "../../lib/use-box";
import { cn } from "../../lib/utils";
import { Name } from "./Name";

export interface WayNode {
  name: string;
  /** The nodes that come next never add up to more than this. */
  count: number;
  next: WayNode[];
  /** Not an event: those who stop here. */
  kind?: "stop";
}

export interface WayTreeProps {
  root: WayNode;
  /** The root is where people arrive: it comes last. */
  backwards?: boolean;
  fill: (name: string) => string;
  className?: string;
}

interface Edge {
  x: number;
  top: number;
  bottom: number;
}

interface Block extends Edge {
  key: string;
  node: WayNode;
  /** The part of the block before that these people come from. */
  from?: Edge;
}

const GAP = 3;
const NARROWEST = 144; // of a column, for most names to be read

const depthOf = ({ next }: WayNode): number =>
  1 + Math.max(0, ...next.map(depthOf));

function layOut(root: WayNode, depth: number, width: number, height: number) {
  const column = width / depth;
  const bar = Math.min(Math.max(column * 0.72, 104), column - 8);
  const step = depth > 1 ? (width - bar) / (depth - 1) : 0;
  const blocks: Block[] = [];

  const put = (block: Block) => {
    blocks.push(block);
    const { node, top, bottom, x } = block;
    const size = bottom - top;
    const free = size - GAP * Math.max(0, node.next.length - 1);
    const all = Math.max(1, node.count);
    let y = top;
    let source = top;
    node.next.forEach((next, i) => {
      const share = next.count / all;
      put({
        key: `${block.key}/${i}`,
        node: next,
        x: x + step,
        top: y,
        bottom: y + share * free,
        from: { x: x + bar, top: source, bottom: source + share * size },
      });
      y += share * free + GAP;
      source += share * size;
    });
  };
  put({ key: "0", node: root, x: 0, top: 0, bottom: height });
  return { blocks, bar };
}

/** What people do next, and next, and next: each layer splits. */
export function WayTree({
  root,
  backwards = false,
  fill,
  className,
}: WayTreeProps) {
  const { ref, width, height } = useBox<HTMLDivElement>();
  const depth = depthOf(root);
  const { blocks, bar } = layOut(root, depth, width, height);
  return (
    // Where there is not enough room, it starts from its root.
    <div
      dir={backwards ? "rtl" : undefined}
      className={cn(
        "relative h-full overflow-x-auto",
        backwards ? "max-desk:-ml-4" : "max-desk:-mr-4",
        className,
      )}
    >
      <div
        ref={ref}
        dir="ltr"
        role="img"
        aria-label={`What people do ${backwards ? "before" : "after"} ${root.name}`}
        className={cn(
          "absolute inset-y-0 w-full max-desk:w-[calc(100%-1rem)]",
          backwards ? "right-0" : "left-0",
        )}
        style={{ minWidth: depth * NARROWEST }}
      >
        {width > 0 && height > 0 && (
          <>
            <svg
              width={width}
              height={height}
              className={cn(
                "absolute inset-0 block",
                backwards && "-scale-x-100",
              )}
            >
              {blocks.map(({ key, from, ...to }) =>
                from ? (
                  <path
                    key={key}
                    d={ribbon(from, to)}
                    className="fill-selected opacity-70"
                  />
                ) : null,
              )}
            </svg>
            {blocks.map(({ key, node, x, top, bottom }) => (
              <Step
                key={key}
                node={node}
                fill={node.kind ? undefined : fill(node.name)}
                left={backwards ? width - bar - x : x}
                top={top}
                width={bar}
                height={Math.max(1, bottom - top)}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function ribbon(from: Edge, to: Edge) {
  const middle = (from.x + to.x) / 2;
  return `M${from.x} ${from.top}C${middle} ${from.top} ${middle} ${to.top} ${to.x} ${to.top}V${to.bottom}C${middle} ${to.bottom} ${middle} ${from.bottom} ${from.x} ${from.bottom}Z`;
}

const LINE = 16; // of a name
const TALL = 44; // a name with its number under it

function Step({
  node,
  fill,
  ...box
}: {
  node: WayNode;
  /** Nothing for what is not an event. */
  fill?: string;
  left: number;
  top: number;
  width: number;
  height: number;
}) {
  const tall = box.height > TALL;
  const lines = Math.floor((tall ? box.height - 29 : box.height) / LINE);
  const people = count(node.count);
  return (
    <div
      title={`${node.name}: ${people}`}
      className={cn(
        "absolute flex overflow-hidden px-[9px] text-[13px] leading-[1.2]",
        fill
          ? "bg-(--fill)/25 shadow-[inset_3px_0_var(--fill)] dark:bg-(--fill)/35"
          : "bg-selected text-muted-foreground",
        tall ? "flex-col gap-0.5 py-[7px]" : "items-center gap-[7px]",
      )}
      style={{ ...box, "--fill": fill } as CSSProperties}
    >
      {box.height >= LINE - 1 && (
        <>
          <span
            className={cn(
              "min-w-0 font-semibold",
              lines > 1 ? "line-clamp-1 wrap-break-word" : "truncate",
            )}
            style={{ WebkitLineClamp: lines }}
          >
            {lines > 1 ? <Name of={node.name} /> : node.name}
          </span>
          <span className="shrink-0 text-[12.5px]">{people}</span>
        </>
      )}
    </div>
  );
}
