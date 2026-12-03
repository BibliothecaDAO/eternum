import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const APP_STYLESHEETS = [
  "apps/game/src/shell/**/*.css",
  "apps/game/src/ui/design-system/kit/app-*.css",
  "apps/game/src/ui/features/game-entry/**/*.css",
];
const APP_TEXT_FLOOR_PX = 14;
const ROOT_PX = 16;
const RULE = `an app page's text is at least ${APP_TEXT_FLOOR_PX}px (APP_TYPE's label, src/tokens.ts): size it by an app role, var(--app-text-<role>).`;

const pixelsOf = (length) => {
  const [, amount, unit] = /^(-?[\d.]+)(px|rem)$/.exec(length.trim()) ?? [];
  if (amount === undefined) return null;
  return unit === "rem" ? Number(amount) * ROOT_PX : Number(amount);
};

const smallestSizeOf = (value) => {
  const clamped = /^clamp\(([^,]+),/.exec(value.trim());
  return pixelsOf(clamped ? clamped[1] : value);
};

const isUnderTheFloor = (value) => (smallestSizeOf(value) ?? APP_TEXT_FLOOR_PX) < APP_TEXT_FLOOR_PX;

export const findAppTextUnderTheFloor = (repo) =>
  APP_STYLESHEETS.flatMap((pattern) => globSync(pattern, { cwd: repo })).flatMap((file) =>
    readFileSync(resolve(repo, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
      .split("\n")
      .flatMap((text, index) => {
        const [, value] = /font-size:\s*([^;]+);/.exec(text) ?? [];
        return value !== undefined && isUnderTheFloor(value)
          ? [`${file}:${index + 1} font-size: ${value}; ${RULE}`]
          : [];
      }),
  );
