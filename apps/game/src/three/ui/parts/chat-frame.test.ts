import { expect, it, vi } from "vitest";

import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column } from "../ui-node";

it.each([200, 460])("keeps the room, composer and dismissal reachable in %i pixels", (height) => {
  giveTestPageAnInterfaceSurface();
  const { chatFrame, button } = kitOf(APP_LOOK);
  const close = vi.fn();
  const choose = vi.fn();
  const send = vi.fn();
  const pane = chatFrame({
    phone: true,
    label: "Camp",
    artUrl: "/chat.webp",
    eyebrow: "East",
    head: [button("West", choose)],
    closing: { label: "Back", close },
    width: 320,
    height,
    body: (inside) => [column([button("Post", send)], { ...inside, justify: "end" })],
  });
  const { surface, clear } = drawPart(APP_LOOK, pane);
  try {
    const buttons = [...surface.querySelectorAll("button")];
    const press = (label: string) =>
      buttons.find((each) => (each.getAttribute("aria-label") ?? each.textContent) === label)!.click();
    press("West");
    press("Post");
    press("Back");
    expect([choose, send, close].map((action) => action.mock.calls.length)).toEqual([1, 1, 1]);
    expect(surface.querySelector("h2")?.textContent).toBe(height === 460 ? "Camp" : undefined);
  } finally {
    clear();
  }
});
