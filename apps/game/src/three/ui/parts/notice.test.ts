import { afterEach, beforeEach, expect, it, vi } from "vitest";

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

const barWidths = (isStill: boolean, moments: readonly number[]) => {
  const now = vi.spyOn(performance, "now").mockReturnValue(1000);
  const shown = new UiView(surface, { ...VIEW_STYLE, isStill: () => isStill });
  try {
    shown.show(() => column([notice({ tint: "good", title: "Sent", lastsMs: 8000 })], { width: 400 }));
    return moments.map((moment) => {
      now.mockReturnValue(1000 + moment);
      shown.takeStale();
      shown.advance(0.016);
      const bars: number[] = [];
      shown.draw({
        mist: () => {},
        plate: (x, _y, width, height, _paint, clip) =>
          void (height === 3 && bars.push(Math.min(x + width, clip.right) - x)),
        ring: () => {},
        moved: (_by, draw) => draw(),
        image: () => {},
        line: () => {},
      });
      return { left: Math.max(0, ...bars), redraws: shown.takeStale() };
    });
  } finally {
    shown.dispose();
    now.mockRestore();
  }
};

it("runs its bar out over the time it stands, then draws no more", () => {
  const [start, half, end, after] = barWidths(false, [0, 4000, 8000, 9000]);
  expect(start).toMatchObject({ redraws: true });
  expect(start!.left).toBeGreaterThan(300);
  expect(half).toEqual({ left: start!.left / 2, redraws: true });
  expect([end, after]).toEqual([
    { left: 0, redraws: true },
    { left: 0, redraws: false },
  ]);
});

it("keeps its bar whole for a player who wants less motion", () => {
  const [start, late] = barWidths(true, [0, 6000]);
  expect(late).toEqual(start);
  expect(late!.redraws).toBe(false);
});
