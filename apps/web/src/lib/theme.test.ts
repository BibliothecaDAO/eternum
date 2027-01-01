import { expect, it } from "vitest";

import { chosenTheme, drawnTheme, firstPaintScript, THEME_STORAGE_KEY } from "./theme";

const SITE_PAGES = ["/", "/games/", "/games/$slug", "/blitz", "/eternum"];
const OTHER_PAGES = ["/account/", "/velords/", "/proposal/$id", "/stats/revenue", "/eternum-stats", "__root__"];

/** Runs the script as a page does, and says which theme is drawn. */
function firstPaint(routeId: string, saved: string | null, prefersDark: boolean) {
  const classes = new Set<string>();
  const classList = {
    add: (name: string) => classes.add(name),
    toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)),
  };
  new Function("document", "localStorage", "window", firstPaintScript(routeId))(
    { documentElement: { classList } },
    { getItem: (key: string) => (key === THEME_STORAGE_KEY ? saved : null) },
    { matchMedia: () => ({ matches: prefersDark }) },
  );
  return classes.has("dark") ? "dark" : "light";
}

it.each(SITE_PAGES)("draws %s dark whatever is saved or the device prefers", (page) => {
  for (const prefersDark of [true, false]) {
    for (const theme of ["light", "dark", "system"] as const) {
      expect(firstPaint(page, theme, prefersDark)).toBe("dark");
      expect(drawnTheme(page, theme, prefersDark)).toBe("dark");
    }
    expect(firstPaint(page, null, prefersDark)).toBe("dark");
  }
});

it.each(OTHER_PAGES)("draws %s in the chosen theme, and in the device's for System", (page) => {
  for (const [theme, prefersDark, drawn] of [
    ["light", true, "light"],
    ["dark", false, "dark"],
    ["system", true, "dark"],
    ["system", false, "light"],
  ] as const) {
    expect(firstPaint(page, theme, prefersDark)).toBe(drawn);
    expect(drawnTheme(page, theme, prefersDark)).toBe(drawn);
  }
  expect(firstPaint(page, null, false)).toBe("dark");
});

it.each(["", "blue", "Light", '"light"', "null"])("takes %j, which is no theme, for nothing saved", (saved) => {
  for (const prefersDark of [true, false]) {
    for (const page of ["/", "/account/"]) {
      expect(firstPaint(page, saved, prefersDark)).toBe(firstPaint(page, null, prefersDark));
      expect(drawnTheme(page, chosenTheme(saved), prefersDark)).toBe(firstPaint(page, null, prefersDark));
    }
  }
});

it("keeps a saved choice", () => {
  expect(["light", "dark", "system"].map(chosenTheme)).toEqual(["light", "dark", "system"]);
});
