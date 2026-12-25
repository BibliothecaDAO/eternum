import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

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

it("says a dot by its label", () => {
  show({ label: "Something new" });
  expect(surface.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("Something new");
});

it("stays silent without a label", () => {
  show({ word: "3" });
  expect(surface.textContent).toBe("");
});

it("wears gold for something new, and the red of a count for a number", () => {
  const { news, mark } = APP_LOOK.surface;
  expect(badge({ word: "!", isNews: true }).paint?.rendered).toBe(news!.rest.rendered);
  expect(badge({ word: "3" }).paint?.rendered).toBe(mark!.rest.rendered);
});
