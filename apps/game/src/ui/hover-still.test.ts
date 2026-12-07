import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";

/** Tailwind classes that grow or shift an element while the pointer is over it. */
const HOVER_MOVES = /\b(?:group-)?hover:(?:-?translate-[xy]-|scale-)\S*/g;
/**
 * Tailwind classes that show an element while the pointer is over another: a tooltip drawn in place, inside its
 * panel's stacking and clipping, so the next row or the panel's edge covers it.
 */
const HOVER_SHOWS = /\b(?:group|peer)(?:\/[\w-]+)?-hover:(?:block|flex|inline\S*|grid|table|visible)\b/g;

const sources = (directory: string): string[] =>
  readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });

/** Where the UI's sources use a pattern, as "path: match", in order. */
const matchesIn = (pattern: RegExp) =>
  sources(join(__dirname))
    .flatMap((path) => [...readFileSync(path, "utf8").matchAll(pattern)].map((match) => `${path}: ${match[0]}`))
    .toSorted();

it("hover holds to each of its rules", () => {
  const cases: [string, Parameters<typeof matchesIn>, unknown][] = [
    ["never grows or shifts an element, so nothing in the HUD moves under the pointer", [HOVER_MOVES], []],
    [
      "never shows a tooltip in place: a name goes on the app's one tooltip (data-tip), above every panel",
      [HOVER_SHOWS],
      [],
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(matchesIn(...input), rule).toEqual(expected);
  }
});
