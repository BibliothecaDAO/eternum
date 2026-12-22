import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { UiView } from "../ui-view";

const { signpost } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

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

const SIGN = { key: "isle", crestUrl: "/crest.png", name: "Isle", line: "Day 3", chosen: false };

it("is a button that says its name, its line and whether it is chosen", () => {
  const press = vi.fn();
  view.show(() => signpost({ ...SIGN, chosen: true, press }));
  const button = surface.querySelector("button")!;
  expect(button.getAttribute("aria-label")).toBe("Isle, Day 3");
  expect(button.getAttribute("aria-pressed")).toBe("true");
  button.click();
  expect(press).toHaveBeenCalledOnce();
});

it("is read but not pressed when what it names is shut", () => {
  view.show(() => signpost(SIGN));
  expect(surface.querySelector("button")).toBeNull();
  expect(surface.textContent).toContain("Day 3");
});
