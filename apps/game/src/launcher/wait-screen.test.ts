import { readFileSync } from "node:fs";

import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { appViewStyle } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";

import { PLACE_TITLES } from "./place-titles";
import { FIRST_SCREEN_BAR } from "./share-bar";
import { waitScreen } from "./wait-screen";

const SCREEN = { width: 360, height: 590, phone: true };
const FAILED = { retry: () => {}, home: null };

let view: UiView;
let surface: HTMLElement;

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, appViewStyle());
});

afterEach(() => {
  view.dispose();
  surface.remove();
});

const reached = (wait: Partial<Parameters<typeof waitScreen>[0]>): (string | null)[] => {
  view.show(() =>
    waitScreen(
      { name: "islands", isLong: true, percent: 50, underWindow: false, back: null, failed: null, ...wait },
      SCREEN,
    ),
  );
  return [...surface.querySelectorAll('[role="meter"]')].flatMap((meter) => [
    meter.getAttribute("aria-label"),
    meter.getAttribute("aria-valuenow"),
  ]);
};

it("shows how far a place is only once the wait is long", () => {
  expect(reached({ percent: 99 })).toEqual([PLACE_TITLES.islands, "99"]);
  expect(reached({ percent: 0 })).toEqual([PLACE_TITLES.islands, "0"]);
  expect(reached({ isLong: false })).toEqual([]);
});

it("measures as the first screen's bar does", () => {
  const rules = readFileSync("index.html", "utf8").split("#boot-shell i {")[1]!.split("}")[0];
  expect(rules).toContain(`max-width: ${FIRST_SCREEN_BAR.width}px;`);
  expect(rules).toContain(` height: ${FIRST_SCREEN_BAR.height}px;`);
});

it("shows no bar over a place that failed", () => {
  expect(reached({ failed: FAILED })).toEqual([]);
});
