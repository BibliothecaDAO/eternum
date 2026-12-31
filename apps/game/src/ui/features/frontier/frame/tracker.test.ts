import { afterEach, expect, it, vi } from "vitest";

import { stoodAt } from "@/testing/stood-at";
import { drawPart } from "@/testing/drawn-part";
import { hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";

import { words } from "@/ui/design-system/kit/words";
import { tracker } from "./tracker";

let clear: (() => void) | undefined;
afterEach(() => clear?.());

it.each([true, false])("keeps the active task inline with both controls (phone %s)", (phone) => {
  const look = hudLook("frontier", phone);
  const toggle = vi.fn();
  const press = vi.fn();
  const body = (label: string) => ({ build: () => column([], { height: 44, element: { tag: "section", label } }) });
  const lesson = body(words.opening.start);
  const quest = body(words.dayBanner.claim);
  const show = (reading: boolean, open: boolean) => {
    clear?.();
    const drawn = drawPart(
      look,
      tracker(
        look,
        phone ? 344 : 402,
        500,
        { ...lesson, tracker: { objective: words.opening.start, open: reading, toggle } },
        {
          label: words.dayBanner.quest,
          standing: "completed",
          badge: { value: words.dayBanner.claim },
          waits: true,
          open,
          press,
          iconUrl: courtIcon("hourglass"),
        },
        open ? quest : null,
      ),
    );
    clear = drawn.clear;
    const guide = drawn.surface.querySelector<HTMLButtonElement>("[data-tracker-tutorial]")!;
    const chip = drawn.surface.querySelector<HTMLButtonElement>("[data-daily-quest-chip]")!;
    if (phone) expect(stoodAt(guide).right - stoodAt(guide).left).toBe(open || reading ? 344 : 160);
    expect(guide.getAttribute("aria-expanded")).toBe(String(reading && !open));
    expect(chip.getAttribute("aria-expanded")).toBe(String(open));
    expect([...drawn.surface.querySelectorAll("section")].map((node) => node.getAttribute("aria-label"))).toEqual(
      open ? [words.dayBanner.claim] : reading ? [words.opening.start] : [],
    );
    return { guide, chip };
  };
  const closed = show(false, false);
  expect(closed.guide.textContent).toContain(words.opening.start);
  expect(closed.chip.textContent).toContain(words.dayBanner.claim);
  closed.guide.click();
  expect(toggle).toHaveBeenCalledOnce();
  show(true, false).chip.click();
  expect(press).toHaveBeenCalledOnce();
  show(true, true).guide.click();
  expect(toggle).toHaveBeenCalledTimes(2);
});
