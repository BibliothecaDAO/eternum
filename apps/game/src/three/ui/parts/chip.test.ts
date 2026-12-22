import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { UiView } from "../ui-view";
import type { ChipOptions } from "./chip";

const { chip } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (word: string, options?: ChipOptions) => view.show(() => chip(word, options));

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

it("reads its word when it has no label", () => {
  show("450");
  expect(surface.textContent).toBe("450");
  expect(surface.querySelector("button")).toBeNull();
});

it("says its label in place of its word", () => {
  show("450", { label: "450 wheat" });
  expect(surface.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("450 wheat");
});

it("is pressed, and says whether what it opens is open", () => {
  const press = vi.fn();
  show("Day 12", { press, expanded: true, pill: true, bar: { value: 0.6, max: 1, tint: "gold" } });
  const button = surface.querySelector("button")!;
  expect(button.textContent).toBe("Day 12");
  expect(button.getAttribute("aria-expanded")).toBe("true");
  button.click();
  expect(press).toHaveBeenCalledOnce();
});
