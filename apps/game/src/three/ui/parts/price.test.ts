import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { NOTHING_DRAWN } from "@/testing/nothing-drawn";
import { appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, type UiColor, type UiNode } from "../ui-node";
import { heightWithin } from "../ui-layout";
import { UiView } from "../ui-view";
import { priceOf } from "./price";

const price = priceOf(APP_LOOK);
let view: UiView;
let surface: HTMLElement;

const show = (node: UiNode) => view.show(() => column([node], { align: "start", width: 360 }));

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

it("tells each amount with what it is, and says which is short", async () => {
  show(
    price({
      label: "Cost",
      amounts: [
        { iconUrl: "/essence.png", value: "1,500", label: "Essence" },
        { iconUrl: "/labor.png", value: "300", label: "Labor", short: "Not enough" },
      ],
    }),
  );
  await vi.waitFor(() => {
    const painted = new Map<string, UiColor>();
    view.draw({ ...NOTHING_DRAWN, line: (_x, _y, value, node) => void painted.set(value, node.color) });
    expect([...painted]).toEqual([
      ["1,500", APP_LOOK.tone.gold],
      ["300", APP_LOOK.tone.bad],
    ]);
  });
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

it.each(["$4.99", "$49.99", "1,500"])("widens a tag too narrow for %s, and never cuts the price", (value) => {
  for (const height of [34, 38, 46] as const) {
    const tag = price({ value, iconUrl: "/fragment.png", tag: { width: 30, height } });
    show(tag);
    expect(surface.textContent).toBe(value);
    expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  }
});
