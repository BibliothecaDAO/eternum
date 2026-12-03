import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

import { findAppTextUnderTheFloor } from "./app-text-floor-guards.mjs";

const hitsIn = (file, css, label = "14px") => {
  const repo = mkdtempSync(join(tmpdir(), "app-text-floor-"));
  const write = (path, text) => {
    mkdirSync(join(repo, dirname(path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  write("apps/game/src/tokens.ts", `export const APP_TYPE = { label: { size: "${label}", line: "20px" } } as const;\n`);
  write(file, css);
  try {
    return findAppTextUnderTheFloor(repo).map((hit) => hit.split(" ")[0]);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
};

const PAGE = "apps/game/src/shell/sign-in/sign-in-stage.css";
const sized = (value) => `.signin-divider {\n  font-size: ${value};\n}\n`;

describe("an app page's text is never under the app's label size", () => {
  it.each([
    ["a size in rem", "0.75rem"],
    ["a size in px", "12px"],
    ["a clamp that may shrink under it", "clamp(0.65rem, 2.9vw, 1rem)"],
    ["a size relative to the line", "0.85em"],
    ["a share of the line", "90%"],
    ["a calculated size", "calc(1rem - 3px)"],
    ["a keyword", "small"],
  ])("refuses %s on a page of the app", (_, value) => {
    expect(hitsIn(PAGE, sized(value))).toEqual([`${PAGE}:2`]);
  });

  it("refuses the font shorthand, whose size it would hide", () => {
    expect(hitsIn(PAGE, ".x {\n  font: 600 12px/1 var(--font-ui);\n}\n")).toEqual([`${PAGE}:2`]);
  });

  it("refuses it in the app's sheet and the doorway too", () => {
    for (const file of [
      "apps/game/src/ui/design-system/kit/app-sheet.css",
      "apps/game/src/ui/features/game-entry/doorway/doorway-screen.css",
    ])
      expect(hitsIn(file, sized("0.6875rem"))).toEqual([`${file}:2`]);
  });

  it.each([
    ["an app role", "var(--app-text-label)"],
    ["a HUD role, floored inside the app", "var(--hud-text-badge)"],
    ["the size it inherits", "inherit"],
    ["a size at the floor", "0.875rem"],
    ["a clamp that starts at the floor", "clamp(14px, 3vw, 2rem)"],
  ])("lets %s through", (_, value) => {
    expect(hitsIn("apps/game/src/shell/play/play-page.css", sized(value))).toEqual([]);
  });

  it("reads nothing in a comment", () => {
    expect(hitsIn(PAGE, `/* was font-size: 10px; */\n${sized("1rem")}`)).toEqual([]);
  });

  it("takes its floor from the app's label size, so a larger label raises it", () => {
    expect(hitsIn(PAGE, sized("0.875rem"), "15px")).toEqual([`${PAGE}:2`]);
  });

  it("leaves the HUD's own sheet to the HUD's sizes", () => {
    expect(hitsIn("apps/game/src/ui/design-system/kit/hud-sheet.css", sized("11px"))).toEqual([]);
  });
});
