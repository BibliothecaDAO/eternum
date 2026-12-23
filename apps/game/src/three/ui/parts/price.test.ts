import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, type UiNode } from "../ui-node";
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
  view = new UiView(surface, VIEW_STYLE);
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
