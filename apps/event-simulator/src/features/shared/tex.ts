/** The letter of a setting, or its value, in the colour of its slider. */
export const term = (
  symbol: "v" | "K" | "m" | "h" | "p" | "w" | "s",
  text: string = symbol,
) => `\\htmlClass{term-${symbol}}{${text}}`;

/** 0.375 → "37.5\%" */
export const tex = (share: number, digits = 1) =>
  `${(share * 100).toFixed(digits)}\\%`;
