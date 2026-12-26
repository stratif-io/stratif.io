# Flags and logos

What a value looks like, beside its name. Each drawing is a file of its own: the browser asks for it when it is on the page.

- `flags/`: [circle-flags](https://github.com/HatScripts/circle-flags) 2.8.3, MIT license. One file for each country, by its ISO 3166 code, and `eu`.
- `logos/`: [SVG Logos](https://github.com/gilbarbara/logos), CC0 1.0. They are the marks of their owners, and only say which browser, system or site a value is.

The license of the flags goes with every copy of them: it is in `apps/analytics/public/licenses.txt`, that the app serves.

To add a logo, put its file here, square and readable at 16 pixels, add its line to `apps/analytics/frontend/lib/icons.ts`, and its name to a colour of `lib/tones.ts`. A black one also has to be named in `components/ui/value.tsx`, or a dark page would hide it.
