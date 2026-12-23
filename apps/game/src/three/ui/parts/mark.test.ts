import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import type { UiBox, UiNode } from "../ui-node";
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
  view = new UiView(surface, VIEW_STYLE);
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

it("takes the size asked for, and leaves room for a badge past its foot", () => {
  expect(mark({ size: 32, sign: "3", label: "Third" })).toMatchObject({ width: 32, height: 32 });
  expect(mark({ size: 46, shape: "shield", iconUrl: "/crest.png", label: "Crest" })).toMatchObject({
    width: 40,
    height: 46,
  });
  expect(mark({ size: 32, sign: "3", label: "Third", badge: { word: "1" } })).toMatchObject({ width: 38, height: 35 });
});

it("wears a medal's own face and rim, a different one for each of the three places", () => {
  const facesOf = (node: UiNode): string[] => {
    if (node.kind !== "box") return [];
    const own = node.paint ? [JSON.stringify([node.paint.fill, node.paint.border])] : [];
    return [...own, ...node.children.flatMap((child) => (child ? facesOf(child) : []))];
  };
  const medals = ([1, 2, 3] as const).map((medal) => facesOf(mark({ size: 24, sign: "1", label: "Place", medal })));
  expect(medals.map((faces) => faces.length)).toEqual([1, 1, 1]);
  expect(new Set(medals.flat()).size).toBe(3);
});

it("stands over its name and count as one button that says whether it is picked", () => {
  const press = vi.fn();
  const named = { word: "Crest", width: 88, count: { iconUrl: "/person.png", word: "24" } };
  show({ size: 62, iconUrl: "/crest.png", label: "Crest", chosen: true, named, press });
  const button = surface.querySelector("button")!;
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(button.textContent).toContain("24");
  button.click();
  expect(press).toHaveBeenCalledOnce();
  show({ size: 62, iconUrl: "/crest.png", label: "Crest", chosen: false, named });
  expect(surface.querySelector("button")!.disabled).toBe(true);
});

it("opens its own tip on a press, whatever lines the tip holds", () => {
  const { tip, read } = kitOf(APP_LOOK);
  const lines = [read("One line"), read("Another")];
  show({ size: 20, sign: "i", label: "Tiers", opensTip: true, tip: tip({ title: "Every tier", lines }) });
  const button = surface.querySelector<HTMLElement>('button[aria-label="Tiers"]')!;
  expect(button.querySelector('[role="tooltip"]')!.textContent).toBe("Every tierOne lineAnother");
  const platesDrawn = () => {
    let plates = 0;
    const nothing = () => {};
    view.draw({
      moved: (_by, draw) => draw(),
      plate: () => (plates += 1),
      mist: () => {},
      ring: nothing,
      line: nothing,
      image: nothing,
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
