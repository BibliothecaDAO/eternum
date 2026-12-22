import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { UiView } from "../ui-view";

const { bullets } = kitOf(APP_LOOK);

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

it("is read as a list, each line an item, its dot unsaid", () => {
  view.show(() => bullets(["One line", "Another line"]));
  const items = [...surface.querySelectorAll('ul[role="list"] > li')];
  expect(items.map((item) => item.textContent)).toEqual(["One line", "Another line"]);
});
