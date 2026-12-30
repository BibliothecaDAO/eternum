import { picturesOf } from "@/testing/game-interface";
import { orderPaths } from "@/three/order-marks";
import { drawPart, spokenName } from "@/testing/drawn-part";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { ArmyOrder } from "../hud/army-order";
import { useEnterConfirms } from "../hud/enter-confirms";
import { orderTray } from "./order-tray";
import { orderView } from "./order-view";

const look = hudLook("frontier", true);
const TRAY_WIDTH = 360;
const ORDER: ArmyOrder = {
  kind: "explore",
  target: { col: 1, row: 1 },
  stamina: { cost: 30, held: 90, wait: undefined },
  wheat: { cost: 100, held: 4_410, wait: undefined },
};

let clear: (() => void) | undefined;
afterEach(() => {
  clear?.();
  clear = undefined;
});

const draw = (order: Partial<ArmyOrder>, { refill = false } = {}) => {
  clear?.();
  const go = vi.fn();
  const cancel = vi.fn();
  const view = orderView(
    { ...ORDER, ...order },
    { go, cancel, refill: refill ? kitOf(look).button("Refill", () => {}) : undefined },
  );
  const drawn = drawPart(look, orderTray(look, view, TRAY_WIDTH));
  clear = drawn.clear;
  const { surface } = drawn;
  const named = (name: string) =>
    [...surface.querySelectorAll<HTMLElement>("*")].find((element) => element.getAttribute("aria-label") === name);
  return {
    surface,
    go,
    cancel,
    named,
    buttons: () => [...surface.querySelectorAll("button")].map(spokenName),
    press: (name: string) => [...surface.querySelectorAll("button")].find((each) => spokenName(each) === name)!.click(),
  };
};

it.each(["move", "explore"] as const)("uses the map's %s shape on its confirmation", (kind) => {
  const view = orderView({ ...ORDER, kind }, { go: vi.fn(), cancel: vi.fn() });
  const urls = picturesOf(orderTray(look, view, TRAY_WIDTH));
  expect(urls.map((url) => decodeURIComponent(url)).some((image) => image.includes(orderPaths[kind]))).toBe(true);
});

it("shows what an order leaves, its verb to send it and Cancel to drop it", () => {
  const tray = draw({});
  expect(tray.surface.querySelector(`section[aria-label="${words.explore}"]`)).not.toBeNull();
  expect(tray.named(`${words.stamina} 90 → 60`)).toBeDefined();
  expect(tray.named(`${words.wheat} −100`)).toBeDefined();
  expect(tray.buttons()).toEqual([words.explore, words.cancel]);
  tray.press(words.explore);
  expect(tray.go).toHaveBeenCalledTimes(1);
  tray.press(words.cancel);
  expect(tray.cancel).toHaveBeenCalledTimes(1);
});

it("says in the Dark how much larger the next guards are, and nothing before they grow", () => {
  expect(draw({ guardGrowth: 10 }).surface.textContent).toContain(words.guardsLarger(10));
  expect(draw({ guardGrowth: 0 }).surface.textContent).not.toContain(words.guardsLarger(0));
});

it.each(["every", "ranged"] as const)(
  "warns that %s hidden foe may attack first, and still offers the verb",
  (ambush) => {
    const tray = draw({ ambush });
    expect(tray.surface.querySelector('[role="status"]')?.textContent).toBe(words.ambush[ambush]);
    expect(tray.buttons()).toEqual([words.cancel, words.explore]);
    tray.press(words.explore);
    expect(tray.go).toHaveBeenCalledTimes(1);
    expect(draw({}).surface.querySelector('[role="status"]')).toBeNull();
  },
);

it("offers the refill in place of the verb when the order's stamina is short, and not when it is covered", () => {
  const short = draw({ stamina: { cost: 30, held: 13, wait: 111 } }, { refill: true });
  expect(short.named(words.stamina)?.getAttribute("data-tone")).toBe("bad");
  expect(short.buttons()).toEqual(["Refill", words.cancel]);
  expect(draw({}, { refill: true }).buttons()).toEqual([words.explore, words.cancel]);
});

it.each([
  [{ cost: 0.6, held: 0.5 }, "0.5 / 0.6"],
  [{ cost: 28.15, held: 28 }, "28 / 28.2"],
  [{ cost: 28.15, held: 28.1 }, "28.1 / 28.2"],
  [{ cost: 28.15, held: 28.149 }, "28.1 / 28.2"],
  [{ cost: 12_449, held: 12_440 }, "12,440 / 12,449"],
])("never reads a short %o as met, and offers only Cancel", (wheat, figure) => {
  const tray = draw({ wheat: { ...wheat, wait: undefined } });
  expect(tray.named(words.wheat)?.textContent).toBe(figure);
  expect(tray.buttons()).toEqual([words.cancel]);
});

it.each([
  [{ cost: 0.6, held: 10 }, "−<1"],
  [{ cost: 28.15, held: 28.15 }, "−28"],
  [{ cost: 28.15, held: 28.99 }, "−28"],
])("charges a covered %o at its rounded cost", (wheat, figure) => {
  const tray = draw({ kind: "move", wheat: { ...wheat, wait: undefined } });
  expect(tray.named(`${words.wheat} ${figure}`)).toBeDefined();
  expect(tray.buttons()).toEqual([words.move, words.cancel]);
});

it("says how long a short cost takes, and takes the verb away", () => {
  const tray = draw({ wheat: { cost: 300, held: 40, wait: 4 * 60 } });
  expect(tray.named(words.wheat)?.getAttribute("data-tone")).toBe("bad");
  expect(tray.named(words.left)?.textContent).toBe("4m");
  expect(tray.buttons()).toEqual([words.cancel]);
});

it("sends on Enter and takes the key, but never while the player types", () => {
  const go = vi.fn();
  const Confirms = () => {
    useEnterConfirms(go);
    return <input aria-label="message" />;
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Confirms />));
  const enter = () => new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  host.querySelector("input")!.dispatchEvent(enter());
  expect(go).not.toHaveBeenCalled();
  const taken = enter();
  document.body.dispatchEvent(taken);
  expect(go).toHaveBeenCalledTimes(1);
  expect(taken.defaultPrevented).toBe(true);
  act(() => root.unmount());
  host.remove();
});
