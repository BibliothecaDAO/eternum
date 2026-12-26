import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { NOTHING_DRAWN } from "@/testing/nothing-drawn";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import type { UiBox } from "../ui-node";
import { UiView } from "../ui-view";
import type { MarkOptions } from "./mark";

const { mark } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (options: MarkOptions) => view.show(() => mark(options));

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

it("is a picture with a name when it opens nothing", () => {
  show({ size: 24, iconUrl: "/lock.png", state: "locked", label: "Locked slot" });
  expect(surface.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("Locked slot");
  expect(surface.querySelector("button")).toBeNull();
});

it("is a button that says whether what it opens is open, and is pressed", () => {
  const press = vi.fn();
  show({ size: 46, iconUrl: "/quest.png", label: "Quests", press, expanded: false });
  const button = surface.querySelector("button")!;
  expect(button.getAttribute("aria-label")).toBe("Quests");
  expect(button.getAttribute("aria-expanded")).toBe("false");
  button.click();
  expect(press).toHaveBeenCalledOnce();
  show({ size: 46, iconUrl: "/quest.png", label: "Quests", press, expanded: true });
  expect(surface.querySelector("button")!.getAttribute("aria-expanded")).toBe("true");
});

it("stands over its word, within the width it is given, as one picture", () => {
  const day = { size: 40, iconUrl: "/quest.png", label: "Day 3", named: { word: "Now", width: 60 } } as const;
  show(day);
  const pictures = [...surface.querySelectorAll('[role="img"]')];
  expect(pictures.map((picture) => [picture.getAttribute("aria-label"), picture.textContent])).toEqual([
    ["Day 3", "Now"],
  ]);
  expect(mark(day).width).toBe(60);
});

it("opens its own tip on a press, whatever lines the tip holds", () => {
  const { tip, read } = kitOf(APP_LOOK);
  const lines = [read("One line"), read("Another")];
  show({ size: 20, sign: "i", label: "Tiers", opensTip: true, tip: tip({ title: "Every tier", lines }) });
  const button = surface.querySelector<HTMLElement>('button[aria-label="Tiers"]')!;
  expect(button.querySelector('[role="tooltip"]')!.textContent).toBe("Every tierOne lineAnother");
  const platesDrawn = () => {
    let plates = 0;
    view.draw({
      ...NOTHING_DRAWN,
      plate: () => (plates += 1),
    });
    return plates;
  };
  const shut = platesDrawn();
  button.click();
  expect(platesDrawn()).toBe(shut + 1);
  button.click();
  expect(platesDrawn()).toBe(shut);
});

it("stands on the gold ground when it adds something, lit once opened", () => {
  const groundOf = (options: Partial<MarkOptions>) => {
    const { paint } = (
      mark({ size: 24, iconUrl: "/plus.png", label: "Add", ground: "add", ...options } as MarkOptions)
        .children[0] as UiBox
    ).children[0] as UiBox;
    return paint;
  };
  expect(groundOf({})).toEqual(APP_LOOK.disc.add.rest);
  expect(groundOf({ expanded: true })).toEqual(APP_LOOK.disc.add.chosen);
});
