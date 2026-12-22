import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, type UiNode } from "../ui-node";
import { UiView } from "../ui-view";
import { portraitOf } from "./portrait";

const portrait = portraitOf(APP_LOOK);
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

it("says nothing beside a name, whatever it draws", () => {
  show(portrait(null, false, 40, { initial: "R" }));
  expect(surface.textContent).toBe("");
  expect(surface.querySelector("[aria-label]")).toBeNull();
});

it("tells its corner marks", () => {
  show(
    portrait("/knight.webp", true, 40, {
      marks: {
        bottomRight: { iconUrl: "/sword.webp", label: "Beats Archers", size: 20 },
        topLeft: { iconUrl: "/veil.webp", label: "Veil", size: 20 },
      },
    }),
  );
  const told = [...surface.querySelectorAll('[role="img"]')].map((mark) => mark.getAttribute("aria-label"));
  expect(told).toEqual(["Veil", "Beats Archers"]);
});
