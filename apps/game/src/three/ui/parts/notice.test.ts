import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, type UiNode } from "../ui-node";
import { UiView } from "../ui-view";
import { noticeOf } from "./notice";

const notice = noticeOf(APP_LOOK);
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

it("says its title, then its line", () => {
  show(notice({ tint: "muted", title: "Under attack", line: "Altar of the Traveller" }));
  expect([...surface.querySelectorAll("[role=status] *")].map((each) => each.textContent).filter(Boolean)).toEqual(
    expect.arrayContaining(["Under attack", "Altar of the Traveller"]),
  );
});

it("is read out at once when it is urgent, and politely otherwise", () => {
  show(notice({ tint: "bad", line: "The order was refused", urgent: true }));
  expect(surface.querySelector(`[role="alert"]`)!.textContent).toBe("The order was refused");
  show(notice({ tint: "good", line: "Copied", face: "plain" }));
  expect(surface.querySelector(`[role="alert"]`)).toBeNull();
  expect(surface.querySelector(`[role="status"]`)!.textContent).toBe("Copied");
});
