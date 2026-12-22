import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import type { UiNode } from "../ui-node";
import { UiView } from "../ui-view";
import { menuChoiceId } from "./menu";

const { menu } = kitOf(APP_LOOK);

let surface: HTMLElement;
let view: UiView;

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

const show = (node: UiNode) => view.show(() => node);
const shown = () => [...surface.querySelectorAll<HTMLButtonElement>("button")];
const key = (name: string) =>
  document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));

it("walks its choices by the arrows past one that is out", () => {
  const press = vi.fn();
  const choices = [
    { label: "Reply", press },
    { label: "Report", press, disabled: true },
    { label: "Mute", press },
  ];
  show(menu({ id: "message", label: "Message", choices }));
  const [reply, report, mute] = shown();
  reply!.focus();
  key("ArrowDown");
  expect(document.activeElement).toBe(mute);
  key("ArrowDown");
  expect(document.activeElement).toBe(reply);
  key("End");
  expect(document.activeElement).toBe(mute);
  report!.click();
  expect(press).not.toHaveBeenCalled();
  mute!.click();
  expect(press).toHaveBeenCalledTimes(1);
});

it("tells which of its choices stands", () => {
  const press = () => {};
  const choices = [
    { label: "Low", press, chosen: false },
    { label: "High", press, chosen: true },
  ];
  show(menu({ id: "quality", label: "Quality", choices }));
  expect(shown().map((one) => one.getAttribute("aria-checked"))).toEqual(["false", "true"]);
});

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
  const lit = document.getElementById(menuChoiceId("names", 1))!;
  expect(lit.textContent).toBe("Maelis");
  expect(shown().map((one) => one.getAttribute("aria-selected"))).toEqual(["false", "true"]);
  expect(lit.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))).toBe(false);
  lit.click();
  expect(press).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(field);
  field.remove();
});
