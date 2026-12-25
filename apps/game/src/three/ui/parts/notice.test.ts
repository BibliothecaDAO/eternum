import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { NOTHING_DRAWN } from "@/testing/nothing-drawn";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { UiLayout, type UiPlaced } from "../ui-layout";
import { column, text, type UiBox, type UiNode, type UiText } from "../ui-node";
import { UiView } from "../ui-view";
import { noticeOf } from "./notice";

const notice = noticeOf(APP_LOOK);
let view: UiView;
let surface: HTMLElement;

const textsOf = (node: UiNode): UiText[] =>
  node.kind === "text" ? [node] : node.kind === "box" ? node.children.flatMap(textsOf) : [];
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

it("puts its button under its words, at the right, when one line does not hold both", () => {
  const line = "1,420 LORDS paid · Season 1";
  const topsAt = (width: number) => {
    const placed = new UiLayout(
      () => ({ first: 0, held: null }),
      (words) => text(words, APP_LOOK.type.body, APP_LOOK.tone.ink),
    ).place(
      notice({ tint: "good", line, action: column([], { key: "button", width: 90, height: 40 }) }),
      0,
      0,
      width,
      90,
    );
    const all = (each: UiPlaced): UiPlaced[] => [each, ...each.children.flatMap(all)];
    const parts = all(placed);
    const words = parts.find(({ node }) => node.kind === "text")!;
    const button = parts.find(({ node }) => node.key === "button")!;
    return { under: button.y >= words.y + words.height, right: button.x + button.width, lines: words.lines };
  };
  expect(topsAt(600)).toEqual({ under: false, right: 588, lines: [line] });
  expect(topsAt(260)).toEqual({ under: true, right: 248, lines: [line] });
});

const barWidths = (isStill: boolean, moments: readonly number[]) => {
  const now = vi.spyOn(performance, "now").mockReturnValue(1000);
  const shown = new UiView(surface, { ...appViewStyle(), isStill: () => isStill });
  try {
    shown.show(() => column([notice({ tint: "good", title: "Sent", lastsMs: 8000 })], { width: 400 }));
    return moments.map((moment) => {
      now.mockReturnValue(1000 + moment);
      shown.takeStale();
      shown.advance(0.016);
      const bars: number[] = [];
      shown.draw({
        ...NOTHING_DRAWN,
        plate: (x, _y, width, height, _paint, clip) =>
          void (height === 3 && bars.push(Math.min(x + width, clip.right) - x)),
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

it("warns on a dark plate with its own colour on rim and letters, never on a button's red plate", () => {
  const { surface: plates, tone } = APP_LOOK;
  const drawnOf = (box: UiBox) => ({
    plate: box.paint?.rendered?.url,
    rim: box.paint?.border,
    letters: textsOf(box).map(({ color }) => color),
  });
  const warning = notice({ tint: "bad", line: "The order was refused" });
  expect(drawnOf(warning)).toEqual({ plate: plates.well.rest.rendered!.url, rim: tone.bad, letters: [tone.bad] });
  const said = notice({ face: "boxed", tint: "good", line: "Copied" });
  expect(drawnOf(said).letters).toEqual([tone.ink]);
  expect(drawnOf(said).plate).toBe(plates.notice.rest.rendered!.url);
});

it("stands on a soft ground whose two ends fade out, with no edge of its own", () => {
  show(notice({ tint: "muted", title: "Gift", line: "Two hundred Fragments" }));
  const grounds: { x: number; end: number; from: number; to: number }[] = [];
  view.draw({
    ...NOTHING_DRAWN,
    plate: (x, _y, width, _height, { fill, fillTo, fillAcross, border, glow }) => {
      expect([border, glow]).toEqual([undefined, undefined]);
      if (fill) grounds.push({ x, end: x + width, from: fill[3], to: fillAcross ? fillTo![3] : fill[3] });
    },
  });
  const [left, middle, right] = grounds.toSorted((one, other) => one.x - other.x);
  expect(grounds).toHaveLength(3);
  expect([left.from, right.to]).toEqual([0, 0]);
  expect(middle.from).toBeGreaterThan(0);
  expect([left.to, right.from]).toEqual([middle.from, middle.from]);
  expect([left.end, middle.end]).toEqual([middle.x, right.x]);
});

it("stands its picture on the foot of a soft ground, without the empty strip under it", () => {
  view.show(() =>
    column(
      [notice({ tint: "muted", stands: true, iconUrl: "/archer.webp", title: "Gift", line: "Two hundred Fragments" })],
      { width: 300 },
    ),
  );
  let foot = 0;
  let picture = { drawnTo: 0, cutAt: 0 };
  view.draw({
    ...NOTHING_DRAWN,
    plate: (_x, y, _width, height) => void (foot = Math.max(foot, y + height)),
    image: (_x, y, { height }, clip) => void (picture = { drawnTo: y + height, cutAt: clip.bottom }),
  });
  expect(picture).toEqual({ drawnTo: foot + 3, cutAt: foot });
});

it("shows a message's small icon whole, in the middle of its soft ground", () => {
  view.show(() => column([notice({ tint: "good", iconUrl: "/check.webp", line: "Sent" })], { width: 300 }));
  let ground = { top: 0, foot: 0 };
  let icon = { top: 0, foot: 0, cutFrom: 0, cutAt: 0 };
  view.draw({
    ...NOTHING_DRAWN,
    plate: (_x, y, _width, height) => void (ground = { top: y, foot: y + height }),
    image: (_x, y, { height }, clip) =>
      void (icon = { top: y, foot: y + height, cutFrom: clip.top, cutAt: clip.bottom }),
  });
  expect(icon.top - ground.top).toBe(ground.foot - icon.foot);
  expect(icon.cutFrom).toBeLessThanOrEqual(icon.top);
  expect(icon.cutAt).toBeGreaterThanOrEqual(icon.foot);
});
