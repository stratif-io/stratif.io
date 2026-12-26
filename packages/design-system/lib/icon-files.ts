/** Each drawing is a file of its own, that the browser asks for when it is on the page. */
const FILES = import.meta.glob<string>("../assets/{flags,logos}/*.svg", {
  eager: true,
  import: "default",
  query: "?no-inline",
});

/** Where the drawing is: "flags/fr", "logos/chrome". */
export const fileOf = (name: string): string | undefined =>
  FILES[`../assets/${name}.svg`];

const namesIn = (folder: string) =>
  Object.keys(FILES)
    .filter((path) => path.includes(`/${folder}/`))
    .map((path) => path.replace(/.*\/|\.svg$/g, ""));

/** The countries that have a flag, by their code: "fr". */
export const FLAGS = namesIn("flags");
export const LOGOS = namesIn("logos");
