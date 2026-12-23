import type { Persona } from "@/model/personas";

interface Look {
  name: string;
  /** What makes them so. For whales, it depends on the story. */
  rule: string;
  color: string;
  /** On a grid of 24. The icons are from Lucide, but for the whale. */
  icon: string;
}

export const LOOKS: Record<Persona, Look> = {
  new: {
    name: "New",
    rule: "came less than a week ago",
    color: "hsl(var(--chart-8))",
    icon: "M7 20h10 M10 20c5.5-2.5.8-6.4 3-10 M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z",
  },
  regular: {
    name: "Regular",
    rule: "comes back, at their own pace",
    color: "hsl(var(--chart-6))",
    icon: "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z",
  },
  addict: {
    name: "Addict",
    rule: "here 5 days out of 7",
    color: "hsl(var(--chart-5))",
    icon: "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z",
  },
  whale: {
    name: "Whale",
    rule: "",
    color: "hsl(var(--chart-4))",
    icon: "M2 13c0-4 3.500-6 7.500-6 5 0 6.500 4 9 4 1.500 0 2-1 2-2.500M20.500 8.500c-1.500 0-2.500-1-2.500-2.500M20.500 8.500c1 0 1.500-1 1.500-2.500M18.500 11c1 4-3 8-8.500 8-5 0-8-2.500-8-6M6.500 12.500v.01M9 7c0-2-1-3-2.500-3M9 7c0-2 1-3 2.500-3",
  },
  asleep: {
    name: "Asleep",
    rule: "not seen for a week",
    color: "hsl(var(--chart-3))",
    icon: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z",
  },
  "passer-by": {
    name: "Passer-by",
    rule: "came one day, never again",
    color: "hsl(var(--muted-foreground))",
    icon: "M6 20a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2 M8 18V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v14 M10 20h4 M14.0 20.0a2.0 2.0 0 1 0 4.0 0a2.0 2.0 0 1 0 -4.0 0 M6.0 20.0a2.0 2.0 0 1 0 4.0 0a2.0 2.0 0 1 0 -4.0 0",
  },
  churned: {
    name: "Churned",
    rule: "had come back, not seen for 30 days",
    color: "hsl(var(--chart-7))",
    icon: "M9 10h.01 M15 10h.01 M12 2a8 8 0 0 0-8 8v12l3-3 2.5 2.5L12 19l2.5 2.5L17 19l3 3V10a8 8 0 0 0-8-8z",
  },
};
