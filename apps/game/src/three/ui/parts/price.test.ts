import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, type UiBox, type UiNode } from "../ui-node";
import { heightWithin } from "../ui-layout";
import { UiView } from "../ui-view";
import { priceOf } from "./price";

const price = priceOf(APP_LOOK);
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

it("tells each amount with what it is, and says which is short", () => {
  show(
    price({
      label: "Cost",
      amounts: [
        { iconUrl: "/essence.png", value: "1,500", label: "Essence" },
        { iconUrl: "/labor.png", value: "300", label: "Labor", short: "Not enough" },
      ],
    }),
  );
  const told = [...surface.querySelectorAll(`[role="img"]`)].map((amount) => amount.getAttribute("aria-label"));
  expect(told).toEqual(["1,500 Essence", "300 Labor Not enough"]);
  expect(surface.querySelector(`[role="group"]`)!.getAttribute("aria-label")).toBe("Cost");
});

it("puts an amount under the other where both do not fit, only when it may wrap", () => {
  const heightOf = (wraps: boolean) =>
    heightWithin(
      price({
        wraps,
        amounts: [
          { iconUrl: "/essence.png", value: "1,500", label: "Essence" },
          { iconUrl: "/labor.png", value: "300", label: "Labor" },
        ],
      }),
      70,
    );
  expect(heightOf(true)).toBeGreaterThan(2 * heightOf(false));
});

it("sets a price on the violet plate of its size, one owned on plain stone, and one not for sale on none", () => {
  const sold = price({ value: "$4.99", iconUrl: "/fragment.png", tag: { width: 150, height: 46 } });
  const owned = price({ value: "Kept", state: "owned", tag: { width: 104, height: 38 } });
  const off = price({ value: "$4.99", state: "off", tag: { width: 104, height: 38 } });
  const wordOf = ({ children }: UiBox) => children.find((child) => child && child.kind === "text");
  expect([sold.width, sold.height, sold.paint?.rendered, sold.paint?.mist, sold.element]).toEqual([
    150,
    46,
    APP_LOOK.surface.primary.rest.rendered,
    undefined,
    undefined,
  ]);
  expect(wordOf(sold)).toMatchObject({ text: "$4.99", style: APP_LOOK.type.strongLarge, color: APP_LOOK.tone.ink });
  expect(owned.paint?.rendered).toBe(APP_LOOK.surface.secondary.rest.rendered);
  expect(wordOf(owned)).toMatchObject({ color: APP_LOOK.tone.ink });
  expect(off.paint).toBeUndefined();
  expect(wordOf(off)).toMatchObject({ style: APP_LOOK.type.strong, color: APP_LOOK.tone.muted });
});

it.each(["$4.99", "$49.99", "1,500"])("widens a tag too narrow for %s, and never cuts the price", (value) => {
  for (const height of [34, 38, 46] as const) {
    const tag = price({ value, iconUrl: "/fragment.png", tag: { width: 30, height } });
    show(tag);
    expect(surface.textContent).toBe(value);
    expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  }
});
