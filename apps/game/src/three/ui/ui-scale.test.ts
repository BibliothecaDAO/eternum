import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { button, TYPE, VIEW_STYLE } from "./ui-kit";
import { column, row, text, type UiNode } from "./ui-node";
import { scaledBy } from "./ui-scale";
import { UiView } from "./ui-view";

let view: UiView;
let surface: HTMLElement;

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

it("stands at its share of its own size, its words and its presses with it", () => {
  const press = vi.fn();
  const card = (scale: number): UiNode =>
    row([
      scaledBy(
        column([text("Winner", TYPE.title, [1, 1, 1, 1]), row([button("Share", press, { grow: 1 })], { width: 400 })], {
          width: 1200,
          height: 600,
          element: { tag: "section", label: "Card" },
        }),
        scale,
      ),
    ]);
  view.show(() => card(0.5));
  const section = surface.querySelector<HTMLElement>("section")!;
  expect([section.style.width, section.style.height]).toEqual(["600px", "300px"]);
  const share = surface.querySelector("button")!;
  expect(share.style.width).toBe("200px");
  expect(section.textContent).toBe("WinnerShare");
  share.click();
  expect(press).toHaveBeenCalledOnce();
});
