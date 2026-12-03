import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

import { findAppTextUnderTheFloor } from "./app-text-floor-guards.mjs";

const appStylesheet = (file, css) => {
  const repo = mkdtempSync(join(tmpdir(), "app-text-floor-"));
  mkdirSync(join(repo, dirname(file)), { recursive: true });
  writeFileSync(join(repo, file), css);
  return repo;
};

const hitsIn = (file, css) => {
  const repo = appStylesheet(file, css);
  try {
    return findAppTextUnderTheFloor(repo).map((hit) => hit.split(" ")[0]);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
};

describe("an app page's text is never under the app's 14px floor", () => {
  it.each([
    ["a size in rem", ".signin-divider {\n  font-size: 0.75rem;\n}\n"],
    ["a size in px", ".signin-divider {\n  font-size: 12px;\n}\n"],
    ["a clamp that may shrink under it", ".signin-divider {\n  font-size: clamp(0.65rem, 2.9vw, 1rem);\n}\n"],
  ])("refuses %s on a page of the app", (_, css) => {
    expect(hitsIn("apps/game/src/shell/sign-in/sign-in-stage.css", css)).toEqual([
      "apps/game/src/shell/sign-in/sign-in-stage.css:2",
    ]);
  });

  it("refuses it in the app's sheet and the doorway too", () => {
    const css = ".x {\n  font-size: 0.6875rem;\n}\n";
    expect(hitsIn("apps/game/src/ui/design-system/kit/app-sheet.css", css)).toEqual([
      "apps/game/src/ui/design-system/kit/app-sheet.css:2",
    ]);
    expect(hitsIn("apps/game/src/ui/features/game-entry/doorway/doorway-screen.css", css)).toEqual([
      "apps/game/src/ui/features/game-entry/doorway/doorway-screen.css:2",
    ]);
  });

  it.each([
    ["an app role", ".x {\n  font-size: var(--app-text-label);\n}\n"],
    ["a size at the floor", ".x {\n  font-size: 0.875rem;\n}\n"],
    ["a clamp that starts at the floor", ".x {\n  font-size: clamp(14px, 3vw, 2rem);\n}\n"],
    ["a size in a comment", "/* was font-size: 10px; */\n.x {\n  font-size: 1rem;\n}\n"],
  ])("lets %s through", (_, css) => {
    expect(hitsIn("apps/game/src/shell/play/play-page.css", css)).toEqual([]);
  });

  it("leaves the HUD's own sheet to the HUD's sizes", () => {
    expect(hitsIn("apps/game/src/ui/design-system/kit/hud-sheet.css", ".x {\n  font-size: 11px;\n}\n")).toEqual([]);
  });
});
