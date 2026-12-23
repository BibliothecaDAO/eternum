import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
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
  view = new UiView(surface, VIEW_STYLE);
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

it("says a dot by its label", () => {
  show({ label: "Something new" });
  expect(surface.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("Something new");
});

it("stays silent without a label", () => {
  show({ word: "3" });
  expect(surface.textContent).toBe("");
});

it("is as wide as it is high for an icon or one figure, and grows with a longer word", () => {
  expect(badge({ iconUrl: "/check.png" }).width).toBe(16);
  expect(badge({ word: "3" }).width).toBe(16);
  expect(badge({ word: "12/20" }).width).toBe(43);
});
