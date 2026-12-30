import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, type UiNode } from "../ui-node";
import { UiView } from "../ui-view";
import { switchOf, type SwitchOptions } from "./switch";

const control = switchOf(APP_LOOK);
let view: UiView;
let surface: HTMLElement;

const show = (node: UiNode) => view.show(() => column([node], { align: "start" }));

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

const press = (role: string, options: Omit<SwitchOptions, "label" | "change">) => {
  const asked: boolean[] = [];
  show(control({ label: "Sound", change: (on) => asked.push(on), ...options }));
  const element = surface.querySelector<HTMLElement>(`[role="${role}"]`)!;
  element.click();
  return { asked, element };
};

it("says whether it is on, and a press asks for the other", () => {
  const off = press("switch", { on: false });
  expect(off.element.getAttribute("aria-label")).toBe("Sound");
  expect(off.element.getAttribute("aria-checked")).toBe("false");
  expect(off.asked).toEqual([true]);
  const on = press("switch", { on: true });
  expect(on.element.getAttribute("aria-checked")).toBe("true");
  expect(on.asked).toEqual([false]);
});

it("is a checkbox when it is drawn as one", () => {
  expect(press("checkbox", { on: false, face: "check" }).asked).toEqual([true]);
});

it("takes no press while it is off limits", () => {
  const { asked, element } = press("switch", { on: false, disabled: true });
  expect(asked).toEqual([]);
  expect(element.hasAttribute("disabled")).toBe(true);
});

it("sounds like what the press turns it to", () => {
  const heard: (string | undefined)[] = [];
  view = new UiView(surface, { ...appViewStyle(), onVoice: (voice) => heard.push(voice) });
  press("switch", { on: false });
  press("switch", { on: true });
  expect(heard).toEqual(["on", "off"]);
});
