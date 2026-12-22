import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { UiView } from "../ui-view";

const { medallion } = kitOf(APP_LOOK);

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

const FACE = { key: "one", iconUrl: "/crest.png", name: "Crest", size: 62, width: 88, chosen: false };

it("says its name and whether it is chosen, and is pressed", () => {
  const press = vi.fn();
  view.show(() => medallion({ ...FACE, chosen: true, press }));
  const button = surface.querySelector("button")!;
  expect(button.getAttribute("aria-label")).toBe("Crest");
  expect(button.getAttribute("aria-pressed")).toBe("true");
  button.click();
  expect(press).toHaveBeenCalledOnce();
});

it("cannot be pressed while there is nothing to choose, and shows its count", () => {
  view.show(() => medallion({ ...FACE, count: { iconUrl: "/person.png", word: "24" } }));
  expect(surface.querySelector("button")!.disabled).toBe(true);
  expect(surface.textContent).toContain("24");
});
