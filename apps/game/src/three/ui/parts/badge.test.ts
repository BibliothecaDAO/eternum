import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { hudLook } from "../hud-look";
import { kitOf, appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { UiView } from "../ui-view";
import type { BadgeOptions } from "./badge";

const { badge } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (options: BadgeOptions) => view.show(() => badge(options));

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

it("says its label, and shows its count under it", () => {
  show({ word: "3", label: "3 armies wait" });
  const said = surface.querySelector('[role="img"]')!;
  expect(said.getAttribute("aria-label")).toBe("3 armies wait");
  expect(said.textContent).toBe("3");
});

it("shows one round count in a match and in the launcher", () => {
  const count = { word: "3" };
  expect(kitOf(hudLook("frontier", true)).badge(count).paint).toEqual(badge(count).paint);
  expect(badge(count).paint).toMatchObject({ fill: APP_LOOK.count.fill, border: APP_LOOK.count.rim, radius: 10 });
});

it("grows with a number kept readable on a small screen", () => {
  const { height, width } = kitOf(hudLook("frontier", false, 15)).badge({ word: "3" });
  expect([height, width]).toEqual([23, 23]);
});

it("stays silent without a label", () => {
  show({ word: "3" });
  expect(surface.textContent).toBe("");
});
