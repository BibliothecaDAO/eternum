import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { text } from "../ui-node";
import { UiView } from "../ui-view";
import type { ChipOptions } from "./chip";

const { chip, mark } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (word: string, options?: ChipOptions) => view.show(() => chip(word, options));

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

it("stands a picture before its word and a figure after it, and carries what it is asked to", () => {
  show("Day 12", {
    pill: true,
    press: () => {},
    label: "Today",
    edge: "good",
    start: mark({ size: 24, iconUrl: "/sun.png", label: "Sun" }),
    end: text("3h", APP_LOOK.type.strong, APP_LOOK.tone.ink),
    attributes: { "data-hung": "" },
  });
  const button = surface.querySelector<HTMLElement>("button[data-hung]")!;
  expect(button.getAttribute("aria-label")).toBe("Today");
  expect(button.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("Sun");
  expect(button.textContent).toBe("Day 123h");
  expect(chip("450", { edge: "good" }).paint?.border).toEqual(APP_LOOK.tone.good);
});

it("is lit as the chosen one without saying it opens anything", () => {
  const chosen = chip("Season", { pill: true, press: vi.fn(), chosen: true });
  expect([chosen.paint, chosen.hover]).toEqual([APP_LOOK.surface.secondary.chosen, undefined]);
  expect(chosen.element!.attributes).not.toHaveProperty("aria-expanded");
});

it("stays a button while it is off, and takes no press", () => {
  const press = vi.fn();
  show("Realm", { pill: true, iconUrl: "/realm.png", press, disabled: true });
  const button = surface.querySelector("button")!;
  expect(button.disabled).toBe(true);
  button.click();
  expect(press).not.toHaveBeenCalled();
});
