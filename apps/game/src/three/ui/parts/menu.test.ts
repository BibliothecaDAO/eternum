import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import type { UiNode } from "../ui-node";
import { UiView } from "../ui-view";

const { menu } = kitOf(APP_LOOK);

let surface: HTMLElement;
let view: UiView;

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

const show = (node: UiNode) => view.show(() => node);
const shown = () => [...surface.querySelectorAll<HTMLButtonElement>("button")];
it("lights a suggestion while the keyboard stays in the field, a press included", () => {
  const press = vi.fn();
  const field = document.createElement("input");
  document.body.append(field);
  field.focus();
  const choices = [
    { label: "Dana", press },
    { label: "Maelis", press },
  ];
  show(menu({ id: "names", label: "Names", choices, active: 1 }));

  expect(surface.querySelector('[role="listbox"]')!.id).toBe("names");
  const lit = document.getElementById("names-1")!;
  expect(lit.textContent).toBe("Maelis");
  expect(shown().map((one) => one.getAttribute("aria-selected"))).toEqual(["false", "true"]);
  expect(lit.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))).toBe(false);
  lit.click();
  expect(press).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(field);
  field.remove();
});

it("draws a suggestion's word in its own tint", () => {
  const choices = [
    { label: "Dana", press: vi.fn(), tint: "bad" as const },
    { label: "Maelis", press: vi.fn() },
  ];
  const drawn = JSON.stringify(menu({ id: "names", label: "Names", choices, active: 0 }));
  expect(drawn.split(JSON.stringify(APP_LOOK.tone.bad))).toHaveLength(2);
});
