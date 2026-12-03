import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { wordAt } from "./words-table.mjs";

const APP_STYLESHEETS = [
  "apps/game/src/shell/**/*.css",
  "apps/game/src/ui/design-system/kit/app-*.css",
  "apps/game/src/ui/features/game-entry/**/*.css",
];
const TOKENS = "apps/game/src/tokens.ts";
const ROOT_PX = 16;
const SIZED_BY_A_ROLE = /^(var\(--(app|hud)-text-[a-z]+\)|inherit)$/;

const pixelsOf = (length) => {
  const [, amount, unit] = /^(-?[\d.]+)(px|rem)$/.exec(length.trim()) ?? [];
  if (amount === undefined) return null;
  return unit === "rem" ? Number(amount) * ROOT_PX : Number(amount);
};

const smallestSizeOf = (value) => {
  const clamped = /^clamp\(([^,]+),/.exec(value);
  return pixelsOf(clamped ? clamped[1] : value);
};

const isReadable = (value, floor) =>
  SIZED_BY_A_ROLE.test(value) || (smallestSizeOf(value) ?? Number.NEGATIVE_INFINITY) >= floor;

const appTextFloorOf = (repo) => pixelsOf(wordAt("APP_TYPE.label.size", readFileSync(resolve(repo, TOKENS), "utf8")));

const declarationsOf = (css) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
    .split("\n")
    .flatMap((text, index) => {
      const [, property, value] = /\b(font-size|font):\s*([^;]+);/.exec(text) ?? [];
      return property === undefined ? [] : [{ line: index + 1, property, value: value.trim() }];
    });

export const findAppTextUnderTheFloor = (repo) => {
  const floor = appTextFloorOf(repo);
  const rule = `an app page's text is at least ${floor}px (APP_TYPE's label, ${TOKENS}): size it by a text role, var(--app-text-<role>), or in px or rem at the floor.`;
  return APP_STYLESHEETS.flatMap((pattern) => globSync(pattern, { cwd: repo })).flatMap((file) =>
    declarationsOf(readFileSync(resolve(repo, file), "utf8"))
      .filter(({ property, value }) => property === "font" || !isReadable(value, floor))
      .map(({ line, property, value }) => `${file}:${line} ${property}: ${value}; ${rule}`),
  );
};
