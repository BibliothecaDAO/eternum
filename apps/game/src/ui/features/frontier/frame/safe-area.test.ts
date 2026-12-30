import { afterEach, expect, it, vi } from "vitest";

import { readSafeArea } from "./safe-area";

const edges = { paddingTop: "47px", paddingRight: "0px", paddingBottom: "34px", paddingLeft: "0px" };

const holdPhone = (angle: number, padding: Partial<typeof edges>) => {
  vi.stubGlobal("screen", { orientation: { angle } });
  return vi.spyOn(window, "getComputedStyle").mockReturnValue({ ...edges, ...padding } as CSSStyleDeclaration);
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("measures the phone's edges once, however often the frame is drawn, and again when the phone is turned", () => {
  const surface = document.createElement("div");
  const safeAreaAt = readSafeArea(surface);
  const upright = holdPhone(0, {});
  for (let drawn = 0; drawn < 3; drawn++) {
    expect(safeAreaAt(390, 844)).toEqual({ top: 47, right: 8, bottom: 34, left: 8 });
  }
  expect(upright).toHaveBeenCalledTimes(1);
  holdPhone(90, { paddingTop: "0px", paddingLeft: "47px" });
  expect(safeAreaAt(844, 390)).toEqual({ top: 8, right: 8, bottom: 34, left: 47 });
  holdPhone(270, { paddingTop: "0px", paddingRight: "47px" });
  expect(safeAreaAt(844, 390)).toEqual({ top: 8, right: 47, bottom: 34, left: 8 });
  expect(surface.childElementCount).toBe(0);
});
